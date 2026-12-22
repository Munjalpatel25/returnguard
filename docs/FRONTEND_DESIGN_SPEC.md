# ReturnGuard — Frontend Design & UX Specification (For Claude Sonnet 5.5)

> **Contract Reference:** Strictly implement against `E:\returnguard\docs\API_CONTRACT.md`.

## 1. Visual Direction
- **Aesthetic:** Crisp, modern enterprise FinTech/AI SaaS (dark-slate or high-contrast light theme with subtle glass/border hierarchy, emerald/amber/rose status pills, monospace latency & hash badges).
- **Never sacrifice UI quality:** Smooth Framer Motion / CSS transitions on pipeline stages, clean typography, zero cramped tables, responsive layout.

## 2. Pages & Navigation
1. **Top Header (`ReturnGuard AI`):**
   - Left: Shield icon + **ReturnGuard AI** + `v1.0` badge
   - Center Tabs: `Verify Claim` (`/`) | `Review Queue` (`/queue`, with live badge count of `NEEDS_REVIEW`) | `Eval Benchmarks` (`/evals`)
   - Right: Live Health Pill (`🟢 Groq Ready` / `🟡 Mock Mode` from `GET /api/v1/health`)
2. **Main Workspace (`/` — `Verify Claim`):**
   - **Quick Demo Bar:** 5 one-click preset buttons (`Valid Claim`, `Tampered Receipt`, `Reused Photo`, `Expired Warranty`, `Prompt Injection`) fetched from `GET /api/v1/presets`.
   - **3-Panel Grid:**
     - **Left Panel (Evidence & Submission):** Order ID input, claim reason textarea, drag-and-drop Receipt + Damage Photo uploader, and live file preview.
     - **Center Panel (Live SSE Pipeline Stepper):** Connects to `GET /api/v1/claims/{id}/stream` and animates each stage (`Duplicate Check` → `Sanitizer` → `Multimodal Extraction` → `Hybrid Policy RAG` → `Rule Engine` → `Final Decision`) with exact `latency_ms` badges and expandable stage details.
     - **Right Panel (Auditable Decision Card):** Status banner (`APPROVED` / `REJECTED` / `NEEDS_REVIEW`), rule-by-rule pass/fail pills, clickable Policy Citations (RRF score + BM25/Vector ranks), and an inline **Human Review Override** form (`POST /api/v1/claims/{id}/review`) when status is `NEEDS_REVIEW`.
3. **Review Queue (`/queue`):**
   - Filterable table/cards of escalated & processed claims (`GET /api/v1/claims`), clicking any row opens full audit details + review modal.
4. **Eval Benchmarks (`/evals`):**
   - Interactive **Recharts** bar/comparison charts from `GET /api/v1/evals`: Baseline Single-Prompt vs. ReturnGuard Full System (Macro-F1, Fraud Catch Rate, False-Approval Rate, P95 Latency) + per-category breakdown.
