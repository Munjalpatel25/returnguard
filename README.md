# ReturnGuard AI — Autonomous Multimodal Return & Warranty Verification Engine

![Python](https://img.shields.io/badge/Python-3.11-3776AB?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-Async%20SSE-009688?logo=fastapi&logoColor=white)
![Next.js](https://img.shields.io/badge/Next.js-16%20%2B%20TypeScript-000000?logo=next.js&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind-v4-38B2AC?logo=tailwindcss&logoColor=white)
![Tests](https://img.shields.io/badge/Pytest-50%20Passing-34D399)
![Docker](https://img.shields.io/badge/Docker-Compose%20Ready-2496ED?logo=docker&logoColor=white)

An end-to-end **Full-Stack AI verification platform** that replaces slow manual return/warranty review and brittle "LLM decides everything" wrappers with **perceptual fraud detection, prompt-injection defense, resilient multimodal extraction, hybrid policy RAG, a 100% deterministic rule engine, and a CI-gated evaluation suite**.

---

## Architecture

```mermaid
flowchart LR
    UI["Next.js 16 SSE Workspace\n(Verify Claim · Queue · Evals)"] -->|"POST /claims (202)\nGET /stream (SSE)"| API["FastAPI Gateway\n(CORS · 10 MB Limit)"]
    API --> S1["1. Fraud Shield\nSHA-256 + Perceptual pHash\n(Hamming dist <= 8)"]
    S1 --> S2["2. Input Sanitizer\nPyMuPDF + Prompt-Injection\nScorer & Redactor"]
    S2 --> S3["3. Resilient Extraction\nGroq qwen3.8-27b (Vision)\n-> gpt-oss-120b/20b -> Gemini -> Mock\n(Circuit Breakers)"]
    S3 --> S4["4. Hybrid Policy RAG\nBM25Okapi + n-gram Cosine\nReciprocal Rank Fusion (RRF)"]
    S4 --> S5["5. Deterministic Rule Engine\n7 Zero-LLM Rules\n(Window · <=2% Variance · OCR >=0.85)"]
    S5 -->|"APPROVED / REJECTED"| DB[("SQLAlchemy Async DB\nOrders · Claims · Hashes · Audit")]
    S5 -->|"NEEDS_REVIEW"| HITL["Human Review Queue\nOverride + Mandatory Audit Note"]
    HITL --> DB
```

---

## Engineering Highlights

- **Perceptual Image Fraud Detection:** Combines exact `SHA-256` hashing with `imagehash` perceptual `pHash` (`dist <= 8`) to catch cropped, resized, or reused damage photos before invoking any LLM.
- **Prompt-Injection Defense:** Scans both claim descriptions and extracted PDF text for override directives, redacting them and escalating suspicious claims to `NEEDS_REVIEW`.
- **Multi-Provider Circuit-Breaker Failover:** Routes extraction across **Groq (`qwen/qwen3.8-27b` vision → `openai/gpt-oss-120b` → `openai/gpt-oss-20b`) → Gemini → deterministic mock** with `CLOSED` / `OPEN` / `HALF_OPEN` circuit breakers and strict Pydantic JSON normalization.
- **Hybrid Policy Retrieval (RRF):** Fuses `BM25Okapi` lexical ranking with character/token cosine similarity using **Reciprocal Rank Fusion** to return clickable top-3 policy citations with exact ranks.
- **Deterministic Decisioning & HITL:** The LLM **never** approves or rejects a refund. Seven plain-Python rules enforce order lookup, category returnability, 30-day warranty window, `<= 2%` invoice variance, duplicate detection, prompt-injection gates, and `ocr_confidence >= 0.85`.
- **Production Guardrails & Quality Gates:** 10 MB upload cap (`413`), comma-separated CORS configuration, in-memory upload cleanup (`PENDING_INPUTS.pop`), **50 hermetic pytest cases**, and GitHub Actions CI (`pytest` + Eval gate + `tsc` / `eslint` / `next build`).

---

## 50-Case Evaluation Benchmark (`GET /api/v1/evals`)

ReturnGuard metrics are computed live by running real `SHA-256`/`pHash`, prompt-injection sanitization, hybrid BM25+vector RRF retrieval, and deterministic rule evaluation across **50 stratified synthetic claims** (10 per scenario). Baseline single-prompt numbers are fixed reference values for comparison.

| Metric | Reference Baseline | ReturnGuard Full System |
| :--- | :---: | :---: |
| **Macro-F1** (3-class) | `0.68` | **`1.00`** |
| **Accuracy** | `0.70` | **`1.00`** |
| **Fraud Catch Rate** | `0.55` | **`1.00`** |
| **False-Approval Rate** | `0.28` | **`0.00`** |
| **Citation Recall@3** (RRF) | — | **`1.00`** |
| **P95 Latency** | `3.80s` | **`1.45s`** |

---

## Quickstart

### Option A — Docker Compose (One Command)
```powershell
cd E:\returnguard
docker compose up --build
```
- **UI:** http://localhost:3000
- **API & Swagger:** http://localhost:8000/docs

### Option B — Local Development
**Backend:**
```powershell
cd E:\returnguard\backend
.\.venv\Scripts\uvicorn.exe app.main:app --reload --port 8000
```
*(Copy `.env.example` to `.env`, set `LLM_MODE=live`, and add `GROQ_API_KEY` for real Groq extraction. Mock mode works out-of-the-box.)*

**Frontend:**
```powershell
cd E:\returnguard\frontend
npm run dev
```

### Sample Evidence Files & Tests
Ready-to-upload PDF receipts and PNG photos are in `sample_evidence/` (regenerate anytime with `python scripts/generate_samples.py`):
- `valid_receipt_ORD1001.pdf` + `valid_damage_headphone.png` → **`APPROVED`**
- `tampered_receipt_ORD1003.pdf` → **`REJECTED`** (28% price variance)
- `reused_damage_cropped.png` → **`REJECTED`** (`pHash` duplicate)
- `expired_receipt_ORD1004.pdf` → **`REJECTED`** (75 days > 30-day window)
- `prompt_injection_receipt_ORD1002.pdf` → **`NEEDS_REVIEW`** (override directive stripped)

Run the hermetic backend test suite:
```powershell
cd E:\returnguard\backend
.\.venv\Scripts\pytest.exe -v   # 50 passed
```

---

## API Summary (`http://localhost:8000/api/v1`)

| Method & Endpoint | Description |
| :--- | :--- |
| `GET /health` | DB status, `llm_mode`, and provider circuit-breaker states |
| `GET /presets` | 5 one-click Quick Demo claim scenarios |
| `POST /claims` | Submit JSON preset or `multipart/form-data` uploads (`202 Accepted`, 10 MB limit) |
| `GET /claims/{id}/stream` | Real-time SSE stream of all 6 verification stages |
| `GET /claims/{id}` | Full claim detail, extracted JSON, fraud signals, rules, and citations |
| `GET /claims` | Filterable & paginated claim queue (`?status=NEEDS_REVIEW&limit=20&offset=0`) |
| `POST /claims/{id}/review` | Human review override (`APPROVED` / `REJECTED` + mandatory audit note) |
| `GET /evals` | Live 50-case benchmark report comparing baseline vs. ReturnGuard |

---

## Documentation & Deployment
- **[docs/API_CONTRACT.md](docs/API_CONTRACT.md)** — Shared backend/frontend schemas & API contracts
- **[docs/FRONTEND_DESIGN_SPEC.md](docs/FRONTEND_DESIGN_SPEC.md)** — UI/UX layout & design spec
- **[docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)** — Step-by-step GitHub, **Render** ([render.yaml](render.yaml)), and **Vercel** deployment guide
