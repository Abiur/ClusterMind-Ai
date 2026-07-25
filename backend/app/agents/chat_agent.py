"""
Chat Assistant Agent — a fully local, rule-based natural-language front-end
over the existing multi-agent scheduler. No external LLM/API key required:
intents are detected with keyword/regex matching, and every answer is built
from the SAME live data and the SAME agent functions (scheduler_agent,
fairshare_agent, cost_agent, health_agent) that power the rest of the app.

This keeps the assistant honest — it can't hallucinate a GPU or a number
that doesn't exist, because every fact it states comes straight out of the
database or a real agent computation at the moment you ask.

Supported intents (see classify()):
  greeting, help, submit_job, cancel_job, explain_last, idle_gpus,
  queue_status, failure_risk, team_usage, cost_savings, cluster_status
"""
import re
from datetime import datetime
from typing import Optional

from fastapi import HTTPException
from sqlalchemy.orm import Session

from .. import models, schemas
from . import cost_agent, fairshare_agent

# Imported lazily inside functions to avoid a circular import (routes.jobs
# imports agents, so agents can't import routes.jobs at module load time).


GREETING_RE = re.compile(
    r"\b(hi|hello|hey|salam|assalamu|asalamu|oi|ki khobor|kemon acho|kemon achen)\b|"
    r"(হ্যালো|হাই|সালাম|আসসালামু|কেমন আছ)",
    re.I,
)
HELP_RE = re.compile(
    r"\b(help|what can you do|capabilit(y|ies)|ki korte paro|ki parbe|kmn)\b|(সাহায্য|কি করতে পার)",
    re.I,
)
SUBMIT_RE = re.compile(
    r"\b(submit|create|start|run|launch)\b.*\bjob\b|^job[:\s]|"
    r"\bjob\b.*\b(submit|create|dao|deo|koro|banao)\b|"
    r"(জব|চাকরি).*(সাবমিট|জমা|শুরু|চালু)|(সাবমিট|জমা).*(জব|চাকরি)",
    re.I,
)
CANCEL_RE = re.compile(
    r"\b(cancel|kill|stop|delete|remove)\b.*\bjob\b|\bjob\b.*\b(cancel|kill|bad|batil|off)\b|"
    r"(জব|চাকরি).*(বাতিল|ক্যানসেল|বন্ধ)|(বাতিল|ক্যানসেল|বন্ধ).*(জব|চাকরি)",
    re.I,
)
EXPLAIN_RE = re.compile(r"\b(explain|why|reason|keno)\b|(ব্যাখ্যা|কেন|কারণ)", re.I)
IDLE_RE = re.compile(
    r"\b(idle|free|available|empty|khali)\b.*\bgpus?\b|\bgpus?\b.*\b(idle|free|available|khali)\b|"
    r"(খালি|ফ্রি|অলস).*(জিপিইউ|জিপিউ)|(জিপিইউ|জিপিউ).*(খালি|ফ্রি|অলস)",
    re.I,
)
QUEUE_RE = re.compile(r"\bqueue\b|লাইন|সারি|কিউ", re.I)
RISK_RE = re.compile(
    r"\b(risk|fail(ing|ure)?|alert|warning|danger|health)\b|(ঝুঁকি|বিপদ|সতর্ক|ফেইল)",
    re.I,
)
TEAM_RE = re.compile(r"\b(team|quota|fair.?share)\b|(টিম|দল|কোটা)", re.I)
COST_RE = re.compile(
    r"\b(cost|save|saving|bill|taka|money|expense|khoroch|shashroy)\b|৳|(খরচ|সাশ্রয়|বিল|টাকা)",
    re.I,
)
STATUS_RE = re.compile(
    r"\b(status|overview|summary|how many gpus?|cluster)\b|(অবস্থা|সারাংশ|ক্লাস্টার)",
    re.I,
)

