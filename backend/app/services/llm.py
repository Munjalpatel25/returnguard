import base64
import json
import logging
import re
import time
import httpx
from app.config import settings
from app.schemas import ExtractedEvidence, LineItem

logger = logging.getLogger(__name__)


class CircuitBreaker:
    def __init__(self, failure_threshold: int = 3, recovery_seconds: int = 30):
        self.failure_threshold = failure_threshold
        self.recovery_seconds = recovery_seconds
        self.failures = 0
        self.opened_at: float | None = None

    @property
    def state(self) -> str:
        if self.opened_at is None:
            return "CLOSED"
        if time.time() - self.opened_at >= self.recovery_seconds:
            return "HALF_OPEN"
        return "OPEN"

    def allow_request(self) -> bool:
        return self.state != "OPEN"

    def record_success(self) -> None:
        self.failures = 0
        self.opened_at = None

    def record_failure(self) -> None:
        self.failures += 1
        if self.failures >= self.failure_threshold:
            self.opened_at = time.time()


BREAKERS = {
    "groq": CircuitBreaker(),
    "gemini": CircuitBreaker(),
}


def _detect_image_mime(data: bytes) -> str:
    if data[:4] == b"\x89PNG":
        return "image/png"
    if data[:2] == b"\xff\xd8":
        return "image/jpeg"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    return "image/png"


def _normalize_extracted(raw: dict) -> ExtractedEvidence:
    if not isinstance(raw, dict):
        raise ValueError("LLM response JSON must be an object")

    raw_items = raw.get("items") or []
    items: list[LineItem] = []
    if isinstance(raw_items, list):
        for item in raw_items:
            if not isinstance(item, dict):
                continue
            try:
                price_val = float(item.get("price") if item.get("price") is not None else 0.0)
            except (TypeError, ValueError):
                price_val = 0.0
            try:
                qty_val = int(item.get("qty") if item.get("qty") is not None else 1)
            except (TypeError, ValueError):
                qty_val = 1
            items.append(
                LineItem(
                    name=str(item.get("name") or "Item"),
                    qty=max(1, qty_val),
                    price=price_val,
                )
            )

    try:
        total_amount = float(raw.get("total_amount") if raw.get("total_amount") is not None else 0.0)
    except (TypeError, ValueError):
        total_amount = 0.0

    try:
        ocr_conf = float(raw.get("ocr_confidence") if raw.get("ocr_confidence") is not None else 0.9)
    except (TypeError, ValueError):
        ocr_conf = 0.9
    ocr_conf = max(0.0, min(1.0, ocr_conf))

    return ExtractedEvidence(
        merchant_name=str(raw.get("merchant_name") or "Unknown Merchant"),
        invoice_number=str(raw.get("invoice_number") or "UNKNOWN"),
        purchase_date=str(raw.get("purchase_date") or ""),
        total_amount=total_amount,
        currency=str(raw.get("currency") or "USD"),
        items=items,
        claimed_damage_type=str(raw.get("claimed_damage_type") or "unknown"),
        damage_severity=str(raw.get("damage_severity") or "unknown"),
        ocr_confidence=ocr_conf,
    )


def _mock_extract(
    order_id: str,
    customer_reason: str,
    pdf_text: str,
    preset_override: dict | None = None,
) -> tuple[ExtractedEvidence, str]:
    if preset_override:
        return ExtractedEvidence(**preset_override), "mock/deterministic-extractor"

    # Parse simple fields from PDF text if present
    total_match = re.search(r"Total:\s*\$?([0-9]+(?:\.[0-9]{1,2})?)", pdf_text, re.I)
    date_match = re.search(r"Date:\s*(\d{4}-\d{2}-\d{2})", pdf_text, re.I)
    inv_match = re.search(r"Invoice:\s*(INV-[A-Z0-9-]+)", pdf_text, re.I)

    total_val = float(total_match.group(1)) if total_match else 249.99
    purchase_date = date_match.group(1) if date_match else "2026-12-10"
    inv_num = inv_match.group(1) if inv_match else f"INV-{order_id}"

    damage = "physical_damage" if "crack" in customer_reason.lower() or "broken" in customer_reason.lower() else "defect"
    return (
        ExtractedEvidence(
            merchant_name="NovaMart Electronics",
            invoice_number=inv_num,
            purchase_date=purchase_date,
            total_amount=total_val,
            currency="USD",
            items=[LineItem(name="Claimed Order Item", qty=1, price=total_val)],
            claimed_damage_type=damage,
            damage_severity="moderate",
            ocr_confidence=0.95,
        ),
        "mock/deterministic-extractor",
    )


def _build_extraction_prompt(customer_reason: str, pdf_text: str) -> str:
    receipt_block = pdf_text[:3000].strip() if pdf_text else "(No receipt text provided; rely on attached receipt image if present.)"
    return (
        "Extract structured return-claim evidence and return ONLY a valid JSON object with these exact keys:\n"
        "- merchant_name (string)\n"
        "- invoice_number (string)\n"
        "- purchase_date (string, format YYYY-MM-DD)\n"
        "- total_amount (number/float — exact total from the receipt, do NOT alter or round)\n"
        "- currency (string, e.g. USD)\n"
        "- items (array of {name: string, qty: int, price: float})\n"
        "- claimed_damage_type (string, concise snake_case label e.g. cracked_hinge, screen_flicker)\n"
        "- damage_severity (string: minor, moderate, or severe)\n"
        "- ocr_confidence (float between 0.0 and 1.0 reflecting clarity/completeness of receipt data)\n\n"
        "IMPORTANT: Extract exact numbers, invoice number, and purchase date strictly from the receipt text "
        "(or the receipt image if no receipt text is provided). Do not invent, correct, or alter values.\n\n"
        f"Customer Reason: {customer_reason}\n"
        f"Receipt Text:\n{receipt_block}"
    )


