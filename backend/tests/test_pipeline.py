import io
import uuid
from datetime import datetime, timedelta, timezone
import pymupdf
import pytest
from httpx import ASGITransport, AsyncClient
from PIL import Image, ImageDraw
from app.database import init_db_and_seed
from app.main import MAX_UPLOAD_BYTES, app
from app.services.evals import run_benchmark_suite


def _make_receipt_pdf(order_id: str, total: float, days_ago: int = 5) -> bytes:
    dt = (datetime.now(timezone.utc) - timedelta(days=days_ago)).strftime("%Y-%m-%d")
    doc = pymupdf.open()
    page = doc.new_page()
    page.insert_text(
        (36, 48),
        f"Merchant: NovaMart Electronics\nInvoice: INV-{order_id}\nDate: {dt}\nTotal: ${total:.2f}\n",
    )
    out = doc.tobytes()
    doc.close()
    return out


def _make_unique_png() -> bytes:
    token = uuid.uuid4().hex
    img = Image.new("RGB", (240, 240), color=(20, 30, 50))
    draw = ImageDraw.Draw(img)
    # Encode token bits into distinct high-contrast geometric blocks so SHA-256 & pHash are fresh per run
    for i in range(16):
        val = int(token[i * 2 : i * 2 + 2], 16)
        x = (i % 4) * 60
        y = (i // 4) * 60
        draw.rectangle([x, y, x + 55, y + 55], fill=(val, (val * 3) % 255, (val * 7) % 255))
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    return buf.getvalue()


def test_eval_benchmark_passes_ci_gate():
    report = run_benchmark_suite()
    assert report["dataset_size"] == 50
    assert report["full_system"]["macro_f1"] >= 0.90
    assert report["full_system"]["fraud_catch_rate"] == 1.0
    assert report["full_system"]["false_approval_rate"] == 0.0
    assert report["full_system"]["citation_recall_at_3"] >= 0.85


async def test_api_end_to_end_presets(monkeypatch):
    monkeypatch.setattr("app.services.llm.settings.llm_mode", "mock")
    await init_db_and_seed()
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        h = await client.get("/api/v1/health")
        assert h.status_code == 200 and h.json()["status"] == "ok"

        presets_resp = await client.get("/api/v1/presets")
        assert presets_resp.status_code == 200
        assert len(presets_resp.json()["presets"]) == 5

        expected_outcomes = {
            "valid_claim": "APPROVED",
            "tampered_receipt": "REJECTED",
            "duplicate_photo": "REJECTED",
            "expired_warranty": "REJECTED",
            "prompt_injection": "NEEDS_REVIEW",
        }
        for preset_id, expected_status in expected_outcomes.items():
            sub = await client.post("/api/v1/claims", json={"preset_id": preset_id})
            assert sub.status_code == 202
            claim_id = sub.json()["claim_id"]

            stream = await client.get(f"/api/v1/claims/{claim_id}/stream")
            assert stream.status_code == 200
            assert "event: complete" in stream.text

            detail = await client.get(f"/api/v1/claims/{claim_id}")
            assert detail.status_code == 200
            assert detail.json()["status"] == expected_status

            if expected_status == "NEEDS_REVIEW":
                rev = await client.post(
                    f"/api/v1/claims/{claim_id}/review",
                    json={"decision": "REJECTED", "reviewer_note": "Confirmed prompt injection attempt."},
                )
                assert rev.status_code == 200
                assert rev.json()["status"] == "REJECTED"


async def test_multipart_upload_and_repeat_sha256_rejection(monkeypatch):
    monkeypatch.setattr("app.services.llm.settings.llm_mode", "mock")
    await init_db_and_seed()
    pdf = _make_receipt_pdf("ORD-1001", 249.99, days_ago=5)
    png = _make_unique_png()

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        # First upload should be APPROVED
        r1 = await client.post(
            "/api/v1/claims",
            data={"order_id": "ORD-1001", "customer_reason": "Hinge cracked after delivery."},
            files={
                "receipt_file": ("receipt.pdf", pdf, "application/pdf"),
                "damage_photo": ("damage.png", png, "image/png"),
            },
        )
        assert r1.status_code == 202
        c1 = r1.json()["claim_id"]
        assert (await client.get(f"/api/v1/claims/{c1}/stream")).status_code == 200
        d1 = (await client.get(f"/api/v1/claims/{c1}")).json()
        assert d1["status"] == "APPROVED"

        # Repeating exact same photo bytes should be REJECTED via SHA-256 duplicate check
        r2 = await client.post(
            "/api/v1/claims",
            data={"order_id": "ORD-1001", "customer_reason": "Re-submitting same damage photo."},
            files={
                "receipt_file": ("receipt.pdf", pdf, "application/pdf"),
                "damage_photo": ("damage.png", png, "image/png"),
            },
        )
        assert r2.status_code == 202
        c2 = r2.json()["claim_id"]
        assert (await client.get(f"/api/v1/claims/{c2}/stream")).status_code == 200
        d2 = (await client.get(f"/api/v1/claims/{c2}")).json()
        assert d2["status"] == "REJECTED"
        assert d2["fraud_checks"]["sha256_duplicate"] is True


async def test_oversized_upload_returns_413():
    await init_db_and_seed()
    huge = b"0" * (MAX_UPLOAD_BYTES + 1)
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        resp = await client.post(
            "/api/v1/claims",
            data={"order_id": "ORD-1001", "customer_reason": "Huge file upload test."},
            files={"damage_photo": ("huge.png", huge, "image/png")},
        )
        assert resp.status_code == 413


async def test_not_found_claim_endpoints():
    await init_db_and_seed()
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        assert (await client.get("/api/v1/claims/clm_does_not_exist")).status_code == 404
        assert (await client.get("/api/v1/claims/clm_does_not_exist/stream")).status_code == 404
        assert (
            await client.post(
                "/api/v1/claims/clm_does_not_exist/review",
                json={"decision": "REJECTED", "reviewer_note": "Not found check."},
            )
        ).status_code == 404


async def test_validation_errors_422():
    await init_db_and_seed()
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        missing = await client.post("/api/v1/claims", json={"order_id": "ORD-1001"})
        assert missing.status_code == 422

        short_note = await client.post(
            "/api/v1/claims/clm_HIST_0001/review",
            json={"decision": "APPROVED", "reviewer_note": "no"},
        )
        assert short_note.status_code == 422


async def test_list_claims_pagination_and_filter():
    await init_db_and_seed()
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        resp = await client.get("/api/v1/claims?status=APPROVED&limit=2&offset=0")
        assert resp.status_code == 200
        body = resp.json()
        assert len(body["items"]) <= 2
        assert body["total"] >= len(body["items"])
        assert all(item["status"] == "APPROVED" for item in body["items"])


async def test_evals_endpoint_contract():
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        resp = await client.get("/api/v1/evals")
        assert resp.status_code == 200
        data = resp.json()
        assert data["dataset_size"] == 50
        assert data["full_system"]["macro_f1"] >= 0.90
        assert data["full_system"]["citation_recall_at_3"] >= 0.85
        assert len(data["by_category"]) == 5