MEMORY_RE = re.compile(r"(\d+(?:\.\d+)?)\s*gb\b", re.I)
GPU_COUNT_RE = re.compile(r"(\d+)\s*(?:x\s*)?gpus?\b", re.I)
JOB_ID_RE = re.compile(r"#?\b(\d{1,6})\b")
QUOTED_NAME_RE = re.compile(r"[\"'\u2018\u2019\u201c\u201d]([^\"'\u2018\u2019\u201c\u201d]{2,60})[\"'\u2018\u2019\u201c\u201d]")

PRIORITY_WORDS = ["critical", "high", "normal", "low"]

# ---------------------------------------------------------------------------
# Resource / RAM estimation intent — "koto RAM lagbe for <task>?" style
# questions. Detected independent of language (English, Bengali, or mixed)
# and independent of whether a memory figure was already given, since the
# whole point is that the user does NOT know the number yet.
# ---------------------------------------------------------------------------
RAM_QUESTION_RE = re.compile(
    r"\b(ram|vram|memory)\b.{0,25}\b(lagbe|lagbo|need|needed|require|required|koto|how\s*much)\b|"
    r"\b(koto|how\s*much)\b.{0,25}\b(ram|vram|memory)\b|"
    r"\b(ram|vram|memory)\s+(requirement|estimate|calculator|calc)\b|"
    r"(কত)\s*(টুকু|খানি)?\s*(র্?্যাম|মেমরি|ভির?্যাম)|(র্?্যাম|মেমরি)\s*(কত|লাগবে)",
    re.I,
)

# Recognized workload keywords → (label, total_ram_gb, gpu_count, note)
TASK_RAM_KB: list = [
    (re.compile(r"resnet\s*-?\s*50", re.I), "ResNet-50 image classification training", 12.0, 1,
     "A single 16-24GB GPU (RTX 6000 Ada / L40S / A100) is plenty at batch size 64-128."),
    (re.compile(r"resnet\s*-?\s*(101|152)", re.I), "ResNet-101/152 training", 18.0, 1,
     "Deeper ResNets need more activation memory — budget ~18-20GB."),
    (re.compile(r"\byolo\s*v?\d*\b", re.I), "YOLO object detection training", 14.0, 1,
     "YOLO training is VRAM-hungry at higher image resolutions — 16GB+ recommended."),
    (re.compile(r"bert[-\s]?base", re.I), "BERT-base fine-tuning", 10.0, 1,
     "Fits on almost any GPU in the fleet at typical sequence lengths."),
    (re.compile(r"bert[-\s]?large|\bbert\b", re.I), "BERT-large fine-tuning", 20.0, 1,
     "Large transformer encoders need headroom for attention activations."),
    (re.compile(r"stable\s*diffusion|\bsdxl\b", re.I), "Stable Diffusion training/fine-tuning", 18.0, 1,
     "Diffusion U-Nets are memory-heavy per sample — 16-24GB is typical."),
    (re.compile(r"whisper", re.I), "Whisper speech-to-text fine-tuning", 14.0, 1,
     "Audio encoders + long sequences push memory higher than text-only models."),
    (re.compile(r"gpt-?2\b", re.I), "GPT-2 fine-tuning", 16.0, 1,
     "Small by today's LLM standards, but still wants a dedicated 16GB+ card."),
    (re.compile(r"\bmnist\b|\bcifar\b", re.I), "MNIST/CIFAR toy CNN training", 4.0, 1,
     "Tiny workload — even the smallest GPU in the fleet handles this easily."),
    (re.compile(r"transformer|nlp\s*model", re.I), "General transformer model training", 16.0, 1,
     "Generic transformer estimate — refine once you know parameter count."),
    (re.compile(r"video\s*(processing|encoding|transcod)", re.I), "Video processing/transcoding job", 8.0, 1,
     "Mostly compute-bound; memory needs stay moderate unless resolution is very high."),
    (re.compile(r"data\s*(preprocessing|pipeline|etl)", re.I), "Data preprocessing/ETL job", 6.0, 1,
     "CPU/IO-heavy rather than VRAM-heavy — a small GPU or MIG slice is enough."),
]

