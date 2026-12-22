import json
import time
import httpx
import pytest
from app.services import llm
from app.services.llm import (
    CircuitBreaker,
    _call_groq,
    _detect_image_mime,
    _normalize_extracted,
    extract_evidence_with_failover,
)


def test_circuit_breaker_lifecycle(monkeypatch):
    cb = CircuitBreaker(failure_threshold=2, recovery_seconds=10)
    assert cb.state == "CLOSED" and cb.allow_request() is True

    cb.record_failure()
    assert cb.state == "CLOSED"
    cb.record_failure()
    assert cb.state == "OPEN" and cb.allow_request() is False

    future = time.time() + 15
    monkeypatch.setattr(llm.time, "time", lambda: future)
    assert cb.state == "HALF_OPEN" and cb.allow_request() is True

    cb.record_success()
    assert cb.state == "CLOSED" and cb.failures == 0


def test_detect_image_mime_magic_bytes():
    assert _detect_image_mime(b"\x89PNG\r\n\x1a\nrest") == "image/png"
    assert _detect_image_mime(b"\xff\xd8\xff\xe0rest") == "image/jpeg"
    assert _detect_image_mime(b"RIFF1234WEBPdata") == "image/webp"
    assert _detect_image_mime(b"unknown-header") == "image/png"


def test_normalize_extracted_defaults_and_clamping():
    ev = _normalize_extracted(
        {
            "merchant_name": None,
            "invoice_number": "INV-1",
            "purchase_date": "2026-12-01",
            "total_amount": "149.50",
            "currency": None,
            "items": [{"name": "Cable", "qty": "2", "price": "10.5"}, "bad-item"],
            "ocr_confidence": 1.8,
        }
    )
    assert ev.merchant_name == "Unknown Merchant"
    assert ev.currency == "USD"
    assert ev.total_amount == 149.50
    assert ev.ocr_confidence == 1.0
    assert len(ev.items) == 1 and ev.items[0].qty == 2


def test_normalize_extracted_clamps_negative_confidence():
    ev = _normalize_extracted({"ocr_confidence": -0.5, "total_amount": "bad"})
    assert ev.ocr_confidence == 0.0
    assert ev.total_amount == 0.0


def test_normalize_extracted_rejects_non_dict():
    with pytest.raises(ValueError):
        _normalize_extracted(["not", "a", "dict"])  # type: ignore[arg-type]


async def test_call_groq_falls_back_to_plain_string_text_model(monkeypatch):
    seen_calls: list[dict] = []

    class FakeClient:
        def __init__(self, *args, **kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return None

        async def post(self, url, headers=None, json=None):
            seen_calls.append(json)
            req = httpx.Request("POST", url)
            if json["model"] == "qwen/qwen3.8-27b":
                return httpx.Response(503, text="overloaded", request=req)
            payload = {
                "choices": [
                    {
                        "message": {
                            "content": '{"merchant_name":"NovaMart","invoice_number":"INV-2","purchase_date":"2026-12-10","total_amount":99.0,"currency":"USD","items":[],"claimed_damage_type":"defect","damage_severity":"minor","ocr_confidence":0.92}'
                        }
                    }
                ]
            }
            return httpx.Response(200, json=payload, request=req)

    monkeypatch.setattr(llm.httpx, "AsyncClient", FakeClient)
    ev, provider = await _call_groq(
        "Item defective",
        "Total: 99.00",
        damage_photo_bytes=b"\x89PNG\r\n\x1a\nfake",
    )
    assert provider == "groq/gpt-oss-120b"
    assert ev.total_amount == 99.0
    assert isinstance(seen_calls[0]["messages"][0]["content"], list)
    assert isinstance(seen_calls[1]["messages"][0]["content"], str)


async def test_failover_chain_groq_to_gemini_to_mock(monkeypatch):
    monkeypatch.setattr(llm.settings, "llm_mode", "live")
    monkeypatch.setattr(llm.settings, "groq_api_key", "test-groq-key")
    monkeypatch.setattr(llm.settings, "gemini_api_key", "test-gemini-key")
    llm.BREAKERS["groq"].record_success()
    llm.BREAKERS["gemini"].record_success()

    async def boom(*args, **kwargs):
        raise RuntimeError("provider down")

    monkeypatch.setattr(llm, "_call_groq", boom)
    monkeypatch.setattr(llm, "_call_gemini", boom)

    ev, provider = await extract_evidence_with_failover(
        order_id="ORD-1001",
        customer_reason="cracked hinge",
        pdf_text="Invoice: INV-777 Date: 2026-12-15 Total: $249.99",
    )
    assert provider == "mock/deterministic-extractor"
    assert ev.total_amount == 249.99
    assert llm.BREAKERS["groq"].failures == 1
    assert llm.BREAKERS["gemini"].failures == 1
    llm.BREAKERS["groq"].record_success()
    llm.BREAKERS["gemini"].record_success()
