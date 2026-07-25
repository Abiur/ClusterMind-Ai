"""
Health Agent — hybrid rule-based + ML GPU failure risk prediction.

Rule engine (interpretable, deterministic):
  temp > 90 AND usage > 90        -> 95% risk
  temp > 85 AND usage > 80        -> 80% risk
  temp < 70 AND usage < 70        -> low risk (<= 10%)
  otherwise                       -> interpolated moderate risk

ML layer (data-driven, trained on synthetic historical telemetry):
  a small scikit-learn LogisticRegression predicts a failure probability
  from [temperature, usage, queue_length, power_ratio].

Final risk = 0.65 * rule_risk + 0.35 * ml_risk, so the system is genuinely
a hybrid rule + ML decision engine rather than rules alone.
"""
from typing import Tuple
from .. import models
from ..ml.health_model import health_risk_model

RULE_WEIGHT = 0.65
ML_WEIGHT = 0.35


def _rule_based(gpu: models.GPU) -> Tuple[float, str, str]:
    t, u = gpu.temperature, gpu.usage

    if t > 90 and u > 90:
        risk = 95.0
        reason = f"Critical thermal and load state: {t:.0f}°C at {u:.0f}% utilization."
        rec = "Immediately migrate workloads and schedule thermal inspection."
    elif t > 85 and u > 80:
        risk = 80.0
        reason = f"High thermal stress: {t:.0f}°C at {u:.0f}% utilization."
        rec = "Reduce job queue and monitor cooling performance closely."
    elif t < 70 and u < 70:
        risk = max(2.0, (t / 70) * 5 + (u / 70) * 5)
        reason = f"Stable operating range: {t:.0f}°C at {u:.0f}% utilization."
        rec = "No action required. GPU operating within safe parameters."
    else:
        risk = min(79.0, max(10.0, (t - 70) * 1.4 + (u - 70) * 1.0 + 15))
        reason = f"Moderate load: {t:.0f}°C at {u:.0f}% utilization."
        rec = "Continue monitoring; consider redistributing queued jobs."

    return round(risk, 1), reason, rec


def assess(gpu: models.GPU) -> Tuple[float, str, str]:
    """Returns (failure_probability, reason, recommendation) — hybrid score."""
    rule_risk, reason, rec = _rule_based(gpu)

    power_ratio = min(1.0, max(0.0, gpu.power / 350.0))
    ml_risk = health_risk_model.predict_proba(
        gpu.temperature, gpu.usage, gpu.queue_length, power_ratio
    )

    final_risk = round(RULE_WEIGHT * rule_risk + ML_WEIGHT * ml_risk, 1)
    reason = f"{reason} (hybrid rule+ML — rule {rule_risk:.0f}%, ML model {ml_risk:.0f}%)"

    return final_risk, reason, rec


def alternative_choices(risk: float, reason: str, recommendation: str) -> list[dict]:
    """Small "action vs no-action" choice set for the Human Approval Queue's
    Alternatives Considered panel. Unlike the Scheduler Agent, the Health
    Agent doesn't rank several GPUs against each other — its real
    alternative is always whether to flag/act on this one GPU at all, so
    that's the choice pair surfaced here."""
    no_action_needed = recommendation.strip().lower().startswith("no action")
    if no_action_needed:
        return [
            {"label": "No action required", "detail": reason, "selected": True},
            {
                "label": "Flag for review / intervene",
                "detail": f"Not chosen — failure risk is only {risk:.0f}%, within the safe operating range.",
                "selected": False,
            },
        ]
    return [
        {"label": recommendation, "detail": reason, "selected": True},
        {
            "label": "No action / leave GPU running as-is",
            "detail": f"Not chosen — failure risk is {risk:.0f}%, above the safe threshold for inaction.",
            "selected": False,
        },
    ]


def status_from_risk(risk: float) -> str:
    if risk >= 80:
        return "critical"
    if risk >= 40:
        return "warning"
    return "healthy"
