"""
feedback_loop.py
=================
"Feedback + Evaluation Loop" -> "Model Retraining / Calibration" from the
diagram.

WHAT THIS HONESTLY DOES: provides the plumbing for closing the loop --
logging actual outcomes (was the predicted duration close to the real
one? did the recommended signal plan actually reduce delay when applied?)
and a retraining trigger -- without pretending we have live field
telemetry in this submission (we don't; that requires deployment).

Two feedback streams are modeled:
  1. Incident outcome feedback: when an incident is later closed, compare
     predicted vs actual duration -> log to data/feedback/incident_outcomes.csv
  2. Signal plan feedback: when an operator marks a recommended signal
     plan as applied, and (optionally) logs an observed delay change ->
     data/feedback/signal_plan_outcomes.csv

`should_retrain()` implements a simple, explainable trigger: retrain when
either (a) enough new labeled outcomes have accumulated, or (b) rolling
prediction error has drifted past a threshold vs. the metrics recorded at
last training time (data/model/metrics.json).
"""

from __future__ import annotations
import json
from pathlib import Path
from datetime import datetime, timezone

import pandas as pd
import numpy as np

DATA_DIR = Path(__file__).resolve().parents[2] / "data"
FEEDBACK_DIR = DATA_DIR / "feedback"
INCIDENT_FEEDBACK_PATH = FEEDBACK_DIR / "incident_outcomes.csv"
SIGNAL_FEEDBACK_PATH = FEEDBACK_DIR / "signal_plan_outcomes.csv"
METRICS_PATH = DATA_DIR / "model" / "metrics.json"

RETRAIN_NEW_SAMPLES_THRESHOLD = 200
RETRAIN_MAE_DRIFT_THRESHOLD = 0.25  # retrain if rolling MAE (log target) grows >25% vs last training MAE


def _ensure_feedback_files():
    FEEDBACK_DIR.mkdir(parents=True, exist_ok=True)
    if not INCIDENT_FEEDBACK_PATH.exists():
        pd.DataFrame(columns=[
            "incident_id", "predicted_duration_minutes", "actual_duration_minutes",
            "abs_error_minutes", "logged_at"
        ]).to_csv(INCIDENT_FEEDBACK_PATH, index=False)
    if not SIGNAL_FEEDBACK_PATH.exists():
        pd.DataFrame(columns=[
            "junction", "plan_applied_at", "predicted_delay_reduction_pct",
            "observed_delay_reduction_pct", "logged_at"
        ]).to_csv(SIGNAL_FEEDBACK_PATH, index=False)


def log_incident_outcome(incident_id: str, predicted_duration_minutes: float, actual_duration_minutes: float):
    _ensure_feedback_files()
    row = {
        "incident_id": incident_id,
        "predicted_duration_minutes": predicted_duration_minutes,
        "actual_duration_minutes": actual_duration_minutes,
        "abs_error_minutes": abs(predicted_duration_minutes - actual_duration_minutes),
        "logged_at": datetime.now(timezone.utc).isoformat(),
    }
    df = pd.read_csv(INCIDENT_FEEDBACK_PATH)
    df = pd.concat([df, pd.DataFrame([row])], ignore_index=True)
    df.to_csv(INCIDENT_FEEDBACK_PATH, index=False)
    return row


def log_signal_plan_outcome(junction: str, predicted_delay_reduction_pct: float, observed_delay_reduction_pct: float):
    _ensure_feedback_files()
    row = {
        "junction": junction,
        "plan_applied_at": datetime.now(timezone.utc).isoformat(),
        "predicted_delay_reduction_pct": predicted_delay_reduction_pct,
        "observed_delay_reduction_pct": observed_delay_reduction_pct,
        "logged_at": datetime.now(timezone.utc).isoformat(),
    }
    df = pd.read_csv(SIGNAL_FEEDBACK_PATH)
    df = pd.concat([df, pd.DataFrame([row])], ignore_index=True)
    df.to_csv(SIGNAL_FEEDBACK_PATH, index=False)
    return row


def should_retrain() -> dict:
    _ensure_feedback_files()
    feedback_df = pd.read_csv(INCIDENT_FEEDBACK_PATH)
    n_new = len(feedback_df)

    reasons = []
    trigger = False

    if n_new >= RETRAIN_NEW_SAMPLES_THRESHOLD:
        trigger = True
        reasons.append(f"{n_new} new labeled outcomes >= threshold ({RETRAIN_NEW_SAMPLES_THRESHOLD})")

    if METRICS_PATH.exists() and n_new > 10:
        with open(METRICS_PATH) as f:
            last_metrics = json.load(f)
        last_mae_log = last_metrics.get("test_mae_log_target")
        if last_mae_log:
            rolling_mae_log = np.mean(np.abs(
                np.log1p(feedback_df["predicted_duration_minutes"].clip(lower=0))
                - np.log1p(feedback_df["actual_duration_minutes"].clip(lower=0))
            ))
            drift = (rolling_mae_log - last_mae_log) / last_mae_log
            if drift > RETRAIN_MAE_DRIFT_THRESHOLD:
                trigger = True
                reasons.append(f"rolling MAE drifted {drift:.1%} above last-trained MAE ({last_mae_log:.3f} -> {rolling_mae_log:.3f})")

    return {"should_retrain": trigger, "n_new_samples": n_new, "reasons": reasons}


def retrain_if_needed():
    status = should_retrain()
    print(f"[feedback_loop] retrain check: {status}")
    if status["should_retrain"]:
        print("[feedback_loop] triggering retrain...")
        from src.models.train_model import run
        run()
        print("[feedback_loop] retrain complete.")
    else:
        print("[feedback_loop] no retrain needed yet.")
    return status


if __name__ == "__main__":
    # demo: log a few synthetic outcomes then check the trigger
    log_incident_outcome("FKID000001", predicted_duration_minutes=45.0, actual_duration_minutes=52.0)
    log_incident_outcome("FKID000002", predicted_duration_minutes=120.0, actual_duration_minutes=98.0)
    print(should_retrain())
