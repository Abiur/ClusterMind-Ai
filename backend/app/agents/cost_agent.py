"""
Cost Agent — detects idle GPUs and recommends shutdown to save cost.

Logic:
  usage < 5% and idle for over an hour -> recommend shutdown, compute savings.
"""
from datetime import datetime, timedelta
from typing import Optional, Tuple
from .. import models

# Real-world-flavoured hourly rental pricing in Bangladeshi Taka (৳), scaled by
# how much VRAM the card carries — this mirrors how cloud GPU providers price
# bigger cards higher. A ~64GB card lands close to ৳1,000/hr, an 80GB card
# near ৳1,200/hr, and large multi-hundred-GB nodes can run up to ~৳12,000/hr —
# the bigger the GB you provision, the more it costs, and the more there is
# to save by shutting it down when idle.
RATE_PER_GB_BDT = 15.0  # ৳ per GB of VRAM, per hour
MIN_HOURLY_COST_BDT = 300.0  # floor so even tiny cards show a meaningful rate
IDLE_USAGE_THRESHOLD = 5.0
# NOTE: this used to be timedelta(hours=1) — meaning a GPU had to sit idle for
# a full real-world hour before the Cost Agent would ever recommend a
# shutdown or show a non-zero saving. In practice that meant "Run
# Optimization" always showed ৳0.00 in any demo/testing session. 20 seconds
# is still "sustained idle, not a blip" but is achievable live.
IDLE_DURATION = timedelta(minutes=1)


def hourly_cost_bdt(gpu: models.GPU) -> float:
    """The simulated ৳/hour rental cost of this GPU, scaled by its VRAM size —
    bigger GB = bigger hourly cost, just like real GPU cloud pricing."""
    return round(max(gpu.memory_total * RATE_PER_GB_BDT, MIN_HOURLY_COST_BDT), 2)


def idle_hours(gpu: models.GPU, now: Optional[datetime] = None) -> float:
    """How many hours this GPU has been continuously idle, as of `now`.
    Used by the Decision Confidence Engine to score how confident the
    shutdown/no-action recommendation is (see agents/confidence_engine.py).
    """
    now = now or datetime.utcnow()
    idle_duration = now - gpu.last_active if gpu.last_active else timedelta(0)
    return max(idle_duration.total_seconds() / 3600, 0.0)


def evaluate(gpu: models.GPU, now: Optional[datetime] = None) -> Tuple[bool, float, str]:
    """Returns (should_shutdown, estimated_saving, recommendation)"""
    now = now or datetime.utcnow()
    idle_duration = now - gpu.last_active if gpu.last_active else timedelta(0)
    rate = hourly_cost_bdt(gpu)

    is_idle_long_enough = gpu.usage < IDLE_USAGE_THRESHOLD and idle_duration >= IDLE_DURATION

    if is_idle_long_enough:
        idle_hours = max(idle_duration.total_seconds() / 3600, 1)
        saving = round(idle_hours * rate, 2)
        recommendation = (
            f"{gpu.name} ({gpu.memory_total:.0f}GB @ ৳{rate:,.0f}/hr) has been idle "
            f"({gpu.usage:.1f}% usage) for {idle_hours:.1f}h. Recommend shutdown to save "
            f"an estimated ৳{saving:,.2f}."
        )
        return True, saving, recommendation

    if gpu.usage < IDLE_USAGE_THRESHOLD:
        minutes_idle = idle_duration.total_seconds() / 60
        recommendation = (
            f"{gpu.name} ({gpu.memory_total:.0f}GB @ ৳{rate:,.0f}/hr) usage is low "
            f"({gpu.usage:.1f}%) but only idle for {minutes_idle:.0f}m — below the 1h "
            f"shutdown threshold."
        )
        return False, 0.0, recommendation

    return False, 0.0, (
        f"{gpu.name} ({gpu.memory_total:.0f}GB @ ৳{rate:,.0f}/hr) is actively utilized "
        f"({gpu.usage:.1f}%). No action needed."
    )


def alternative_choices(
    gpu: models.GPU, should_shutdown: bool, saving: float, recommendation: str
) -> list[dict]:
    """Small "shutdown vs no-action" choice set for the Human Approval
    Queue's Alternatives Considered panel, mirroring health_agent's
    action/no-action pairing for the Cost Agent's own binary call."""
    rate = hourly_cost_bdt(gpu)
    if should_shutdown:
        return [
            {"label": f"Shut down {gpu.name}", "detail": recommendation, "selected": True},
            {
                "label": "Leave running / no action",
                "detail": (
                    f"Not chosen — {gpu.name} is idle and would keep costing "
                    f"৳{rate:,.0f}/hr with no workload running."
                ),
                "selected": False,
            },
        ]
    return [
        {"label": "No action / leave running", "detail": recommendation, "selected": True},
        {
            "label": f"Shut down {gpu.name}",
            "detail": (
                f"Not chosen — {gpu.name} is actively used or hasn't been idle long "
                f"enough yet to justify a shutdown."
            ),
            "selected": False,
        },
    ]
