"""
Unit tests for the agent decision logic — these test the pure functions
directly (no HTTP, no simulator ticking) so they're fast and pin down the
actual scoring/ranking rules the README claims the system follows.
"""
from datetime import datetime, timedelta

from app import models
from app.agents import scheduler_agent, health_agent, cost_agent, fairshare_agent


def _make_gpu(**overrides):
    defaults = dict(
        id=1, name="Test-GPU-0", cluster="Dhaka-DC",
        temperature=50.0, usage=20.0, memory_total=80.0, memory_used=10.0,
        power=100.0, status="healthy", health="healthy", failure_risk=5.0,
        queue_length=0, is_idle=False, last_active=datetime.utcnow(),
        mig_enabled=False, mig_total_slices=7, mig_used_slices=0,
    )
    defaults.update(overrides)
    return models.GPU(**defaults)


# ---------------------------------------------------------------------------
# Scheduler Agent
# ---------------------------------------------------------------------------

def test_score_gpu_prefers_cooler_less_loaded_gpu():
    cool = _make_gpu(id=1, temperature=50.0, usage=10.0, queue_length=0, failure_risk=2.0)
    hot = _make_gpu(id=2, temperature=95.0, usage=95.0, queue_length=5, failure_risk=40.0)
    assert scheduler_agent.score_gpu(cool) < scheduler_agent.score_gpu(hot)


def test_score_gpu_weights_queue_length_heavily():
    """queue_length has a x5 weight by default — two extra queued jobs should
    swing the score more than a small temperature difference."""
    base = _make_gpu(temperature=50.0, queue_length=0)
    queued = _make_gpu(temperature=50.0, queue_length=2)
    assert scheduler_agent.score_gpu(queued) - scheduler_agent.score_gpu(base) == 10.0


def test_infer_job_type_memory_heavy_by_size():
    assert scheduler_agent.infer_job_type(required_memory=40, priority="normal") == "memory-heavy"


def test_infer_job_type_latency_critical_by_priority():
    assert scheduler_agent.infer_job_type(required_memory=4, priority="high") == "latency-critical"


def test_infer_job_type_balanced_default():
    assert scheduler_agent.infer_job_type(required_memory=4, priority="normal") == "balanced"


def test_select_best_gpu_rejects_critical_status(db_session):
    healthy = _make_gpu(id=101, name="GPU-Healthy", status="critical", temperature=50, usage=10,
                         memory_total=80, memory_used=10, failure_risk=90.0)
    db_session.add(healthy)
    db_session.commit()

    best, reason, *_ = scheduler_agent.select_best_gpu(db_session, required_memory=4, priority="normal")
    # The only GPU we just inserted is "critical" so it must never be chosen,
    # even though it otherwise looks free.
    assert best is None or best.id != 101


def test_select_best_gpu_rejects_insufficient_memory(db_session):
    # Clear the seeded fleet so this test isn't masked by their spare
    # capacity — we want to prove the memory-eligibility filter itself.
    db_session.query(models.GPU).delete()
    db_session.commit()

    tiny_free = _make_gpu(id=102, name="GPU-Tiny", status="healthy",
                           memory_total=8, memory_used=7.9, failure_risk=2.0)
    db_session.add(tiny_free)
    db_session.commit()

    best, reason, confidence, *_ = scheduler_agent.select_best_gpu(
        db_session, required_memory=16, priority="normal"
    )
    assert best is None
    assert "memory" in reason.lower()


# ---------------------------------------------------------------------------
# Health Agent
# ---------------------------------------------------------------------------

def test_health_agent_critical_when_hot_and_busy():
    gpu = _make_gpu(temperature=95.0, usage=95.0, power=300.0, queue_length=3)
    risk, reason, rec = health_agent.assess(gpu)
    assert risk >= 80.0
    assert health_agent.status_from_risk(risk) == "critical"


def test_health_agent_low_risk_when_cool_and_idle():
    gpu = _make_gpu(temperature=50.0, usage=10.0, power=60.0, queue_length=0)
    risk, reason, rec = health_agent.assess(gpu)
    assert risk < 40.0
    assert health_agent.status_from_risk(risk) == "healthy"