async def _call_groq(
    customer_reason: str,
    pdf_text: str,
    damage_photo_bytes: bytes | None = None,
    receipt_image_bytes: bytes | None = None,
) -> tuple[ExtractedEvidence, str]:
    prompt = _build_extraction_prompt(customer_reason, pdf_text)
    headers = {"Authorization": f"Bearer {settings.groq_api_key}"}

    # Verified active models on Groq:
    # 1. Primary (supports vision + JSON mode): qwen/qwen3.8-27b
    # 2. Text-only fallbacks (content MUST be a plain string): openai/gpt-oss-120b, openai/gpt-oss-20b
    attempts: list[tuple[str, bool]] = [
        ("qwen/qwen3.8-27b", True),
        ("openai/gpt-oss-120b", False),
        ("openai/gpt-oss-20b", False),
    ]

    last_error: Exception | None = None
    async with httpx.AsyncClient(timeout=25.0) as client:
        for model_id, supports_vision in attempts:
            if supports_vision and (receipt_image_bytes or damage_photo_bytes):
                content: list[dict] | str = [{"type": "text", "text": prompt}]
                if receipt_image_bytes:
                    r_mime = _detect_image_mime(receipt_image_bytes)
                    r_b64 = base64.b64encode(receipt_image_bytes).decode("ascii")
                    content.append({"type": "image_url", "image_url": {"url": f"data:{r_mime};base64,{r_b64}"}})
                if damage_photo_bytes:
                    d_mime = _detect_image_mime(damage_photo_bytes)
                    d_b64 = base64.b64encode(damage_photo_bytes).decode("ascii")
                    content.append({"type": "image_url", "image_url": {"url": f"data:{d_mime};base64,{d_b64}"}})
            else:
                content = prompt

            try:
                resp = await client.post(
                    "https://api.groq.com/openai/v1/chat/completions",
                    headers=headers,
                    json={
                        "model": model_id,
                        "messages": [{"role": "user", "content": content}],
                        "response_format": {"type": "json_object"},
                        "temperature": 0.1,
                    },
                )
                resp.raise_for_status()
                raw_text = resp.json()["choices"][0]["message"]["content"]
                parsed = _normalize_extracted(json.loads(raw_text))
                short_name = model_id.split("/", 1)[-1]
                return parsed, f"groq/{short_name}"
            except Exception as exc:
                last_error = exc
                logger.warning("Groq model %s failed: %s", model_id, exc)

    assert last_error is not None
    raise last_error


async def _call_gemini(customer_reason: str, pdf_text: str) -> ExtractedEvidence:
    prompt = _build_extraction_prompt(customer_reason, pdf_text)
    url = f"https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key={settings.gemini_api_key}"
    async with httpx.AsyncClient(timeout=20.0) as client:
        resp = await client.post(
            url,
            json={
                "contents": [{"parts": [{"text": prompt}]}],
                "generationConfig": {"responseMimeType": "application/json", "temperature": 0.1},
            },
        )
        resp.raise_for_status()
        raw = resp.json()["candidates"][0]["content"]["parts"][0]["text"]
        return _normalize_extracted(json.loads(raw))


async def extract_evidence_with_failover(
    order_id: str,
    customer_reason: str,
    pdf_text: str,
    damage_photo_bytes: bytes | None = None,
    receipt_image_bytes: bytes | None = None,
    preset_override: dict | None = None,
) -> tuple[ExtractedEvidence, str]:
    """
    Resilient multi-provider router:
    1. If LLM_MODE != 'live' or no keys configured -> deterministic mock
    2. Try Groq (qwen3.8-27b vision -> gpt-oss-120b -> gpt-oss-20b, with circuit breaker)
    3. Failover to Gemini (with circuit breaker)
    4. Graceful fallback to deterministic mock if both fail
    """
    has_groq = bool(settings.groq_api_key and "your_groq" not in settings.groq_api_key)
    has_gemini = bool(settings.gemini_api_key)

    if settings.llm_mode.lower() != "live" or (not has_groq and not has_gemini):
        return _mock_extract(order_id, customer_reason, pdf_text, preset_override)

    if has_groq and BREAKERS["groq"].allow_request():
        try:
            res, provider_name = await _call_groq(
                customer_reason,
                pdf_text,
                damage_photo_bytes=damage_photo_bytes,
                receipt_image_bytes=receipt_image_bytes,
            )
            BREAKERS["groq"].record_success()
            return res, provider_name
        except Exception as exc:
            logger.warning("Groq provider failed, tripping breaker count: %s", exc)
            BREAKERS["groq"].record_failure()

    if has_gemini and BREAKERS["gemini"].allow_request():
        try:
            res = await _call_gemini(customer_reason, pdf_text)
            BREAKERS["gemini"].record_success()
            return res, "gemini/gemini-2.0-flash"
        except Exception as exc:
            logger.warning("Gemini provider failed, tripping breaker count: %s", exc)
            BREAKERS["gemini"].record_failure()

    return _mock_extract(order_id, customer_reason, pdf_text, preset_override)
