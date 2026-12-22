# ReturnGuard AI — Deployment Guide

## 1. Local Docker Compose
Run the full stack (FastAPI backend + Next.js frontend) with one command:

```powershell
cd E:\returnguard
# Uses your local .env automatically (defaults to LLM_MODE=mock if absent)
docker compose up --build
```
- Frontend UI: `http://localhost:3000`
- Backend API & Swagger: `http://localhost:8000/docs`
- Stop containers: `docker compose down`

---

## 2. Push to GitHub (Important Cleanup First)
`create-next-app` initialized a nested `frontend/.git` directory. Remove it **before** initializing Git at the repository root so `frontend` is tracked normally (not as a broken submodule):

```powershell
cd E:\returnguard
Remove-Item -Recurse -Force .\frontend\.git
git init
git status   # Confirm .env is NOT listed (it is gitignored)
git add .
git commit -m "Initial ReturnGuard AI v1.0"
git branch -M main
git remote add origin https://github.com/<your-username>/returnguard.git
git push -u origin main
```

> **Security:** Rotate your Groq API key in the Groq Console if it was ever shared outside `.env`.

---

## 3. Deploy Backend on Render (Free Tier)
1. Go to [Render](https://render.com) → **New** → **Blueprint** and connect your GitHub repository.
2. Render automatically reads [render.yaml](../render.yaml) (`returnguard-api`, `rootDir: backend`, Docker runtime, health check `/api/v1/health`).
3. Supply your secrets when prompted:
   - `GROQ_API_KEY`: your live Groq key
   - `GEMINI_API_KEY`: optional fallback key
   - `FRONTEND_URL`: temporarily `http://localhost:3000` (update after Vercel deploys)
4. Copy the live backend URL (e.g., `https://returnguard-api.onrender.com`).

---

## 4. Deploy Frontend on Vercel (Free Tier)
1. Go to [Vercel](https://vercel.com) → **Add New Project** and import the same GitHub repository.
2. Configure:
   - **Root Directory:** `frontend`
   - **Environment Variable:** `NEXT_PUBLIC_API_URL` = your Render backend URL (no trailing slash)
3. Deploy and copy your Vercel URL (e.g., `https://returnguard.vercel.app`).
4. Go back to Render → **Environment** and set `FRONTEND_URL` to your Vercel URL (comma-separate multiple origins if needed), then redeploy.

*(GitHub Actions in `.github/workflows/ci.yml` automatically runs all 50 backend pytest cases, the CI Macro-F1 / Recall@3 eval gate, and the frontend typecheck/lint/build on every push and PR.)*