# "7b", "13b", "70b" — billion-parameter LLM sizing (only fires alongside a
# model/LLM-ish keyword so a stray "7B" elsewhere in a sentence isn't misread).
LLM_PARAM_RE = re.compile(r"\b(\d+(?:\.\d+)?)\s*[bB]\b(?!yte)")
LLM_CONTEXT_RE = re.compile(r"\b(llm|model|llama|mistral|gpt|gemma|qwen|param|parameter)\b", re.I)


def _estimate_llm_ram(params_b: float, mode: str) -> float:
    """Rule-of-thumb total RAM (GB) for an LLM of the given size and mode."""
    if mode == "inference":
        return params_b * 2.2  # fp16 weights + small kv-cache overhead
    if mode == "lora":
        return params_b * 3.0  # frozen fp16 weights + small adapter + activations
    return params_b * 16.0  # full fine-tune: weights + grads + fp32 Adam moments


def classify(text: str) -> str:
    if RAM_QUESTION_RE.search(text):
        return "resource_estimate"
    if SUBMIT_RE.search(text):
        return "submit_job"
    if CANCEL_RE.search(text):
        return "cancel_job"
    if GREETING_RE.match(text.strip()) or (GREETING_RE.search(text) and len(text.split()) <= 6):
        return "greeting"
    if HELP_RE.search(text):
        return "help"
    if IDLE_RE.search(text):
        return "idle_gpus"
    if QUEUE_RE.search(text):
        return "queue_status"
    if RISK_RE.search(text):
        return "failure_risk"
    if TEAM_RE.search(text):
        return "team_usage"
    if COST_RE.search(text):
        return "cost_savings"
    if EXPLAIN_RE.search(text):
        return "explain_last"
    if STATUS_RE.search(text):
        return "cluster_status"
    return "fallback"


def _parse_job_request(text: str) -> dict:
    memory_match = MEMORY_RE.search(text)
    gpu_match = GPU_COUNT_RE.search(text)
    quoted = QUOTED_NAME_RE.search(text)

    priority = "auto"
    for w in PRIORITY_WORDS:
        if re.search(rf"\b{w}\b", text, re.I):
            priority = w
            break

    if quoted:
        job_name = quoted.group(1).strip()
    else:
        # Fall back to whatever comes after "job" / "called" / "named",
        # trimmed of the numeric/priority bits we already extracted.
        m = re.search(r"\bjob\b(?:\s+(?:called|named))?\s+([a-zA-Z0-9_\-]{2,40})", text, re.I)
        job_name = m.group(1) if m else f"chat-job-{datetime.utcnow().strftime('%H%M%S')}"

    job_type = "balanced"
    if re.search(r"\b(train|training|heavy)\b", text, re.I):
        job_type = "memory-heavy"
    elif re.search(r"\b(infer|inference|latency|realtime|real-time)\b", text, re.I):
        job_type = "latency-critical"

    return {
        "job_name": job_name,
        "required_memory": float(memory_match.group(1)) if memory_match else 8.0,
        "gpu_count": int(gpu_match.group(1)) if gpu_match else 1,
        "priority": priority,
        "job_type": job_type,
    }


