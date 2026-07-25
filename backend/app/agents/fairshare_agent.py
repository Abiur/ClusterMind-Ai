"""
Fair-Share Agent — quota-aware GPU allocation across teams/projects.

INSPIRATION & DIFFERENTIATION (see README "Related Work" section for full
citations): NVIDIA Run:ai (and its open-sourced engine, KAI Scheduler)
pioneered the idea of GPU "projects" with a deserved quota, over-quota
borrowing from idle teams, and priority-weighted preemption at data-center
scale on Kubernetes. That's an enterprise orchestration layer operating on
real clusters with hundreds of GPUs.

This agent reimplements the *core allocation idea* — quota, borrowing,
priority — at a small/simulated scale, but adds two things Run:ai's static
quota/borrow model doesn't have:

1. EXPLAINABILITY — every quota decision is narrated in plain English by
   this agent + the Explain Agent, so "why was my job queued instead of run
   immediately" has a human-readable answer rather than just a quota-usage
   graph.

2. KARMA LEDGER (novel) — Run:ai's borrowing model is memoryless: a team can
   borrow idle capacity every single time it's over quota, with no cost, as
   long as the cluster happens to be idle at that instant. That means a
   "greedy" team can chronically live over-quota and always win the race to
   grab any idle GPU the moment it appears, silently squeezing out smaller
   teams who rarely need to borrow. This agent instead keeps a live
   "fairness karma" balance per team: every borrow spends karma, karma
   regenerates slowly over time (like a token bucket), and a team whose
   karma has run dry gets queued even if the cluster *is* idle right now —
   it has to wait its turn instead of instantly grabbing the next free GPU.
   This turns "who gets the spare GPU" from a pure timing race into a
   running fairness ledger, and the Explain Agent narrates the karma
   balance so operators can see exactly why a borrow was allowed or refused.
"""
from dataclasses import dataclass
from typing import Dict, List, Optional

from .. import models

# --- Karma / fairness ledger (in-memory, admin-visible, resets on process
# restart — same pattern as the Scheduler Agent's adjustable weights). Every
# team starts with a full karma balance; borrowing spends karma proportional
# to how much was borrowed, and karma regenerates a little on every
# simulator tick so a team that stops over-borrowing earns its goodwill
# back over time instead of being penalized forever. ---
MAX_KARMA = 10.0
KARMA_COST_PER_BORROW = 2.5   # spent each time a team borrows over quota
KARMA_REGEN_PER_TICK = 0.03   # regenerated every simulator tick (2s cadence)
KARMA_MIN_TO_BORROW = 1.0     # must have at least this much karma to borrow again

_karma: Dict[str, float] = {}


def _get_karma(team_name: str) -> float:
    return _karma.setdefault(team_name, MAX_KARMA)


def get_karma_ledger() -> Dict[str, float]:
    """Read-only snapshot of every team's current karma balance, for the
    Teams page to render as a fairness badge."""
    return {name: round(v, 2) for name, v in _karma.items()}


def regenerate_karma(tick_count: int = 1) -> None:
    """Called once per simulator tick so karma slowly refills — the 'pay it
    forward' half of the ledger. A team that hasn't borrowed in a while is
    trusted with fresh borrowing capacity again."""
    for name in list(_karma.keys()):
        _karma[name] = min(MAX_KARMA, _karma[name] + KARMA_REGEN_PER_TICK * tick_count)


def _spend_karma(team_name: str, requested_gpu_equiv: float) -> float:
    cost = KARMA_COST_PER_BORROW * max(0.5, requested_gpu_equiv)
    remaining = max(0.0, _get_karma(team_name) - cost)
    _karma[team_name] = remaining
    return remaining


@dataclass
class FairShareDecision:
    allowed: bool
    borrowed_over_quota: bool
    team_active_gpu_equiv: float
    team_quota: float
    cluster_free_gpu_equiv: float
    reason: str
    karma_balance: float = MAX_KARMA
    karma_blocked: bool = False


def _team_active_gpu_equiv(db_jobs: List[models.Job]) -> float:
    """How many GPU-equivalents a team currently has tied up in
    queued/running jobs. Multi-GPU jobs count each GPU; MIG-slice jobs count
    as a fraction of one."""
    total = 0.0
    for j in db_jobs:
        if j.status not in ("queued", "running"):
            continue
        if j.mig_slices:
            total += j.mig_slices / 7.0  # fraction of a physical GPU
        else:
            gpu_ids = [x for x in (j.assigned_gpus or "").split(",") if x]
            total += max(1, len(gpu_ids))
    return round(total, 2)


