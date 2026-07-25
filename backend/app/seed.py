"""
Seeds the database with an initial fleet of GPUs on first run.
"""
import random
from datetime import datetime
from sqlalchemy.orm import Session
from . import models

GPU_MODELS = [
    "NVIDIA H100 SXM5", "NVIDIA A100 80GB", "NVIDIA H100 SXM5", "NVIDIA A100 80GB",
    "NVIDIA RTX 6000 Ada", "NVIDIA L40S", "NVIDIA H100 SXM5", "NVIDIA A100 80GB",
]

CLUSTERS = ["Dhaka-DC", "Singapore-DC"]

DRIVER_VERSIONS = ["535.129.03", "550.90.07", "545.23.08"]
FIRMWARE_VERSIONS = ["96.00.9A.00.02", "96.00.74.00.1B", "97.02.26.00.03"]


def seed_if_empty(db: Session) -> None:
    if db.query(models.GPU).count() == 0:
        now = datetime.utcnow()
        for i, model_name in enumerate(GPU_MODELS, start=1):
            mem_total = 80.0 if "80GB" in model_name or "H100" in model_name else 48.0
            # Real MIG support is limited to datacenter-class NVIDIA GPUs
            # (A100/H100). Pre-enable it on the first H100 and first A100 so
            # the feature is immediately demoable, instead of every GPU
            # starting with mig_enabled=False and requiring an admin to
            # discover and flip the toggle before MIG scheduling can ever be
            # exercised.
            is_mig_capable = "H100" in model_name or "A100" in model_name
            mig_enabled = is_mig_capable and i in (1, 2)
            gpu = models.GPU(
                name=f"GPU-{i:02d} ({model_name})",
                cluster=CLUSTERS[(i - 1) % len(CLUSTERS)],
                temperature=round(random.uniform(48, 65), 1),
                usage=round(random.uniform(5, 45), 1),
                memory_total=mem_total,
                memory_used=round(random.uniform(2, mem_total * 0.4), 1),
                power=round(random.uniform(80, 180), 1),
                status="healthy",
                health="healthy",
                failure_risk=round(random.uniform(2, 10), 1),
                queue_length=random.randint(0, 3),
                is_idle=False,
                last_active=now,
                created_at=now,
                updated_at=now,
                driver_version=random.choice(DRIVER_VERSIONS),
                firmware_version=random.choice(FIRMWARE_VERSIONS),
                uptime_hours=round(random.uniform(4, 900), 1),
                ecc_errors=random.choice([0, 0, 0, 1, 2]),
                mig_enabled=mig_enabled,
                mig_total_slices=7,
                mig_used_slices=0,
            )
            db.add(gpu)
        db.commit()

    # --- Fair-Share Agent: seed a few demo teams/projects with quotas ---
    if db.query(models.Team).count() == 0:
        for name, quota, weight in [
            ("Research", 3.0, 1.0),
            ("Production-Inference", 2.0, 1.5),
            ("Data-Science", 1.5, 0.8),
        ]:
            db.add(models.Team(name=name, gpu_quota=quota, priority_weight=weight))
        db.commit()
