"""
Simple ML layer for the Health Agent.

A small logistic-regression model, trained on synthetic-but-realistic
telemetry at import time, gives a data-driven failure probability that is
blended with the existing rule-based score. This is intentionally
lightweight (no external files, no GPU/torch needed) so it trains in
milliseconds on startup while still letting the product legitimately claim
a hybrid rule + ML decision engine.
"""
import numpy as np
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import train_test_split
from sklearn.metrics import accuracy_score, roc_auc_score, confusion_matrix

_FEATURES = ["temperature", "usage", "queue_length", "power_ratio"]


def _synthetic_dataset(n: int = 1500, seed: int = 42):
    rng = np.random.default_rng(seed)
    temp = rng.uniform(40, 100, n)
    usage = rng.uniform(0, 100, n)
    queue = rng.integers(0, 13, n)
    power_ratio = rng.uniform(0.1, 1.0, n)

    # Ground-truth risk surface used only to generate labels — deliberately
    # similar in spirit to the rule engine but with interaction effects and
    # noise the rules alone can't capture.
    latent = (
        0.45 * (temp - 40) / 60
        + 0.30 * (usage / 100)
        + 0.15 * (queue / 12)
        + 0.10 * power_ratio
        + 0.12 * ((temp > 88) & (usage > 85))
    )
    noise = rng.normal(0, 0.07, n)
    prob = np.clip(latent + noise, 0, 1)
    label = (prob > 0.55).astype(int)

    X = np.column_stack([temp, usage, queue, power_ratio])
    return X, label


class HealthRiskModel:
    """See JobSuccessModel's docstring in ml/success_model.py for the same
    transparency note: trained on synthetic data with a held-out test split,
    metrics exposed via GET /model/metrics rather than asserted blindly."""

    def __init__(self):
        self._fit(*_synthetic_dataset())

    def _fit(self, X: np.ndarray, y: np.ndarray) -> None:
        X_train, X_test, y_train, y_test = train_test_split(
            X, y, test_size=0.2, random_state=42, stratify=y
        )
        self.model = LogisticRegression(max_iter=500)
        self.model.fit(X_train, y_train)

        y_pred = self.model.predict(X_test)
        y_proba = self.model.predict_proba(X_test)[:, 1]
        self.metrics = {
            "model": "LogisticRegression",
            "features": _FEATURES,
            "train_size": int(len(X_train)),
            "test_size": int(len(X_test)),
            "accuracy": round(float(accuracy_score(y_test, y_pred)), 4),
            "roc_auc": round(float(roc_auc_score(y_test, y_proba)), 4),
            "confusion_matrix": confusion_matrix(y_test, y_pred).tolist(),
            "coefficients": dict(zip(_FEATURES, [round(c, 4) for c in self.model.coef_[0].tolist()])),
        }

    def predict_proba(self, temperature: float, usage: float, queue_length: int, power_ratio: float) -> float:
        X = np.array([[temperature, usage, queue_length, power_ratio]])
        return float(self.model.predict_proba(X)[0][1] * 100)

    def retrain_from_records(self, records: list) -> dict:
        """Retrain on real (temperature, usage, queue, power_ratio, failed)
        tuples once enough live telemetry/outcomes exist. Falls back to the
        synthetic set below 50 records."""
        if len(records) < 50:
            self._fit(*_synthetic_dataset())
            self.metrics["retrained_on_live_data"] = False
            return self.metrics
        X = np.array([r[:-1] for r in records], dtype=float)
        y = np.array([r[-1] for r in records], dtype=int)
        self._fit(X, y)
        self.metrics["retrained_on_live_data"] = True
        return self.metrics


# Trained once per process at import time.
health_risk_model = HealthRiskModel()