def evaluate(
    team: Optional[models.Team],
    team_jobs: List[models.Job],
    cluster_free_gpu_equiv: float,
    requested_gpu_equiv: float = 1.0,
) -> FairShareDecision:
    """Decide whether a job should proceed immediately, borrow idle capacity
    over the team's quota, or wait.

    Rules (deliberately simple + explainable, mirroring Run:ai's "deserved
    vs. over-quota" model):
      1. No team attached -> always allowed (backward compatible / solo use).
      2. Within quota -> always allowed.
      3. Over quota but the cluster has enough free/idle capacity to spare ->
         allowed as an explicit "borrow", same as Run:ai's over-quota
         borrowing from idle projects.
      4. Over quota and the cluster is tight -> not allowed *right now*; the
         job should queue rather than starve another team's deserved share.
    """
    if team is None:
        return FairShareDecision(
            allowed=True, borrowed_over_quota=False, team_active_gpu_equiv=0.0,
            team_quota=0.0, cluster_free_gpu_equiv=cluster_free_gpu_equiv,
            reason="No team attached to this job — fair-share quota not enforced.",
        )

    active = _team_active_gpu_equiv(team_jobs)
    within_quota = (active + requested_gpu_equiv) <= team.gpu_quota

    if within_quota:
        return FairShareDecision(
            allowed=True, borrowed_over_quota=False, team_active_gpu_equiv=active,
            team_quota=team.gpu_quota, cluster_free_gpu_equiv=cluster_free_gpu_equiv,
            reason=(
                f"'{team.name}' is using {active:.2f} of its {team.gpu_quota:.2f} "
                f"deserved GPU-equivalents — within quota, scheduled normally."
            ),
        )

    # Over quota: can we borrow idle cluster capacity?
    can_borrow = cluster_free_gpu_equiv >= requested_gpu_equiv * 1.0
    karma = _get_karma(team.name)

    if can_borrow and karma < KARMA_MIN_TO_BORROW:
        # NOVEL vs Run:ai: the cluster IS idle right now, but this team has
        # already spent down its fairness karma from repeated recent
        # borrowing — so instead of instantly winning the race for the free
        # GPU (as a memoryless quota/borrow model would allow), it waits its
        # turn while karma regenerates. This is what stops a chronically
        # over-quota team from permanently squeezing out quieter teams.
        return FairShareDecision(
            allowed=False, borrowed_over_quota=False, team_active_gpu_equiv=active,
            team_quota=team.gpu_quota, cluster_free_gpu_equiv=cluster_free_gpu_equiv,
            karma_balance=karma, karma_blocked=True,
            reason=(
                f"'{team.name}' is over its {team.gpu_quota:.2f} GPU-equivalent quota "
                f"({active:.2f} in use). The cluster does have {cluster_free_gpu_equiv:.1f} "
                f"idle GPU-equivalents right now, but '{team.name}' has already spent down its "
                f"fairness karma ({karma:.1f}/{MAX_KARMA:.0f}) from recent over-quota borrowing — "
                f"queuing this job so a quieter team gets first claim on the idle capacity while "
                f"'{team.name}''s karma regenerates."
            ),
        )

    if can_borrow:
        new_balance = _spend_karma(team.name, requested_gpu_equiv)
        return FairShareDecision(
            allowed=True, borrowed_over_quota=True, team_active_gpu_equiv=active,
            team_quota=team.gpu_quota, cluster_free_gpu_equiv=cluster_free_gpu_equiv,
            karma_balance=new_balance, karma_blocked=False,
            reason=(
                f"'{team.name}' is already using {active:.2f} of its {team.gpu_quota:.2f} "
                f"deserved GPU-equivalents (over quota), but {cluster_free_gpu_equiv:.1f} "
                f"GPU-equivalents are currently idle cluster-wide, so this job borrows "
                f"spare capacity rather than waiting — it will be reclaimed first if another "
                f"team needs its deserved share back. Fairness karma spent: '{team.name}' now at "
                f"{new_balance:.1f}/{MAX_KARMA:.0f} (regenerates over time)."
            ),
        )

    return FairShareDecision(
        allowed=False, borrowed_over_quota=False, team_active_gpu_equiv=active,
        team_quota=team.gpu_quota, cluster_free_gpu_equiv=cluster_free_gpu_equiv,
        karma_balance=karma, karma_blocked=False,
        reason=(
            f"'{team.name}' is already over its {team.gpu_quota:.2f} GPU-equivalent quota "
            f"({active:.2f} in use) and the cluster has no idle capacity to spare right now "
            f"— queuing this job instead of starving another team's deserved share."
        ),
    )
