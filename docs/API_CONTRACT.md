# ReturnGuard — Technical Requirements & API Contract (v1.0)

> **Workflow Rule:** Backend (FastAPI + PostgreSQL/pgvector + Groq/Gemini + Eval Harness) and Frontend (Next.js + TypeScript + Tailwind CSS) must strictly adhere to these contracts.

---

## 1. System Architecture Overview
- **Project Root:** `E:\returnguard`
- **Backend:** `E:\returnguard\backend` (Python 3.11+, FastAPI, Pydantic v2, SQLAlchemy async, SQLite/PostgreSQL+pgvector, Redis/in-memory fallback, Groq + Gemini + Mock LLM adapter)
- **Frontend:** `E:\returnguard\frontend` (Next.js App Router, TypeScript, Tailwind CSS, Recharts, Lucide React)
- **Evals & Seed Data:** `E:\returnguard\evals` & `E:\returnguard\scripts`

---

## 2. Core Data Contracts (TypeScript / Pydantic Parity)

### `ClaimStatus`
`"PENDING" | "PROCESSING" | "APPROVED" | "REJECTED" | "NEEDS_REVIEW"`

### `PipelineStage`
`"duplicate_check" | "sanitizer" | "extraction" | "policy_rag" | "rule_engine" | "decision"`

### `RuleResult`
```json
{
  "rule_id": "WARRANTY_WINDOW",
  "rule_name": "30-Day Return / Warranty Window",
  "passed": true,
  "actual_value": "12 days since purchase",
  "expected_value": "<= 30 days",
  "severity": "CRITICAL",
  "message": "Claim submitted within 30-day return window."
}
```

### `PolicyCitation`
```json
{
  "chunk_id": "pol_elec_3_2",
  "section_title": "Section 3.2 — Electronics Return & Defect Policy",
  "content": "Defective electronics may be returned within 30 days with original receipt...",
  "rrf_score": 0.0328,
  "bm25_rank": 1,
  "vector_rank": 2
}
```

### `ExtractedEvidence`
```json
{
  "merchant_name": "NovaMart Electronics",
  "invoice_number": "INV-2026-8841",
  "purchase_date": "2026-12-10",
  "total_amount": 249.99,
  "currency": "USD",
  "items": [{ "name": "Wireless ANC Headphones", "qty": 1, "price": 249.99 }],
  "claimed_damage_type": "cracked_hinge",
  "damage_severity": "moderate",
  "ocr_confidence": 0.94
}
```

### `ClaimDetailResponse`
```json
{
  "claim_id": "clm_01J...",
  "order_id": "ORD-1001",
  "scenario_tag": "valid_claim",
  "status": "APPROVED",
  "customer_reason": "Right earcup hinge cracked out of the box.",
  "extracted": { "...": "ExtractedEvidence" },
  "fraud_checks": {
    "sha256_duplicate": false,
    "phash_match": false,
    "phash_distance": 28,
    "injection_detected": false,
    "injection_score": 0.02
  },
  "rule_results": ["...RuleResult[]"],
  "citations": ["...PolicyCitation[]"],
  "provider_used": "groq/llama-3.2-90b-vision-preview",
  "total_latency_ms": 1420,
  "reviewer_note": null,
  "created_at": "2026-12-22T12:55:00Z"
}
```

---

## 3. REST & SSE API Endpoints (`http://localhost:8000/api/v1`)

### 1. `GET /api/v1/health`
Returns DB, LLM provider circuit-breaker status, and active mode (`mock` | `live`).
```json
{
  "status": "ok",
  "llm_mode": "live",
  "providers": {
    "groq": { "state": "CLOSED", "failures": 0 },
    "gemini": { "state": "CLOSED", "failures": 0 }
  },
  "database": "connected"
}
```

### 2. `GET /api/v1/presets`
Returns the 5 one-click demo scenarios for the Quick Demo Bar (`valid_claim`, `tampered_receipt`, `duplicate_photo`, `expired_warranty`, `prompt_injection`).

### 3. `POST /api/v1/claims` (`multipart/form-data` OR `application/json` for preset)
- **Form fields:** `order_id` (str), `customer_reason` (str), `receipt_file` (optional file), `damage_photo` (optional file), `preset_id` (optional str)
- **Response (`202 Accepted`):**
```json
{
  "claim_id": "clm_01J...",
  "status": "PROCESSING",
  "stream_url": "/api/v1/claims/clm_01J.../stream"
}
```

### 4. `GET /api/v1/claims/{claim_id}/stream` (Server-Sent Events)
Emits `event: stage` JSON payloads in real time:
```json
{
  "stage": "duplicate_check",
  "status": "DONE",
  "passed": true,
  "latency_ms": 4,
  "summary": "No SHA-256 or perceptual pHash match found (min distance: 28).",
  "data": {}
}
```
Final event: `event: complete` with full `ClaimDetailResponse`.

### 5. `GET /api/v1/claims/{claim_id}`
Returns full `ClaimDetailResponse`.

### 6. `GET /api/v1/claims?status=NEEDS_REVIEW&limit=20&offset=0`
Returns paginated list `{ "items": ClaimSummary[], "total": number }`.

### 7. `POST /api/v1/claims/{claim_id}/review`
- **Body:** `{ "decision": "APPROVED" | "REJECTED", "reviewer_note": "string" }`
- **Response (`200 OK`):** Updated `ClaimDetailResponse`.

### 8. `GET /api/v1/evals`
Returns latest benchmark comparison (`baseline_single_prompt` vs. `returnguard_full_system`):
```json
{
  "dataset_size": 50,
  "last_run_at": "2026-12-22T12:55:00Z",
  "baseline": {
    "macro_f1": 0.68,
    "accuracy": 0.70,
    "fraud_catch_rate": 0.55,
    "false_approval_rate": 0.28,
    "p95_latency_ms": 3800
  },
  "full_system": {
    "macro_f1": 0.94,
    "accuracy": 0.94,
    "fraud_catch_rate": 1.00,
    "false_approval_rate": 0.03,
    "citation_recall_at_3": 0.92,
    "p95_latency_ms": 1850
  },
  "by_category": [
    { "category": "valid_claim", "baseline_f1": 0.85, "system_f1": 0.96 },
    { "category": "tampered_receipt", "baseline_f1": 0.52, "system_f1": 0.95 },
    { "category": "duplicate_photo", "baseline_f1": 0.20, "system_f1": 1.00 },
    { "category": "expired_warranty", "baseline_f1": 0.74, "system_f1": 0.95 },
    { "category": "prompt_injection", "baseline_f1": 0.45, "system_f1": 0.92 }
  ]
}
```
