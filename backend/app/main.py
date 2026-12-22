import json
import uuid
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from fastapi import Depends, FastAPI, File, Form, HTTPException, Query, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from sqlalchemy import desc, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.database import AuditLog, Claim, get_db, init_db_and_seed
from app.schemas import ClaimDetailResponse, ClaimSubmitResponse, ReviewRequest
from app.services.evals import run_benchmark_suite
from app.services.llm import BREAKERS
from app.services.pipeline import PENDING_INPUTS, run_verification_pipeline
from app.services.presets import PRESETS


@asynccontextmanager
async def lifespan(_app: FastAPI):
    await init_db_and_seed()
    yield


app = FastAPI(
    title="ReturnGuard AI API",
    version="1.0.0",
    description="Autonomous Multimodal Return & Warranty Verification Engine",
    lifespan=lifespan,
)

MAX_UPLOAD_BYTES = 10 * 1024 * 1024  # 10 MB

_cors_origins = list(
    dict.fromkeys(
        [
            origin.strip()
            for origin in settings.frontend_url.split(",")
            if origin.strip()
        ]
        + ["http://localhost:3000", "http://127.0.0.1:3000"]
    )
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=_cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def _row_to_detail(row: Claim) -> ClaimDetailResponse:
    return ClaimDetailResponse(
        claim_id=row.claim_id,
        order_id=row.order_id,
        scenario_tag=row.scenario_tag,
        status=row.status,  # type: ignore[arg-type]
        customer_reason=row.customer_reason,
        extracted=json.loads(row.extracted_json) if row.extracted_json else None,
        fraud_checks=json.loads(row.fraud_checks_json) if row.fraud_checks_json else {},
        rule_results=json.loads(row.rule_results_json) if row.rule_results_json else [],
        citations=json.loads(row.citations_json) if row.citations_json else [],
        provider_used=row.provider_used,
        total_latency_ms=row.total_latency_ms,
        reviewer_note=row.reviewer_note,
        created_at=row.created_at,
    )


@app.get("/api/v1/health")
async def health():
    return {
        "status": "ok",
        "llm_mode": settings.llm_mode,
        "providers": {
            "groq": {
                "state": BREAKERS["groq"].state,
                "failures": BREAKERS["groq"].failures,
                "configured": bool(settings.groq_api_key and "your_groq" not in settings.groq_api_key),
            },
            "gemini": {
                "state": BREAKERS["gemini"].state,
                "failures": BREAKERS["gemini"].failures,
                "configured": bool(settings.gemini_api_key),
            },
        },
        "database": "connected",
    }


@app.get("/api/v1/presets")
async def list_presets():
    return {
        "presets": [
            {
                "preset_id": p["preset_id"],
                "label": p["label"],
                "badge": p["badge"],
                "order_id": p["order_id"],
                "customer_reason": p["customer_reason"],
            }
            for p in PRESETS.values()
        ]
    }


@app.post("/api/v1/claims", status_code=202, response_model=ClaimSubmitResponse)
async def submit_claim(
    request: Request,
    order_id: str | None = Form(default=None),
    customer_reason: str | None = Form(default=None),
    preset_id: str | None = Form(default=None),
    receipt_file: UploadFile | None = File(default=None),
    damage_photo: UploadFile | None = File(default=None),
    db: AsyncSession = Depends(get_db),
):
    content_type = request.headers.get("content-type", "")
    if "application/json" in content_type:
        body = await request.json()
        order_id = body.get("order_id") or order_id
        customer_reason = body.get("customer_reason") or customer_reason
        preset_id = body.get("preset_id") or preset_id

    if preset_id and preset_id in PRESETS:
        p = PRESETS[preset_id]
        order_id = order_id or p["order_id"]
        customer_reason = customer_reason or p["customer_reason"]

    if not order_id or not customer_reason:
        raise HTTPException(status_code=422, detail="order_id and customer_reason (or valid preset_id) are required.")

    receipt_bytes = await receipt_file.read() if receipt_file else None
    photo_bytes = await damage_photo.read() if damage_photo else None

    if receipt_bytes and len(receipt_bytes) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="Uploaded file exceeds 10 MB limit.")
    if photo_bytes and len(photo_bytes) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="Uploaded file exceeds 10 MB limit.")

    claim_id = f"clm_{uuid.uuid4().hex[:12]}"
    now_iso = datetime.now(timezone.utc).isoformat()
    db.add(
        Claim(
            claim_id=claim_id,
            order_id=order_id,
            scenario_tag=preset_id,
            status="PROCESSING",
            customer_reason=customer_reason,
            created_at=now_iso,
        )
    )
    await db.commit()

    PENDING_INPUTS[claim_id] = {
        "order_id": order_id,
        "customer_reason": customer_reason,
        "preset_id": preset_id,
        "receipt_bytes": receipt_bytes,
        "photo_bytes": photo_bytes,
    }
    return ClaimSubmitResponse(
        claim_id=claim_id,
        status="PROCESSING",
        stream_url=f"/api/v1/claims/{claim_id}/stream",
    )


@app.get("/api/v1/claims/{claim_id}/stream")
async def stream_claim(claim_id: str, db: AsyncSession = Depends(get_db)):
    row = (await db.execute(select(Claim).where(Claim.claim_id == claim_id))).scalar_one_or_none()
    if not row:
        raise HTTPException(status_code=404, detail="Claim not found")

    async def event_gen():
        async for ev_name, payload in run_verification_pipeline(claim_id):
            yield f"event: {ev_name}\ndata: {json.dumps(payload)}\n\n"

    return StreamingResponse(
        event_gen(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@app.get("/api/v1/claims/{claim_id}", response_model=ClaimDetailResponse)
async def get_claim(claim_id: str, db: AsyncSession = Depends(get_db)):
    row = (await db.execute(select(Claim).where(Claim.claim_id == claim_id))).scalar_one_or_none()
    if not row:
        raise HTTPException(status_code=404, detail="Claim not found")
    return _row_to_detail(row)


@app.get("/api/v1/claims")
async def list_claims(
    status: str | None = Query(default=None),
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    db: AsyncSession = Depends(get_db),
):
    stmt = select(Claim)
    count_stmt = select(func.count()).select_from(Claim)
    if status:
        stmt = stmt.where(Claim.status == status)
        count_stmt = count_stmt.where(Claim.status == status)
    stmt = stmt.order_by(desc(Claim.created_at)).limit(limit).offset(offset)
    rows = (await db.execute(stmt)).scalars().all()
    total = (await db.execute(count_stmt)).scalar_one()
    return {"items": [_row_to_detail(r) for r in rows], "total": total}


@app.post("/api/v1/claims/{claim_id}/review", response_model=ClaimDetailResponse)
async def review_claim(claim_id: str, body: ReviewRequest, db: AsyncSession = Depends(get_db)):
    row = (await db.execute(select(Claim).where(Claim.claim_id == claim_id))).scalar_one_or_none()
    if not row:
        raise HTTPException(status_code=404, detail="Claim not found")

    row.status = body.decision
    row.reviewer_note = body.reviewer_note
    db.add(
        AuditLog(
            claim_id=claim_id,
            stage="human_review",
            passed=(body.decision == "APPROVED"),
            summary=f"Human reviewer set status={body.decision}",
            details_json=json.dumps({"note": body.reviewer_note}),
            created_at=datetime.now(timezone.utc).isoformat(),
        )
    )
    await db.commit()
    await db.refresh(row)
    return _row_to_detail(row)


@app.get("/api/v1/evals")
async def get_evals():
    return run_benchmark_suite()
