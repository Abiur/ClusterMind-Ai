"""
Decision Confidence Engine
===========================
Central governance layer for ClusterMind AI's agentic decisions.

Every AI decision produced by the Health Agent, Scheduler Agent, and
Optimization (Cost) Agent is routed through this module before it is
logged. For each decision the engine:

  1. Normalizes the agent's confidence score to a 0-100 range.
  2. Classifies the decision:
       confidence >= AUTO_EXECUTE_THRESHOLD (80)  -> AUTO_EXECUTE
       confidence <  AUTO_EXECUTE_THRESHOLD (80)  -> HUMAN_APPROVAL_REQUIRED
  3. Writes a DecisionLog audit entry (existing table, now carries a
     `decision_status` column).
  4. Automatically opens an ApprovalRequest in the Human Approval Queue
     for any decision that lands below the threshold, so a human
     reviewer can approve/reject it later (see routes/approval.py).

Design notes / why this doesn't break existing agents:
  - This module does not change *what* the underlying agents compute
    (risk %, GPU ranking, shutdown recommendation, etc). It only wraps
    their output with a confidence classification + audit trail.
  - Agents keep executing their simulated action immediately, exactly
    like before (e.g. the Scheduler Agent still assigns a job to a GPU
    on submit). ClusterMind AI is a cluster-management *simulation*
    dashboard, not a live infra-control plane, so pausing the
    simulation on low confidence would break the existing demo flows
    (job submission, health polling, optimization runs) without a real
    execution backend to pause against. Instead, low-confidence
    decisions are additionally queued for human review, giving full
    governance visibility without disrupting existing behaviour.
  - Call sites only need to add one function call (`record_decision`)
    around the DecisionLog they were already writing.
"""
import json
from dataclasses import dataclass
from typing import List, Optional

from sqlalchemy.orm import Session

from .. import models

# --- Core thresholds / status labels ---------------------------------------

AUTO_EXECUTE_THRESHOLD = 80.0

AUTO_EXECUTE = "AUTO_EXECUTE"
HUMAN_APPROVAL_REQUIRED = "HUMAN_APPROVAL_REQUIRED"


def _clamp(value: float) -> float:
    """Keep every confidence score inside the valid 0-100 range."""
    return round(max(0.0, min(100.0, float(value))), 1)


@dataclass
class DecisionEvaluation:
    """The Decision Confidence Engine's verdict on a single AI decision."""

    action: str
    reason: str
    confidence: float
    decision_status: str

    def to_dict(self) -> dict:
        return {
            "action": self.action,
            "reason": self.reason,
            "confidence": self.confidence,
            "decision_status": self.decision_status,
        }


def evaluate(
    action: str,
    reason: str,
    confidence: float,
    threshold: float = AUTO_EXECUTE_THRESHOLD,
) -> DecisionEvaluation:
    """Core confidence rule.

    confidence >= threshold (default 80) -> AUTO_EXECUTE
    confidence <  threshold              -> HUMAN_APPROVAL_REQUIRED
    """
    c = _clamp(confidence)
    status = AUTO_EXECUTE if c >= threshold else HUMAN_APPROVAL_REQUIRED
    return DecisionEvaluation(action=action, reason=reason, confidence=c, decision_status=status)


def record_decision(
    db: Session,
    *,
    agent: str,
    decision_type: str,
    action: str,
    reason: str,
    confidence: float,
    threshold: float = AUTO_EXECUTE_THRESHOLD,
    choices: Optional[List[dict]] = None,
) -> DecisionEvaluation:
    """Evaluate a decision, write its DecisionLog audit entry, and — for any
    decision that falls below the threshold — automatically open an
    ApprovalRequest in the Human Approval Queue.

    `choices` is an optional list of the alternatives the calling agent
    considered before landing on `action` — e.g. the Scheduler Agent's
    rejected GPU candidates (`why_not_others`), or the Health/Cost agents'
    "the other side of the action/no-action call" reasoning. Each item is a
    small dict shaped like {"label": str, "detail": str, "selected": bool}.
    It's stored (JSON-encoded) on the ApprovalRequest only when the decision
    is actually filed to the Human Approval Queue, and is entirely optional —
    omitting it (or passing None/[]) behaves exactly as before.

    Does not call db.commit(): the caller controls the transaction so this
    can be batched together with the rest of the agent's own writes (GPU
    updates, Job rows, etc), exactly like the existing DecisionLog calls it
    replaces.
    """
    result = evaluate(action, reason, confidence, threshold)

    db.add(
        models.DecisionLog(
            decision_type=decision_type,
            decision=action,
            explanation=reason,
            confidence=result.confidence,
            decision_status=result.decision_status,
        )
    )

    if result.decision_status == HUMAN_APPROVAL_REQUIRED:
        db.add(
            models.ApprovalRequest(
                action=action,
                reason=reason,
                confidence=result.confidence,
                status="pending",
                agent=agent,
                choices=json.dumps(choices) if choices else None,
            )
        )

    return result


# --- Agent-specific confidence scoring helpers ------------------------------
# Each agent already carries domain signal about how sure it is. These
# helpers turn that signal into a normalized 0-100 confidence score that
# feeds into evaluate() / record_decision() above.


def health_confidence(risk: float) -> float:
    """Health Agent confidence score.

    Mirrors the scoring ClusterMind AI already used for health DecisionLog
    entries: confidence never drops below a 60% floor (the hybrid rule+ML
    model is always at least moderately confident in its own output), and
    rises towards 100 the closer the reading sits to the model's stable
    midpoint, tapering off at the extremes.
    """
    return _clamp(max(60.0, 100.0 - abs(50.0 - risk)))


def scheduler_confidence(raw_confidence: float) -> float:
    """Scheduler Agent confidence score.

    The Scheduler Agent's own hybrid ranking (see agents/scheduler_agent.py
    `select_best_gpu`) already derives a meaningful confidence from the gap
    between the winning GPU and the runner-up — a wide gap means an
    unambiguous choice, a narrow gap means it's a close call. This helper
    just normalizes that value for the engine.
    """
    return _clamp(raw_confidence)


def optimization_confidence(usage: float, idle_hours: float, is_recommended: bool) -> float:
    """Optimization (Cost) Agent confidence score.

    Confidence in a shutdown recommendation grows with:
      - how far below the idle-usage threshold the GPU's usage is (a GPU
        at 0% usage is a much clearer case than one hovering just under
        the threshold), and
      - how long it has stayed idle (a longer sustained idle period is
        stronger evidence than a GPU that just crossed the line).

    When the agent recommends *no action* (GPU is actively used), confidence
    is scored the same way in reverse — a GPU well above the idle threshold
    is an unambiguous "leave it running" call.
    """
    from .cost_agent import IDLE_USAGE_THRESHOLD

    if is_recommended:
        usage_gap = max(0.0, (IDLE_USAGE_THRESHOLD - usage) / IDLE_USAGE_THRESHOLD)
        duration_factor = min(1.0, idle_hours)  # saturates once idle >= 1h
        confidence = 55.0 + usage_gap * 25.0 + duration_factor * 20.0
    else:
        # Actively-used GPUs: confidence in "no shutdown needed" scales with
        # how far usage sits above the idle threshold.
        headroom = max(0.0, usage - IDLE_USAGE_THRESHOLD)
        confidence = 60.0 + min(35.0, headroom * 0.5)

    return _clamp(confidence)
