# ClusterMind AI — v17.0.0

**Predict. Decide. Optimize. Explain. — now in real time.**
An Agentic-AI Powered Decision Engine for Smart GPU Cluster Management.

> Hackathon theme: *Build the Smart Layer for Compute*

---

## What's new in v17

- **"Alternatives considered" on every Approval Center card.** Cards backed
  by an agent decision that recorded the options it weighed (via the new
  `choices` field on `ApprovalRequestOut`) now expose an expandable
  "Alternatives considered" section listing each candidate, its detail, and
  whether it was the one selected. Cards without `choices` render exactly as
  before — the section is omitted, not shown empty.
- **"Decision Confidence and Human Handover" — one name, one module.** The
  governance layer that classifies every AI decision as auto-executed or
  human-reviewed (previously referred to inconsistently as the "Decision
  Confidence Engine" in the backend and "Approval Center" in the UI) now
  ships under a single, consistent name across the sidebar, the page header,
  and this README. See [Decision Confidence and Human Handover](#decision-confidence-and-human-handover)
  below for the full design.
- `DESIGN_NOTES.md` added at the project root — a short write-up of the key
  design choices for this module (thresholding, audit trail, why decisions
  aren't paused, etc.) for evaluation/deliverables.
- A short slide deck (`ClusterMindAI_slides.pptx`) added summarizing the
  product, the agents, and this module for presentation purposes.

---

## What's new in v10

- **Decision tree diagram fixed** — candidates are now ordered by real GPU
  identity instead of always putting the winner in the first slot, so the
  "why this GPU, why not others" tree genuinely reflects which physical card
  won each time, and the winner is always guaranteed to be visible.
- **AI Assistant chatbot fixed & extended**:
  - It was completely missing from the Admin Console — it's now mounted
    there too, not just on the operator dashboard.
  - New **RAM/VRAM estimation** capability: ask things like *"koto RAM lagbe
    for ResNet-50 training?"* or *"how much RAM for a 7B LLM?"* and it
    answers from a workload knowledge base (or parameter-count sizing for
    LLMs), cross-checked against the live GPU fleet for a concrete
    recommendation.
- **Real operator accounts** — Admin can now create operators with an actual
  **Operator ID + password**, assign specific GPUs to them (with a genuine
  success confirmation), edit/disable/remove them, and all of it persists
  across reloads. The operator Sign-in page now actually **checks these
  credentials** — previously any username/password combination logged in.
  Default admin login remains `admin` / `admin123`; demo operator logins are
  `operator1` / `operator123` and `operator2` / `operator123`.

## What's new in v4

- **Real-time WebSocket push** (`/ws`) — the dashboard, job queue, and decision
  logs update the instant the simulator ticks, no polling required. The topbar
  shows a live "Live · WebSocket" badge with automatic reconnect/backoff if
  the socket drops.
- **ML-driven job outcomes** — every submitted job is stamped with the
  Scheduler Agent's ML-predicted success % at submission time. When the job
  finishes, the simulator rolls a realistic chance of failure based on that
  number (e.g. 87% predicted success → ~13% chance of landing on `failed`
  instead of `completed`) rather than always succeeding. A failed job bumps
  its GPU's `failure_risk` and logs an explanation ("Job X failed on GPU Y —
  predicted 87%, but hardware fault occurred").
- **Prediction Accuracy stat** — a new Dashboard stat card comparing every
  finished job's ML-predicted outcome against what actually happened. This is
  the strongest live proof of the "hybrid rule + ML" claim.
- **ML Confidence Score, front and center** — the Scheduler result panel now
  surfaces the winning GPU's ML success probability as its own stat, not just
  buried in a reason string.
- **Decision-tree explainability diagram** — "why this GPU, why not others" is
  now a visual decision tree (winner in green, rejected candidates in red with
  their dominant rejection reason) instead of just a text list.
- **Cost dashboard with $ context** — "Money Saved Today" now shows *how many*
  GPUs were idled to earn that saving, not just the number.
- **Functional notification toggle** — Settings → Enable Notifications now
  actually mutes/unmutes toast alerts (persisted), instead of being a
  decorative switch. Alerts still accumulate in the bell dropdown either way.
- **Job Queue ML column** — every job row now shows its ML-predicted success %
  color-coded, and failed jobs show the hardware-fault explanation on hover.

---

## Overview

ClusterMind AI is a full-stack platform for monitoring and managing a GPU cluster.
A live telemetry simulator drives real GPU metrics into a SQLite database every 2
seconds, and five independent AI agents reason over that data to enforce fair
quotas, schedule jobs, predict failures, recommend cost savings, and explain
every decision in plain language.

- **Fair-Share Agent** — enforces per-team GPU quotas with over-quota borrowing (inspired by NVIDIA Run:ai; see "Related Work").
- **Scheduler Agent** — picks the best GPU for a job using a weighted scoring formula + ML.
- **Health Agent** — rule + ML-based failure-risk prediction from temperature/usage.
- **Cost Agent** — detects idle GPUs and estimates shutdown savings.
- **Explain Agent** — turns every agent decision into a natural-language explanation.

The frontend is a 1:1 port of the original Stitch "Achromatic Precision" design
(dark, monochrome, glass/CRT terminal aesthetic) rebuilt as a fully wired React app —
no mock data, every screen reads and writes through the FastAPI backend.

---

## Methodology — what's real vs. simulated

Full transparency, since judges and reviewers will ask:

- **Telemetry is simulated, not read from real GPU hardware.** `simulator.py`
  drives every metric with a correlated random-walk (usage pulls temperature
  and power toward a physically plausible target, rather than three
  independent random numbers) every 2 seconds. There's no `nvidia-smi` or
  DCGM integration yet — see the Future Roadmap.
- **Both ML models are trained on synthetic data**, because no real
  historical failure/job-outcome dataset exists for a simulated cluster.
  What makes this legitimate rather than hand-waved: each model holds out a
  20% test split it never trains on, and reports accuracy/ROC-AUC/confusion
  matrix on that held-out data via `GET /model/metrics` — so the "ML" claim
  is checkable, not just asserted.
- **`POST /model/retrain`** re-fits both models on real accumulated job
  outcomes and telemetry once the simulator has produced enough of them
  (≥50 finished jobs / telemetry rows), falling back to the synthetic
  baseline and saying so explicitly otherwise — it never silently pretends
  a live retrain happened when the sample was too small to trust.
- **Admin/operator auth is demo-mode** (client-side session, no password
  hashing or JWT) — see the v3 section below.

---

## Related Work & Inspiration

This project's core ideas are not invented from scratch — they mirror problems real infrastructure
companies have built (and sold) products around. Being upfront about that is more credible than
pretending the concept is novel:

- **[NVIDIA Run:ai](https://www.nvidia.com/en-us/software/run-ai/)** — Run:ai built Kubernetes-based
  GPU orchestration with project quotas, over-quota borrowing from idle teams, and fractional/MIG GPU
  sharing. NVIDIA acquired Run:ai (deal reports put it near $1B) and later open-sourced its scheduling
  engine as **KAI Scheduler**. Our **Fair-Share Agent** (`agents/fairshare_agent.py`, `/teams` routes)
  reimplements this exact quota/borrowing model at a small/simulated scale.
- **NVIDIA DCGM (Data Center GPU Manager)** — NVIDIA's real GPU telemetry/health-monitoring toolkit.
  Our Health Agent's role is directly analogous, minus real hardware access (see Methodology above).
- **Tesla Dojo's predictive maintenance** — reported to monitor thousands of custom chips and flag
  failures ~72 hours ahead using ML on live telemetry, to avoid costly training downtime. This is the
  real-world version of what our Health Agent + `/model/metrics` are a small-scale demonstration of.
- **Determined AI / MLOps schedulers** — ML-based GPU utilization scheduling in training platforms,
  the same problem space as our Scheduler Agent.

**How this project differs, deliberately:** every one of the tools above surfaces its decisions as
dashboards, graphs, or logs a human has to interpret. This project's **Explain Agent** turns every
Scheduler / Health / Cost / Fair-Share decision into a plain-English sentence — the goal isn't to
out-engineer Run:ai's orchestration at data-center scale, it's to demonstrate the same allocation
logic with an accessible, narrated "why" layer on top, which is where the *Agentic* half of the name
comes from.

---

## The Fair-Share Agent (5th agent, quota-aware scheduling)

Inspired by Run:ai's project-quota model, `agents/fairshare_agent.py` adds a 5th agent that runs before
the Scheduler Agent picks a GPU:

1. A **Team** (`/teams`) has a `gpu_quota` (deserved concurrent GPU-equivalents) and `priority_weight`.
2. Submitting a job with a `team_id` runs a quota check:
   - **Within quota** → scheduled normally.
   - **Over quota, but the cluster has idle capacity** → allowed as an explicit **borrow** (temporary,
     reclaimed first if another team needs its share back) — mirrors Run:ai's over-quota borrowing.
   - **Over quota, cluster tight** → the job is held (`409`) rather than starving another team.
3. Every decision is narrated by the Explain Agent (`explain_fairshare`) and logged to
   `/logs?decision_type=fairshare`, and `GET /teams/usage` exposes live quota utilization per team for
   the dashboard.

---

## Testing

A pytest suite lives in `backend/tests/` covering the agent logic in
isolation (`test_agents.py`) and the live HTTP API end-to-end against a
throwaway SQLite file (`test_api.py`):

```bash
cd backend
pip install -r requirements.txt --break-system-packages
python -m pytest tests/ -v
```

32 tests, covering: GPU scoring/ranking rules, job-type inference, critical-status
and insufficient-memory rejection, health-risk thresholds, idle-cost detection,
Fair-Share quota/borrowing rules, and the `/gpus`, `/jobs`, `/scheduler`, `/predict`,
`/model/metrics`, `/model/retrain`, and `/teams` endpoints.

---

## What's new in v3

- **Admin Console** at `/admin/login` — a second, separate login for cluster
  root-admins, fully isolated from the operator session.
  - Demo credentials: `admin` / `admin123`
  - **Cluster Overview** — live GPU fleet + cluster health, same backend data
    as the operator dashboard, admin-styled (gold accent).
  - **Operators** — manage team members, roles (Admin/Operator/Viewer), and
    enable/disable accounts.
  - **GPU Access** — grant/revoke which GPUs each operator may schedule jobs on.
  - **Settings** — notifications, security (2FA/auto-logout), maintenance mode,
    per-operator GPU ceilings.
- Operator login now links out to the Admin Console, and the operator sidebar
  footer links back to it too.
- Version bumped to v3.0.0 across the UI.

> Note: operator/admin login remain demo-mode (client-side session, no real
> password hashing/JWT) to match the rest of the app. Swap in real auth before
> using this outside a hackathon demo.

---

## Architecture

```
┌─────────────┐   REST/JSON + WebSocket ┌──────────────┐        ┌──────────────┐
│   React 19  │ ─────────────────────▶ │   FastAPI     │ ─────▶ │   SQLite     │
│  (Vite/TS)  │ ◀───────────────────── │ + SQLAlchemy  │ ◀───── │  sqlite.db   │
└─────────────┘   /ws pushes every 2s   └──────┬───────┘        └──────────────┘
                                                │
                                     ┌──────────┴───────────┐
                                     │ Telemetry Simulator  │  (async background task)
                                     └──────────┬───────────┘
                                                │
                       ┌────────────┬───────────┼────────────┬─────────────┐
                       │            │           │            │             │
                 Scheduler      Health        Cost        Explain     Decision
                  Agent         Agent         Agent        Agent        Logs
```

---

## Folder Structure

```
ClusterMindAI/
├── backend/
│   ├── app/
│   │   ├── agents/            # scheduler_agent, health_agent, cost_agent, explain_agent
│   │   ├── routes/             # gpus, jobs, scheduler, predictions, optimizations, logs, dashboard
│   │   ├── main.py             # FastAPI app, lifespan, simulator launch
│   │   ├── database.py         # SQLAlchemy engine/session
│   │   ├── models.py           # ORM tables
│   │   ├── schemas.py          # Pydantic request/response models
│   │   ├── simulator.py        # background telemetry tick loop
│   │   └── seed.py             # initial GPU fleet seed
│   ├── requirements.txt
│   └── Dockerfile
├── frontend/
│   ├── src/
│   │   ├── pages/              # Dashboard, Gpus, Scheduler, Predictions, Optimization, DecisionLogs, Settings, Login, NotFound
│   │   ├── components/         # Sidebar, Topbar, AppLayout, StatCard, StatusBadge, GaugeBar, MiniLineChart
│   │   └── lib/                # api.ts (typed Axios client), useAuth.ts
│   ├── index.html
│   └── Dockerfile
├── database/
│   └── sqlite.db               # created automatically on first run
├── data/
│   └── gpu_metrics.json        # sample telemetry snapshot
├── docker-compose.yml
├── .env.example
└── README.md
```

---

## Installation & Running Locally

### 1. Backend (FastAPI)

```bash
cd backend
pip install -r requirements.txt --break-system-packages   # or use a virtualenv
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

The API is now live at `http://localhost:8000` (interactive docs at `/docs`).
On first run it automatically creates `database/sqlite.db` and seeds 8 GPUs.
The telemetry simulator starts automatically and updates every GPU every 2 seconds.

### 2. Frontend (React + Vite)

```bash
cd frontend
npm install
npm run dev
```

Visit `http://localhost:5173`. Copy `frontend/.env` (already included) and adjust
`VITE_API_URL` if your backend runs elsewhere.

### 3. Docker (both services)

```bash
docker compose up --build
```

- Backend: `http://localhost:8000`
- Frontend: `http://localhost:5173`

---

## Database Setup

No manual migration step is required — SQLAlchemy's `Base.metadata.create_all`
creates all six tables (`gpus`, `jobs`, `predictions`, `optimization`,
`telemetry_history`, `decision_logs`) on first launch, and `seed.py` populates
an initial 8-GPU fleet if the table is empty.

To reset the database, simply delete `database/sqlite.db` and restart the backend.

**Upgrading from an older copy of this project?** `Base.metadata.create_all()` only creates tables
that don't exist yet — it does **not** add new columns to an already-existing table. Since the
Fair-Share Agent added `team_id`/`borrowed_over_quota` to `jobs` and a new `teams` table, delete the
old `database/sqlite.db` once so it regenerates with the new schema (the 8-GPU fleet and 3 demo teams
reseed automatically on next start).

---

## API Documentation

Interactive Swagger UI: `http://localhost:8000/docs`

| Method | Endpoint          | Description                                       |
|--------|-------------------|----------------------------------------------------|
| GET    | `/gpus`           | List all GPUs with live telemetry                  |
| GET    | `/gpus/{id}`      | Get a single GPU                                    |
| GET    | `/dashboard`      | Aggregated stats + fleet + recent predictions/logs  |
| GET    | `/history`        | Telemetry history (optionally filtered by GPU)      |
| GET    | `/predictions`    | Stored failure predictions                          |
| POST   | `/predict`        | Run the Health Agent (one GPU or all)                |
| GET    | `/optimizations`  | Stored cost-optimization recommendations             |
| POST   | `/optimize`       | Run the Cost Agent (one GPU or all)                  |
| GET    | `/logs`           | Decision log timeline (filter by type / search)      |
| POST   | `/explain`        | Generate a natural-language explanation for a decision |
| POST   | `/jobs`           | Submit a job — routed live via the Scheduler Agent   |
| GET    | `/jobs`           | List submitted jobs                                  |
| POST   | `/scheduler`      | Dry-run scheduler recommendation (no state mutation)  |
| POST   | `/simulate`       | Manually advance the telemetry simulator by N ticks   |
| GET    | `/health`         | Service health check                                  |
| GET    | `/metrics`        | Fleet-wide aggregate metrics                          |
| GET    | `/statistics`     | Job/prediction/optimization counters                  |
| GET    | `/model/metrics`  | Held-out test accuracy/ROC-AUC/confusion matrix for both ML models |
| POST   | `/model/retrain`  | Re-fit both ML models on real accumulated job/telemetry data |
| GET    | `/teams`          | List teams/projects with GPU quotas                    |
| POST   | `/teams`          | Create a team with a `gpu_quota` and `priority_weight` |
| GET    | `/teams/usage`    | Live quota utilization per team (drives the Fair-Share Agent) |
| DELETE | `/teams/{id}`     | Remove a team                                          |

---

## AI Agents

### Scheduler Agent
```
score = temperature + usage + memory_usage_pct + (queue_length × 5) + failure_risk
```
Lowest score wins. GPUs with `status == critical` are rejected outright.

### Health Agent (rule-based)
| Condition                          | Failure Risk |
|-------------------------------------|--------------|
| temp > 90 **and** usage > 90         | 95%          |
| temp > 85 **and** usage > 80         | 80%          |
| temp < 70 **and** usage < 70         | Low (≤ 10%)  |
| otherwise                            | Interpolated |

### Cost Agent
GPUs under 5% usage for over an hour are flagged for shutdown, with savings
estimated against an assumed $2.50/GPU-hour.

### Explain Agent
Converts every agent's structured output into a natural-language sentence that is
persisted to `decision_logs` alongside a confidence score.

---

## Decision Confidence and Human Handover

A governance layer that sits between the AI agents and the audit log. Every
decision produced by the Scheduler, Health, and Cost agents is routed through
it before being written to `decision_logs`, so no AI action reaches the log
(or, when confidence is low, a human reviewer) without first being scored and
classified.

**How it works:**
1. **Normalize** — each agent's own signal (score gap for the Scheduler, risk
   reading for Health, idle-usage/duration for Cost) is converted into a
   0–100 confidence score.
2. **Classify** — `confidence >= 80` → `AUTO_EXECUTE`; `confidence < 80` →
   `HUMAN_APPROVAL_REQUIRED`.
3. **Log** — a `DecisionLog` row is written either way, now carrying a
   `decision_status` column, so the full history of both auto-executed and
   escalated decisions is visible on the Decision Logs page.
4. **Handover** — anything below the threshold is automatically filed into
   the **Human Approval Queue** (`/approval` API, `POST /approval/create`,
   `GET /approval/pending`, `POST /approval/{id}/approve|reject`) for a
   human operator to accept or reject.

**Where it lives:**
- **Backend:** `backend/app/agents/confidence_engine.py` (scoring +
  classification + audit logging) and `backend/app/routes/approval.py` (the
  queue API).
- **Frontend:** the **Approval Center** page (`/approval-center`) — reachable
  from the sidebar — is the human-facing side of this module. It shows the
  pending queue, an agent-agreement rate stat, and lets an operator
  approve/reject each escalated decision.

Agents keep executing their simulated action immediately (this is a
cluster-management *simulation*, not a live infra-control plane with
something to pause), so low-confidence decisions are additionally queued for
human review rather than blocking — giving full governance visibility
without disrupting the existing demo flows. See `DESIGN_NOTES.md` for the
full rationale behind this and other design choices.

---

## Frontend Design System

The UI is ported exactly from the original Stitch export — "Achromatic Precision":
pure black/white palette, Geist display type, JetBrains Mono for labels/metadata,
glass "cyber-shield" panels with corner brackets, CRT scanline overlay, and a
glow-pulse status indicator. All design tokens (`code.html`'s Tailwind config and
`DESIGN.md`) were carried over 1:1 into `frontend/src/index.css` as Tailwind v4
`@theme` variables — no visual redesign, only new connected screens built in the
same language.

---

## Screenshots

_Add screenshots of the Dashboard, GPUs, Scheduler, and Decision Logs pages here._

---

## Future Roadmap

- Kubernetes integration for real pod-level scheduling
- NVIDIA DCGM telemetry ingestion to replace the simulator with real hardware metrics
- Scikit-learn-based failure prediction model to replace the rule-based Health Agent
- Multi-tenant auth (JWT) replacing the current demo session flow
- Websocket push updates in place of 2-second polling