def _handle_submit_job(db: Session, text: str) -> schemas.ChatResponse:
    from ..routes import jobs as jobs_route  # lazy import, avoids circular import

    parsed = _parse_job_request(text)
    steps = [
        schemas.ChatStep(
            label="Parsing request",
            detail=f"Understood: job '{parsed['job_name']}', {parsed['required_memory']:.0f}GB, "
            f"{parsed['gpu_count']} GPU(s), priority={parsed['priority']}.",
        )
    ]
    payload = schemas.JobCreate(
        job_name=parsed["job_name"],
        required_memory=parsed["required_memory"],
        priority=parsed["priority"],
        gpu_count=parsed["gpu_count"],
        job_type=parsed["job_type"],
    )
    try:
        result = jobs_route.submit_job(payload, db)
    except HTTPException as e:
        steps.append(schemas.ChatStep(label="Scheduler Agent", detail=str(e.detail)))
        return schemas.ChatResponse(
            reply=f"Couldn't schedule '{parsed['job_name']}': {e.detail}",
            intent="submit_job",
            steps=steps,
            suggestions=["What GPUs are idle?", "Show queue status"],
        )

    steps.append(
        schemas.ChatStep(label="Scheduler Agent", detail=f"Routed to {result.gpu_name} ({result.confidence:.0f}% confidence).")
    )
    if result.fairshare_note:
        steps.append(schemas.ChatStep(label="Fair-Share Agent", detail=result.fairshare_note))
    steps.append(schemas.ChatStep(label="Explain Agent", detail=result.explanation))

    job = db.query(models.Job).filter(models.Job.id == result.job_id).first()
    return schemas.ChatResponse(
        reply=(
            f"Done — job #{result.job_id} ('{parsed['job_name']}') is on {result.gpu_name}, "
            f"ETA ~{result.estimated_time:.1f} min, predicted success {result.confidence:.0f}%."
        ),
        intent="submit_job",
        steps=steps,
        action="job_submitted",
        job=schemas.JobOut.model_validate(job) if job else None,
        suggestions=["Explain that decision", "Show queue status"],
    )


def _handle_cancel_job(db: Session, text: str) -> schemas.ChatResponse:
    from ..routes import jobs as jobs_route

    id_match = JOB_ID_RE.search(text)
    job = None
    if id_match:
        job = db.query(models.Job).filter(models.Job.id == int(id_match.group(1))).first()
    if job is None:
        # try to match by name fragment (ignore generic words like "job"/"cancel")
        name_guess = CANCEL_RE.sub("", text).strip()
        name_guess = re.sub(r"\bjob\b", "", name_guess, flags=re.I).strip(" '\"")
        if name_guess:
            job = (
                db.query(models.Job)
                .filter(models.Job.job_name.ilike(f"%{name_guess}%"))
                .filter(models.Job.status.in_(["queued", "running"]))
                .order_by(models.Job.id.desc())
                .first()
            )
    if job is None:
        return schemas.ChatResponse(
            reply="I couldn't find that job. Try giving me its ID, e.g. 'cancel job 42'.",
            intent="cancel_job",
            steps=[schemas.ChatStep(label="Lookup", detail="No matching queued/running job found.")],
            suggestions=["Show queue status"],
        )

    steps = [schemas.ChatStep(label="Lookup", detail=f"Found job #{job.id} ('{job.job_name}'), status={job.status}.")]
    try:
        jobs_route.cancel_job(job.id, db)
    except HTTPException as e:
        return schemas.ChatResponse(
            reply=f"Couldn't cancel job #{job.id}: {e.detail}",
            intent="cancel_job",
            steps=steps,
        )
    steps.append(schemas.ChatStep(label="Scheduler Agent", detail="Resources released back to the GPU."))
    return schemas.ChatResponse(
        reply=f"Cancelled job #{job.id} ('{job.job_name}') and freed its GPU resources.",
        intent="cancel_job",
        steps=steps,
        action="job_cancelled",
    )


def _handle_idle_gpus(db: Session) -> schemas.ChatResponse:
    gpus = db.query(models.GPU).order_by(models.GPU.usage.asc()).all()
    idle = [g for g in gpus if g.is_idle or g.usage < 20.0]
    steps = [
        schemas.ChatStep(label="Querying fleet", detail=f"Scanned {len(gpus)} GPUs across the cluster."),
        schemas.ChatStep(label="Filtering", detail=f"{len(idle)} are idle or under 20% usage."),
    ]
    if not idle:
        reply = "No idle GPUs right now — the whole fleet is busy."
    else:
        names = ", ".join(f"{g.name} ({g.usage:.0f}%)" for g in idle[:5])
        more = f" (+{len(idle) - 5} more)" if len(idle) > 5 else ""
        reply = f"{len(idle)} GPU(s) are idle/lightly loaded: {names}{more}."
    return schemas.ChatResponse(
        reply=reply, intent="idle_gpus", steps=steps, suggestions=["Submit a job", "Show queue status"]
    )


