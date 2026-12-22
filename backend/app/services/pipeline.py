import asyncio
import json
import time
from datetime import datetime, timezone
from typing import AsyncGenerator
from sqlalchemy import select
from app.database import AsyncSessionLocal, AuditLog, Claim, EvidenceHash, Order, PolicyChunk
from app.schemas import ClaimDetailResponse, FraudChecks, StageEvent
from app.services.fraud import (
    compute_phash,
    compute_sha256,
    extract_pdf_text,
    phash_hamming_distance,
    sanitize_and_score_injection,
)
from app.services.llm import extract_evidence_with_failover
from app.services.presets import PRESETS, generate_preset_receipt_text, generate_sample_damage_photo
from app.services.rag import hybrid_retrieve_policies
from app.services.rules import evaluate_claim_rules

# In-memory payload store for pending/active claim runs (keeps binary uploads off DB)
PENDING_INPUTS: dict[str, dict] = {}


async def run_verification_pipeline(claim_id: str) -> AsyncGenerator[tuple[str, dict], None]:
    t_total = time.perf_counter()
    inputs = PENDING_INPUTS.pop(claim_id, {})
    preset_id = inputs.get("preset_id")
    preset = PRESETS.get(preset_id) if preset_id else None

    order_id = inputs.get("order_id") or (preset["order_id"] if preset else "ORD-1001")
    raw_reason = inputs.get("customer_reason") or (preset["customer_reason"] if preset else "")
    receipt_bytes: bytes | None = inputs.get("receipt_bytes")
    photo_bytes: bytes | None = inputs.get("photo_bytes")
    if photo_bytes is None and preset:
        photo_bytes = generate_sample_damage_photo(preset["photo_variant"])

    async with AsyncSessionLocal() as db:
        # Stage 1: Duplicate Evidence Check (SHA-256 + pHash)
        t0 = time.perf_counter()
        sha_dup = False
        phash_match = False
        min_dist: int | None = None

        existing_hashes = (await db.execute(select(EvidenceHash))).scalars().all()
        photo_sha = compute_sha256(photo_bytes) if photo_bytes else None
        photo_phash = compute_phash(photo_bytes) if photo_bytes else None
        receipt_sha = compute_sha256(receipt_bytes) if receipt_bytes else None

        for eh in existing_hashes:
            if eh.claim_id == claim_id:
                continue
            if (photo_sha and eh.sha256_hash == photo_sha) or (receipt_sha and eh.sha256_hash == receipt_sha):
                sha_dup = True
            if photo_phash and eh.phash_hex:
                dist = phash_hamming_distance(photo_phash, eh.phash_hex)
                if dist is not None:
                    min_dist = dist if min_dist is None else min(min_dist, dist)
                    if dist <= 8:
                        phash_match = True

        lat1 = max(1, int((time.perf_counter() - t0) * 1000))
        dup_passed = not (sha_dup or phash_match)
        yield (
            "stage",
            StageEvent(
                stage="duplicate_check",
                status="DONE",
                passed=dup_passed,
                latency_ms=lat1,
                summary=(
                    f"Duplicate evidence flagged (sha256={sha_dup}, pHash_dist={min_dist})."
                    if not dup_passed
                    else f"No SHA-256 or perceptual pHash match (min distance: {min_dist if min_dist is not None else 'N/A'})."
                ),
                data={"sha256_duplicate": sha_dup, "phash_match": phash_match, "phash_distance": min_dist},
            ).model_dump(),
        )
        await asyncio.sleep(0.08)

        # Stage 2: PDF Extraction & Prompt-Injection Sanitizer
        t0 = time.perf_counter()
        receipt_image_bytes: bytes | None = None
        if receipt_bytes:
            if receipt_bytes[:4] == b"%PDF":
                pdf_text = extract_pdf_text(receipt_bytes)
            else:
                pdf_text = ""
                receipt_image_bytes = receipt_bytes
        elif preset:
            pdf_text = generate_preset_receipt_text(preset)
        else:
            pdf_text = ""
        cleaned_reason, inj_detected, inj_score = sanitize_and_score_injection(raw_reason + "\n" + pdf_text)
        lat2 = max(1, int((time.perf_counter() - t0) * 1000))
        fraud = FraudChecks(
            sha256_duplicate=sha_dup,
            phash_match=phash_match,
            phash_distance=min_dist,
            injection_detected=inj_detected,
            injection_score=inj_score,
        )
        yield (
            "stage",
            StageEvent(
                stage="sanitizer",
                status="DONE",
                passed=not inj_detected,
                latency_ms=lat2,
                summary=(
                    f"Prompt-injection pattern stripped (score={inj_score})."
                    if inj_detected
                    else "Input sanitized cleanly; zero adversarial directives detected."
                ),
                data=fraud.model_dump(),
            ).model_dump(),
        )
        await asyncio.sleep(0.08)

        # Stage 3: Resilient Multimodal LLM Extraction
        t0 = time.perf_counter()
        extracted, provider_used = await extract_evidence_with_failover(
            order_id=order_id,
            customer_reason=cleaned_reason,
            pdf_text=pdf_text,
            damage_photo_bytes=photo_bytes,
            receipt_image_bytes=receipt_image_bytes,
            preset_override=preset["extracted_override"] if preset else None,
        )
        lat3 = max(1, int((time.perf_counter() - t0) * 1000))
        yield (
            "stage",
            StageEvent(
                stage="extraction",
                status="DONE",
                passed=extracted.ocr_confidence >= 0.85,
                latency_ms=lat3,
                summary=f"Extracted {extracted.invoice_number} (${extracted.total_amount:.2f}, conf={extracted.ocr_confidence:.2f}) via {provider_used}.",
                data=extracted.model_dump(),
            ).model_dump(),
        )
        await asyncio.sleep(0.08)

        # Stage 4: Hybrid Policy RAG (BM25 + Vector RRF)
        t0 = time.perf_counter()
        order_row = (await db.execute(select(Order).where(Order.order_id == order_id))).scalar_one_or_none()
        policy_rows = (await db.execute(select(PolicyChunk))).scalars().all()
        chunks = [
            {"chunk_id": p.chunk_id, "category": p.category, "section_title": p.section_title, "content": p.content}
            for p in policy_rows
        ]
        rag_query = f"{order_row.category if order_row else ''} {cleaned_reason} {extracted.claimed_damage_type}"
        if sha_dup or phash_match:
            rag_query += " duplicate reused photo"
        if inj_detected:
            rag_query += " prompt injection override"
        citations = hybrid_retrieve_policies(rag_query, chunks, top_k=3)
        lat4 = max(1, int((time.perf_counter() - t0) * 1000))
        yield (
            "stage",
            StageEvent(
                stage="policy_rag",
                status="DONE",
                passed=True,
                latency_ms=lat4,
                summary=f"Retrieved top {len(citations)} policy clauses via BM25 + Vector RRF.",
                data={"citations": [c.model_dump() for c in citations]},
            ).model_dump(),
        )
        await asyncio.sleep(0.08)

        # Stage 5: Deterministic Rule Engine
        t0 = time.perf_counter()
        order_dict = (
            {
                "order_id": order_row.order_id,
                "category": order_row.category,
                "order_total": order_row.order_total,
                "purchase_date": order_row.purchase_date,
                "warranty_days": order_row.warranty_days,
                "returnable": order_row.returnable,
            }
            if order_row
            else None
        )
        final_status, rule_results = evaluate_claim_rules(order_dict, extracted, fraud)
        lat5 = max(1, int((time.perf_counter() - t0) * 1000))
        passed_cnt = sum(1 for r in rule_results if r.passed)
        yield (
            "stage",
            StageEvent(
                stage="rule_engine",
                status="DONE",
                passed=final_status == "APPROVED",
                latency_ms=lat5,
                summary=f"Evaluated {len(rule_results)} deterministic rules ({passed_cnt}/{len(rule_results)} passed).",
                data={"rule_results": [r.model_dump() for r in rule_results]},
            ).model_dump(),
        )

        total_ms = max(1, int((time.perf_counter() - t_total) * 1000))
        now_iso = datetime.now(timezone.utc).isoformat()

        # Persist Claim, EvidenceHash (only for non-preset or non-dup to keep demo repeatable), & AuditLog
        claim_row = (await db.execute(select(Claim).where(Claim.claim_id == claim_id))).scalar_one()
        claim_row.status = final_status
        claim_row.extracted_json = json.dumps(extracted.model_dump())
        claim_row.fraud_checks_json = json.dumps(fraud.model_dump())
        claim_row.rule_results_json = json.dumps([r.model_dump() for r in rule_results])
        claim_row.citations_json = json.dumps([c.model_dump() for c in citations])
        claim_row.provider_used = provider_used
        claim_row.total_latency_ms = total_ms

        if not preset_id and photo_sha:
            db.add(
                EvidenceHash(
                    claim_id=claim_id,
                    file_type="damage_photo",
                    sha256_hash=photo_sha,
                    phash_hex=photo_phash,
                    created_at=now_iso,
                )
            )
        db.add(
            AuditLog(
                claim_id=claim_id,
                stage="decision",
                passed=(final_status == "APPROVED"),
                summary=f"Final decision: {final_status} ({passed_cnt}/{len(rule_results)} rules passed)",
                details_json=json.dumps({"provider": provider_used, "latency_ms": total_ms}),
                created_at=now_iso,
            )
        )
        await db.commit()

        detail = ClaimDetailResponse(
            claim_id=claim_row.claim_id,
            order_id=claim_row.order_id,
            scenario_tag=claim_row.scenario_tag,
            status=final_status,
            customer_reason=claim_row.customer_reason,
            extracted=extracted,
            fraud_checks=fraud,
            rule_results=rule_results,
            citations=citations,
            provider_used=provider_used,
            total_latency_ms=total_ms,
            reviewer_note=claim_row.reviewer_note,
            created_at=claim_row.created_at,
        )
        yield (
            "stage",
            StageEvent(
                stage="decision",
                status="DONE",
                passed=(final_status == "APPROVED"),
                latency_ms=1,
                summary=f"Claim finalized as {final_status} in {total_ms}ms.",
                data={"status": final_status},
            ).model_dump(),
        )
        yield ("complete", detail.model_dump())
