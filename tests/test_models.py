"""
test_models.py
===============
Tests for train_model.py, congestion_score.py, resource_allocation.py.
"""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import numpy as np
import pandas as pd
import pytest

from src.models.congestion_score import (
    CongestionScorer, normalize_duration, normalize_criticality,
    weather_severity_multiplier, aggregate_by_spatial_key,
)
from src.models.resource_allocation import recommend_resources, SPECIALIST_CAUSE_MAP

FEATURES_PATH = Path(__file__).resolve().parents[1] / "data" / "features.csv"
MODEL_PATH = Path(__file__).resolve().parents[1] / "data" / "model" / "duration_model.joblib"


@pytest.fixture(scope="module")
def features_df():
    if not FEATURES_PATH.exists():
        pytest.skip("features.csv not built yet; run src/data_pipeline/feature_builder.py first")
    return pd.read_csv(FEATURES_PATH)


@pytest.fixture(scope="module")
def scorer():
    if not MODEL_PATH.exists():
        pytest.skip("model not trained yet; run src/models/train_model.py first")
    return CongestionScorer(MODEL_PATH)


def test_normalize_duration_bounds():
    vals = np.array([0, 2.5, 5.75, 9.0, 20.0])
    out = normalize_duration(vals)
    assert (out >= 0).all() and (out <= 1).all()
    assert out[0] == 0.0  # below P10 anchor clips to 0
    assert out[-1] == 1.0  # above P90 anchor clips to 1


def test_normalize_criticality_bounds():
    vals = np.array([0, 0.03, 0.06, 0.5])
    out = normalize_criticality(vals)
    assert (out >= 0).all() and (out <= 1).all()


def test_weather_severity_multiplier_clear_is_zero():
    out = weather_severity_multiplier([0], [0.0], [0])
    assert out[0] == 0.0


def test_weather_severity_multiplier_thunderstorm_is_max():
    out = weather_severity_multiplier([1], [20.0], [1])
    assert out[0] == 1.0


def test_congestion_score_in_valid_range(scorer, features_df):
    scored = scorer.score(features_df.head(200))
    assert (scored["congestion_risk_score"] >= 0).all()
    assert (scored["congestion_risk_score"] <= 100).all()
    assert scored["risk_band"].isin(["Low", "Moderate", "High", "Severe"]).all()


def test_congestion_score_monotonic_in_closure_flag(scorer, features_df):
    """All else equal, requiring road closure should never decrease score."""
    row = features_df.iloc[[0]].copy()
    row["requires_road_closure_numeric"] = 0
    score_no_closure = scorer.score(row)["congestion_risk_score"].iloc[0]
    row["requires_road_closure_numeric"] = 1
    score_with_closure = scorer.score(row)["congestion_risk_score"].iloc[0]
    assert score_with_closure >= score_no_closure


def test_aggregate_by_spatial_key_sums_correctly(scorer, features_df):
    scored = scorer.score(features_df.head(300))
    agg = aggregate_by_spatial_key(scored)
    assert agg["active_incident_count"].sum() == 300
    assert (agg["mean_congestion_risk"] >= 0).all()


# --- resource allocation ---

def test_severe_risk_gets_immediate_priority():
    plan = recommend_resources(
        congestion_risk_score=90, risk_band="Severe", requires_road_closure=True,
        event_cause="accident", junction_betweenness=0.01, predicted_duration_minutes=120,
    )
    assert plan.response_priority == "Immediate"
    assert plan.manpower_count >= 6


def test_low_risk_gets_routine_priority():
    plan = recommend_resources(
        congestion_risk_score=10, risk_band="Low", requires_road_closure=False,
        event_cause="vehicle_breakdown", junction_betweenness=0.001, predicted_duration_minutes=20,
    )
    assert plan.response_priority == "Routine"
    assert plan.manpower_count == 1
    assert plan.barricades_count == 0


def test_specialist_routing_for_known_causes():
    for cause, expected_team in SPECIALIST_CAUSE_MAP.items():
        plan = recommend_resources(
            congestion_risk_score=50, risk_band="Moderate", requires_road_closure=False,
            event_cause=cause, junction_betweenness=0.01, predicted_duration_minutes=60,
        )
        assert plan.specialist_team == expected_team


def test_manpower_never_exceeds_cap():
    plan = recommend_resources(
        congestion_risk_score=100, risk_band="Severe", requires_road_closure=True,
        event_cause="accident", junction_betweenness=0.5, predicted_duration_minutes=999,
    )
    assert plan.manpower_count <= 10