def test_health_agent_risk_monotonic_with_temperature():
    cool = _make_gpu(temperature=55.0, usage=50.0)
    hot = _make_gpu(temperature=93.0, usage=50.0)
    risk_cool, _, _ = health_agent.assess(cool)
    risk_hot, _, _ = health_agent.assess(hot)
    assert risk_hot > risk_cool


def test_status_from_risk_thresholds():
    assert health_agent.status_from_risk(10) == "healthy"
    assert health_agent.status_from_risk(50) == "warning"
    assert health_agent.status_from_risk(85) == "critical"


# ---------------------------------------------------------------------------
# Cost Agent
# ---------------------------------------------------------------------------

def test_cost_agent_flags_long_idle_gpu():
    now = datetime.utcnow()
    gpu = _make_gpu(usage=2.0, last_active=now - timedelta(hours=3))
    should_shutdown, saving, rec = cost_agent.evaluate(gpu, now=now)
    assert should_shutdown is True
    assert saving > 0


def test_cost_agent_ignores_briefly_idle_gpu():
    now = datetime.utcnow()
    gpu = _make_gpu(usage=2.0, last_active=now - timedelta(seconds=20))
    should_shutdown, saving, rec = cost_agent.evaluate(gpu, now=now)
    assert should_shutdown is False
    assert saving == 0


def test_cost_agent_ignores_busy_gpu():
    now = datetime.utcnow()
    gpu = _make_gpu(usage=80.0, last_active=now - timedelta(hours=5))
    should_shutdown, saving, rec = cost_agent.evaluate(gpu, now=now)
    assert should_shutdown is False
    assert saving == 0


# ---------------------------------------------------------------------------
# Fair-Share Agent
# ---------------------------------------------------------------------------

def _make_team(**overrides):
    defaults = dict(id=1, name="Research", gpu_quota=2.0, priority_weight=1.0)
    defaults.update(overrides)
    return models.Team(**defaults)


def _make_job(**overrides):
    defaults = dict(
        id=1, job_name="job", required_memory=4.0, priority="normal", status="running",
        assigned_gpus="7", job_type="balanced", estimated_time=5.0, mig_slices=0,
    )
    defaults.update(overrides)
    return models.Job(**defaults)


def test_fairshare_no_team_always_allowed():
    decision = fairshare_agent.evaluate(None, [], cluster_free_gpu_equiv=0.0)
    assert decision.allowed is True
    assert decision.borrowed_over_quota is False


def test_fairshare_within_quota_allowed_no_borrow():
    team = _make_team(gpu_quota=3.0)
    jobs = [_make_job(assigned_gpus="1")]  # 1 GPU-equiv already in use
    decision = fairshare_agent.evaluate(team, jobs, cluster_free_gpu_equiv=0.0, requested_gpu_equiv=1.0)
    assert decision.allowed is True
    assert decision.borrowed_over_quota is False


def test_fairshare_over_quota_borrows_when_cluster_idle():
    team = _make_team(gpu_quota=1.0)
    jobs = [_make_job(assigned_gpus="1")]  # already at quota
    decision = fairshare_agent.evaluate(team, jobs, cluster_free_gpu_equiv=2.0, requested_gpu_equiv=1.0)
    assert decision.allowed is True
    assert decision.borrowed_over_quota is True


def test_fairshare_over_quota_and_cluster_tight_is_denied():
    team = _make_team(gpu_quota=1.0)
    jobs = [_make_job(assigned_gpus="1")]
    decision = fairshare_agent.evaluate(team, jobs, cluster_free_gpu_equiv=0.0, requested_gpu_equiv=1.0)
    assert decision.allowed is False
    assert decision.borrowed_over_quota is False


def test_fairshare_ignores_completed_jobs_in_usage_calc():
    team = _make_team(gpu_quota=1.0)
    jobs = [_make_job(assigned_gpus="1", status="completed")]
    decision = fairshare_agent.evaluate(team, jobs, cluster_free_gpu_equiv=0.0, requested_gpu_equiv=1.0)
    # The only job is completed, so it shouldn't count against quota.
    assert decision.allowed is True
    assert decision.team_active_gpu_equiv == 0.0
