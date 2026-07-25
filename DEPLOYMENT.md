# ClusterMind AI — Deployment Guide

Ei project **3 vabe** run kora jay:
1. **Local** (backend + frontend nijer PC te pashapashi)
2. **Backend → Render**
3. **Frontend → Vercel**

Sob setup already kore deya ache. Niche step-by-step dekhen.

---

## 1. Local e run korar niyom

### Backend (FastAPI)
```bash
cd backend
python -m venv venv
source venv/bin/activate        # Windows: venv\Scripts\activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```
Backend chalu hobe: `http://localhost:8000` (docs: `http://localhost:8000/docs`)

### Frontend (React + Vite)
```bash
cd frontend
npm install
npm run dev
```
Frontend chalu hobe: `http://localhost:5173`

`frontend/.env` file e already ache:
```
VITE_API_URL=http://localhost:8000
```
Eita local backend er sathe connect kore. Kichu change korar dorkar nai.

### Docker diye local e (optional)
Root folder theke:
```bash
docker compose up --build
```
Backend: `localhost:8000`, Frontend: `localhost:5173`

---

## 2. Backend deploy → Render

1. Ei pura project GitHub e push korun (ekta repo, backend + frontend + root files shoho).
2. [render.com](https://render.com) e login/signup korun, **New + → Web Service** e click korun.
3. Apnar GitHub repo select korun.
4. Render root e `render.yaml` file ta detect korbe (Blueprint) — othoba manually configure korte chaile:
   - **Root Directory:** `backend`
   - **Runtime:** Docker (Dockerfile already ache: `backend/Dockerfile`)
   - **Instance type:** Free (demo/hackathon er jonno thik ache)
5. Environment variables (Render dashboard e add korun):
   - `DATABASE_URL` = `sqlite:////app/database/sqlite.db`
   - `ALLOWED_ORIGINS` = (age `*` rakhun, Vercel deploy howar por eita update korben — step 3 dekhen)
6. Deploy hoye gele apni ekta URL pabe, jemon:
   `https://clustermind-backend.onrender.com`
   Eita test korte browser e giye dekhen: `https://clustermind-backend.onrender.com/docs`

**Important note (SQLite + Render Free plan):** Render-er free web service er disk *ephemeral* — mane restart/redeploy hole `sqlite.db` reset hoye jay. Demo/hackathon er jonno eta shomossha na, sob shomoy fresh seed data diye shuru hobe. Data permanently rakhte chaile Render-er paid plan e **Persistent Disk** add korte hobe (`render.yaml` e already `disk:` config kora ache — free plan e eta ignore hoye jabe, paid plan e activate hobe).

---

## 3. Frontend deploy → Vercel

1. Same GitHub repo Vercel e import korun ([vercel.com](https://vercel.com) → **Add New → Project**).
2. **Root Directory:** `frontend` select korun (Vercel auto-detect korbe eta Vite project).
3. **Environment Variables** e add korun:
   - `VITE_API_URL` = apnar Render backend er URL, jemon `https://clustermind-backend.onrender.com`
   (Production + Preview dujaygay add korun — reference: `frontend/.env.production.example`)
4. Deploy click korun. Build command auto: `npm run build`, output: `dist` (already `frontend/vercel.json` e configure kora ache, SPA routing/refresh o kaj korbe).
5. Deploy shesh hole apni URL pabe, jemon `https://clustermind-ai.vercel.app`

### Backend e Vercel URL add korun (CORS)
Vercel deploy howar por, Render dashboard e fire jaan, backend service er env var:
```
ALLOWED_ORIGINS=https://clustermind-ai.vercel.app
```
(comma diye multiple URL o deya jay: `https://a.vercel.app,https://b.vercel.app`)
Save korle Render automatically redeploy hobe.

---

## Quick checklist

- [ ] GitHub e push kora (backend + frontend + root files shoho)
- [ ] Render e backend deploy, `DATABASE_URL` + `ALLOWED_ORIGINS` env var set
- [ ] Backend URL test kora (`/docs` load hocche)
- [ ] Vercel e frontend deploy, `VITE_API_URL` env var e Render URL set
- [ ] Render `ALLOWED_ORIGINS` e Vercel URL update kora
- [ ] Vercel URL open kore full app test kora (login, dashboard, websocket "Live" badge dekha)

Ei ordar e (backend age, tarpor frontend, tarpor CORS update) korle kono issue hobe na.

---

## Troubleshooting: "GPU/Live Demo/Chatbot/Scheduler/Admin — kichui kaj kore na"

Ei symptom-ta (ekshathe SOB feature-i kaj na kora) prai shomoy code-er bug na —
karon dashboard, live demo, chatbot, scheduler, admin panel — **shob-i** ekta
common jinis er upor depend kore: frontend theke `VITE_API_URL` e correctly
API call jawa. Eita fail korle sob page-i khali/broken dekhabe.

Ei version-e ekta **connection diagnostics banner** add kora hoyeche — backend-e
connect korte na parle app-er top-e lal ekta banner dekhabe, jate exact
configured API URL o ki thik nai eta bujha jay. Deploy korar por app open kore
prothome eita dekhun.

**Step-by-step check korun:**

1. **Render backend আসলে live ache kina check korun:** Render dashboard e
   giye service-ta open korun, status "Live" dekhacche kina dekhun. Tারপর
   browser e direct `https://<your-backend>.onrender.com/docs` open korun —
   ei page load hole backend thik ache.
   - Free plan e backend 15 minute inactive thakle "sleep" e chole jay,
     pরের request e 30-60 second lagbe wake up hote. Eita normal, error na.
2. **Vercel-e `VITE_API_URL` set ache kina check korun:** Vercel project →
   Settings → Environment Variables. Value ta apnar Render backend-er
   **exact** URL hote hobe (trailing slash chara), e.g.
   `https://clustermind-backend.onrender.com`.
   - **Env var change korar por sudhu "Save" korle hobe na — pura redeploy
     korte hobe**, karon Vite build-time e env var-gulo bake kore dey.
     Deployments tab e giye latest deployment-er "..." menu theke
     **Redeploy** korun.
3. **Render-e `ALLOWED_ORIGINS` set ache kina check korun:** Value ta apnar
   Vercel-er live URL hote hobe (e.g. `https://your-app.vercel.app`), `*` na.
   Eita na thakle backend Vercel theke asha request block kore dite pare.
4. **Browser DevTools (F12) → Network tab e check korun:** Vercel site open
   kore ekta API call (jemon `/dashboard`) click korle ki URL e giye hitting
   hocche dekhun. `localhost:8000`-e giye thakle mane `VITE_API_URL` build-e
   set hoyni — Step 2 abar korun.
5. **Admin panel-e GPU add/access na hole:** ei feature backend-er
   `/gpus` (POST) ebong `/gpu-requests` endpoint use kore — upor-er
   1-4 step thik thakle eita automatically kaj korbe, karon admin panel-o
   same `VITE_API_URL`-e call kore.
6. **SQLite data restart-e chole jacche?** Render free plan-e disk
   persistent na, tai proti redeploy/restart-e database fresh seed data
   diye abar shuru hoy — eita expected behavior, bug na. Data permanently
   rakhte hole Render-er paid plan-e upgrade kore Persistent Disk add
   korte hobe (`render.yaml`-e disk config already ready ache, comment
   out kora — paid plan-e uncomment kore use korte parben).

Upor-er shob kichu check kora hoye gele o problem thakle, Render backend-er
**Logs** tab-e giye exact error message ta dekhun — eita diye exact culprit
identify kora shohoj hobe.
