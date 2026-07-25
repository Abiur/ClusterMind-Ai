# Design Notes — ClusterMind AI

A short write-up of the key design choices behind ClusterMind AI, with a
focus on the **Decision Confidence and Human Handover** module, since it's the
newest and most judged piece of the system.

---

## 1. Why a confidence layer at all?

An agentic system that silently auto-executes every decision it makes is
hard to trust and impossible to audit. Our four decision-making agents
(Scheduler, Health, Cost, and Fair-Share) each already produce *some* signal
about how sure they are — a score gap between candidates, a risk percentage,
an idle-duration measurement. Rather than let each agent decide for itself
whether that signal is "confident enough," we centralized that judgment into
one module: the **Decision Confidence Engine**
(`backend/app/agents/confidence_engine.py`).

This gives us one place to:
- Normalize wildly different raw signals into a single comparable 0–100
  confidence scale.
- Apply one consistent threshold (80%) across every agent, instead of each
  agent inventing its own bar.
- Guarantee every decision — high or low confidence — is written to an audit
  log (`decision_logs`) with its confidence and outcome status attached.

## 2. Why 80% as the auto-execute threshold?

80% was chosen as a deliberately conservative line: it auto-executes the
clear-cut majority of decisions (e.g. an unambiguous GPU pick, a clearly
idle GPU) while routing genuinely borderline calls — the ones most likely to
be wrong or contested — to a human. The threshold is a single constant
(`AUTO_EXECUTE_THRESHOLD` in `confidence_engine.py`), so it's trivial to tune
per-deployment or eventually make per-agent instead of global.

## 3. Why don't low-confidence decisions get paused / blocked?

ClusterMind AI is a **cluster-management simulation dashboard**, not a live
infrastructure control plane — there's no real scheduler or real GPU to
"pause" underneath it. Blocking a job submission or a shutdown recommendation
on human approval would break the existing demo flows (the simulator still
needs a job to land somewhere, a GPU's health still needs a live status)
without a real execution backend to hold the action against.

Instead, we chose an **audit-and-escalate** model: the agent's simulated
action still happens immediately, exactly as before, but any decision below
the confidence threshold is *additionally* filed into the Human Approval
Queue. This gives full governance visibility — every questionable decision
is visible and reviewable — without regressing any of the existing
functionality the rest of the app depends on. In a production deployment
with a real execution backend, the natural next step would be to make
`HUMAN_APPROVAL_REQUIRED` decisions genuinely block until reviewed; the
engine's `evaluate()` / `record_decision()` split was written specifically
so that change is a call-site decision, not a rewrite.

## 4. Why one module, two names?

Internally the backend engine is called the **Decision Confidence Engine**;
the human-facing screen where reviewers act on its output is the
**Approval Center**. Functionally they are one module — the engine produces
the queue, the Approval Center consumes it — so as of v15 we standardized on
a single umbrella name, **Decision Confidence and Human Handover**, used
consistently in the README, the page header, and the sidebar tooltip, so the
module is discoverable under one name regardless of whether someone is
reading the code or clicking through the UI.

## 5. Why per-agent confidence helpers instead of one formula?

`health_confidence()`, `scheduler_confidence()`, and
`optimization_confidence()` each turn their agent's own domain signal into a
0–100 score using logic specific to that agent (e.g. Scheduler confidence
comes from the score gap between the winning GPU and the runner-up; Cost
confidence grows with how far below the idle threshold usage sits *and* how
long it's stayed there). A single generic formula across all three agents
would have been simpler, but it would have thrown away real domain signal
each agent already computes. Keeping the conversion agent-specific, while
keeping the classification (`evaluate()`) and audit trail
(`record_decision()`) shared, was the best trade-off between accuracy and
consistency.

## 6. Why SQLite?

The project is a self-contained hackathon demo intended to be clonable and
runnable in minutes with zero external services. SQLite removes the need for
a separate database server, keeps the Docker image and Render deploy simple,
and is more than sufficient for the simulated telemetry volume this app
generates. The trade-off — no persistent disk on Render's free tier, so the
database resets on redeploy — is documented in `DEPLOYMENT.md` and is a
deliberate, low-stakes trade-off for a demo, not a production system.

## 7. Other notable choices

- **Both ML models (success prediction, health risk) hold out a 20% test
  split** and expose their accuracy/ROC-AUC via `GET /model/metrics`, so the
  "ML-driven" claim is checkable rather than asserted.
- **Real-time updates use WebSockets, not polling** — the simulator ticks
  every 2 seconds and pushes to every connected client, with automatic
  reconnect/backoff, so the dashboard, job queue, and decision logs (and now
  the Approval Center's pending queue) stay live without hammering the API.
- **The frontend is a 1:1 port of a pre-existing dark/glass design system**,
  chosen to keep visual design consistent across every new page (including
  the Approval Center) rather than introducing a new style per feature.