def _handle_queue_status(db: Session) -> schemas.ChatResponse:
    queued = (
        db.query(models.Job)
        .filter(models.Job.status == "queued")
        .order_by(models.Job.queue_rank.asc().nulls_last(), models.Job.submitted_at.asc())
        .all()
    )
    running = db.query(models.Job).filter(models.Job.status == "running").count()
    steps = [
        schemas.ChatStep(label="Querying jobs", detail=f"{len(queued)} queued, {running} running right now."),
    ]
    if queued:
        top = queued[0]
        steps.append(schemas.ChatStep(label="Head of queue", detail=f"#{top.id} '{top.job_name}' ({top.priority})."))
        reply = f"{len(queued)} job(s) queued, {running} running. Next up: #{top.id} '{top.job_name}' ({top.priority} priority)."
    else:
        reply = f"Queue is empty. {running} job(s) currently running."
    return schemas.ChatResponse(reply=reply, intent="queue_status", steps=steps, suggestions=["What GPUs are idle?"])


def _handle_explain_last(db: Session) -> schemas.ChatResponse:
    last = db.query(models.DecisionLog).order_by(models.DecisionLog.id.desc()).first()
    steps = [schemas.ChatStep(label="Decision log", detail="Reading the most recent agent decision.")]
    if not last:
        return schemas.ChatResponse(
            reply="No decisions logged yet — submit a job first and I can explain it.",
            intent="explain_last",
            steps=steps,
        )
    steps.append(schemas.ChatStep(label=last.decision_type.title() + " Agent", detail=last.decision))
    reply = f"{last.decision} — {last.explanation} (confidence {last.confidence:.0f}%)."
    return schemas.ChatResponse(reply=reply, intent="explain_last", steps=steps, suggestions=["Show queue status"])


def _handle_failure_risk(db: Session) -> schemas.ChatResponse:
    gpus = db.query(models.GPU).order_by(models.GPU.failure_risk.desc()).limit(3).all()
    steps = [schemas.ChatStep(label="Health Agent", detail=f"Ranked {len(gpus)} GPUs by failure risk.")]
    risky = [g for g in gpus if g.failure_risk >= 40.0 or g.status != "healthy"]
    if not risky:
        reply = "All GPUs look healthy — no elevated failure risk detected right now."
    else:
        parts = [f"{g.name} ({g.failure_risk:.0f}% risk, {g.status})" for g in risky]
        reply = "Elevated risk on: " + "; ".join(parts) + "."
    return schemas.ChatResponse(reply=reply, intent="failure_risk", steps=steps, suggestions=["Show queue status"])


def _handle_team_usage(db: Session, text: str) -> schemas.ChatResponse:
    teams = db.query(models.Team).order_by(models.Team.id).all()
    steps = [schemas.ChatStep(label="Fair-Share Agent", detail=f"Checking quota usage for {len(teams)} team(s).")]
    if not teams:
        return schemas.ChatResponse(reply="No teams have been set up yet.", intent="team_usage", steps=steps)

    named = None
    for t in teams:
        if t.name.lower() in text.lower():
            named = t
            break

    def usage_line(team: models.Team) -> str:
        team_jobs = db.query(models.Job).filter(models.Job.team_id == team.id).all()
        active_equiv = fairshare_agent._team_active_gpu_equiv(team_jobs)
        pct = round(min(999.0, (active_equiv / team.gpu_quota * 100) if team.gpu_quota else 0), 0)
        return f"{team.name}: using {active_equiv:.1f}/{team.gpu_quota:.1f} GPU-equiv ({pct:.0f}% of quota)"

    if named:
        reply = usage_line(named) + "."
    else:
        reply = " | ".join(usage_line(t) for t in teams[:5])
    return schemas.ChatResponse(reply=reply, intent="team_usage", steps=steps)


def _handle_cost_savings(db: Session) -> schemas.ChatResponse:
    gpus = db.query(models.GPU).all()
    steps = [schemas.ChatStep(label="Cost Agent", detail=f"Evaluating shutdown savings across {len(gpus)} GPUs.")]
    total = 0.0
    shutdown_candidates = []
    for g in gpus:
        should_shutdown, saving, _ = cost_agent.evaluate(g)
        if should_shutdown:
            total += saving
            shutdown_candidates.append(g.name)
    if not shutdown_candidates:
        reply = "No GPU has been idle long enough yet to recommend a shutdown — no savings to claim right now."
    else:
        reply = (
            f"Recommend shutting down {len(shutdown_candidates)} idle GPU(s) "
            f"({', '.join(shutdown_candidates[:4])}) for an estimated ৳{total:,.0f} in savings."
        )
    return schemas.ChatResponse(reply=reply, intent="cost_savings", steps=steps)


def _handle_resource_estimate(db: Session, text: str) -> schemas.ChatResponse:
    """Answers 'koto RAM lagbe for <task>?' style questions by matching the
    task/model name against a small workload knowledge base (or sizing an
    LLM by parameter count), then cross-checking the live GPU fleet so the
    answer is grounded in real, current cluster capacity — not a guess."""
    steps = [schemas.ChatStep(label="Parsing request", detail="Looking for a task or model name in your question.")]
    quoted = QUOTED_NAME_RE.search(text)
    task_query = quoted.group(1) if quoted else text

    task_label: Optional[str] = None
    ram_gb: Optional[float] = None
    gpu_count = 1
    note = ""

    for pattern, label, ram, gcount, extra_note in TASK_RAM_KB:
        if pattern.search(task_query):
            task_label, ram_gb, gpu_count, note = label, ram, gcount, extra_note
            steps.append(schemas.ChatStep(label="Matched known workload", detail=f"Recognized this as {label}."))
            break

    if ram_gb is None:
        llm_match = LLM_PARAM_RE.search(task_query)
        if llm_match and LLM_CONTEXT_RE.search(text):
            params_b = float(llm_match.group(1))
            mode = "training"
            if re.search(r"\b(infer|inference|deploy|serve|serving)\b", text, re.I):
                mode = "inference"
            elif re.search(r"\b(lora|peft|qlora|adapter)\b", text, re.I):
                mode = "lora"
            total_ram = _estimate_llm_ram(params_b, mode)
            gpu_count = max(1, -(-int(total_ram) // 80))  # ceil-div assuming 80GB cards
            ram_gb = total_ram
            task_label = f"{params_b:g}B-parameter model ({mode})"
            steps.append(
                schemas.ChatStep(label="Sizing model", detail=f"{params_b:g}B parameters, mode={mode}.")
            )
            mode_note = {
                "inference": "Rule-of-thumb sizing for inference: fp16 weights + a small KV-cache margin.",
                "lora": "Rule-of-thumb sizing for LoRA/PEFT: frozen fp16 weights + small adapter + activations.",
                "training": "Rule-of-thumb sizing for full fine-tuning: fp16 weights + gradients + fp32 Adam optimizer state.",
            }
            note = mode_note[mode]

    if ram_gb is None:
        if re.search(r"\b(train|training|heavy|fine.?tun)\b", text, re.I):
            ram_gb, task_label = 24.0, "a generic memory-heavy training job"
        elif re.search(r"\b(infer|inference|latency|realtime|real-time|serve|serving)\b", text, re.I):
            ram_gb, task_label = 6.0, "a generic inference/latency-critical job"
        else:
            ram_gb, task_label = 8.0, "a generic balanced job"
        steps.append(
            schemas.ChatStep(
                label="No exact workload match",
                detail=f"Didn't recognize a specific model/task name — using a safe default for {task_label}.",
            )
        )

    per_gpu_gb = ram_gb / max(1, gpu_count)
    gpus = db.query(models.GPU).order_by(models.GPU.usage.asc()).all()
    fitting = [g for g in gpus if g.status != "critical" and (g.memory_total - g.memory_used) >= per_gpu_gb]
    steps.append(
        schemas.ChatStep(
            label="Checking live fleet",
            detail=f"{len(fitting)}/{len(gpus)} GPU(s) currently have {per_gpu_gb:.0f}GB+ free.",
        )
    )

    if fitting:
        best = fitting[0]
        free = best.memory_total - best.memory_used
        rec = f"Right now, {best.name} is the best fit ({free:.0f}GB free, {best.usage:.0f}% used)."
    else:
        rec = "No GPU currently has that much free memory — a job like this would queue until one frees up."

    split_note = f" split across {gpu_count} GPUs (~{per_gpu_gb:.0f}GB each)" if gpu_count > 1 else ""
    reply = f"For {task_label}, plan for about {ram_gb:.0f}GB total{split_note}. {note} {rec}".strip()

    return schemas.ChatResponse(
        reply=reply,
        intent="resource_estimate",
        steps=steps,
        suggestions=["Submit a job", "What GPUs are idle?", "Show queue status"],
    )


def _handle_cluster_status(db: Session) -> schemas.ChatResponse:
    gpus = db.query(models.GPU).all()
    healthy = sum(1 for g in gpus if g.status == "healthy")
    warning = sum(1 for g in gpus if g.status == "warning")
    critical = sum(1 for g in gpus if g.status == "critical")
    running = db.query(models.Job).filter(models.Job.status == "running").count()
    queued = db.query(models.Job).filter(models.Job.status == "queued").count()
    steps = [schemas.ChatStep(label="Dashboard Agent", detail=f"Pulled live stats for {len(gpus)} GPUs.")]
    reply = (
        f"{len(gpus)} GPUs total — {healthy} healthy, {warning} warning, {critical} critical. "
        f"{running} job(s) running, {queued} queued."
    )
    return schemas.ChatResponse(reply=reply, intent="cluster_status", steps=steps)


HELP_TEXT = (
    "I can: submit a job (\"submit job train-run, 16GB, 2 gpus, high priority\"), "
    "cancel a job (\"cancel job 12\"), tell you what's idle, show queue status, "
    "explain the last scheduling decision, flag GPUs with failure risk, "
    "report team quota usage, estimate cost savings, and estimate how much RAM/VRAM "
    "a task needs (\"koto RAM lagbe for ResNet-50 training?\" or \"how much RAM for a 7B LLM?\")."
)


def handle_message(db: Session, message: str) -> schemas.ChatResponse:
    text = (message or "").strip()
    if not text:
        return schemas.ChatResponse(reply="Say something and I'll help!", intent="fallback")

    intent = classify(text)

    if intent == "greeting":
        return schemas.ChatResponse(
            reply="Hey! I'm the ClusterMind AI Assistant. " + HELP_TEXT,
            intent="greeting",
            suggestions=["What GPUs are idle?", "Show queue status", "Submit a job"],
        )
    if intent == "help":
        return schemas.ChatResponse(reply=HELP_TEXT, intent="help")
    if intent == "resource_estimate":
        return _handle_resource_estimate(db, text)
    if intent == "submit_job":
        return _handle_submit_job(db, text)
    if intent == "cancel_job":
        return _handle_cancel_job(db, text)
    if intent == "idle_gpus":
        return _handle_idle_gpus(db)
    if intent == "queue_status":
        return _handle_queue_status(db)
    if intent == "explain_last":
        return _handle_explain_last(db)
    if intent == "failure_risk":
        return _handle_failure_risk(db)
    if intent == "team_usage":
        return _handle_team_usage(db, text)
    if intent == "cost_savings":
        return _handle_cost_savings(db)
    if intent == "cluster_status":
        return _handle_cluster_status(db)

    return schemas.ChatResponse(
        reply="I didn't quite catch that. " + HELP_TEXT,
        intent="fallback",
        suggestions=["What GPUs are idle?", "Show queue status", "Submit a job"],
    )
