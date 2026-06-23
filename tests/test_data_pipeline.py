"""
test_data_pipeline.py
======================
Tests for clean_data.py, weather_features.py, road_network.py.
Run with: pytest tests/ -v
"""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import pandas as pd
import pytest

from src.data_pipeline.clean_data import run_pipeline, RAW_PATH
from src.data_pipeline.weather_features import get_weather_features, _synthetic_weather
from src.data_pipeline.road_network import build_graph_from_incident_corridors, _haversine_m


@pytest.fixture(scope="module")
def clean_df():
    return run_pipeline()


def test_clean_data_no_negative_durations(clean_df):
    valid_durations = clean_df.loc[clean_df["duration_min"].notna(), "duration_min"]
    assert (valid_durations >= 0).all(), "negative durations should have been dropped"


def test_clean_data_coordinates_in_bengaluru_bbox(clean_df):
    assert clean_df["latitude"].between(12.7, 13.4).all()
    assert clean_df["longitude"].between(77.2, 77.9).all()


def test_clean_data_spatial_key_never_null(clean_df):
    assert clean_df["spatial_key"].notna().all()


def test_clean_data_peak_hour_flags_consistent(clean_df):
    # is_peak_hour should be 1 whenever either sub-flag is 1
    subset = clean_df.dropna(subset=["hour"])
    expected = ((subset["is_morning_peak"] == 1) | (subset["is_evening_peak"] == 1)).astype(int)
    assert (subset["is_peak_hour"] == expected).all()


def test_weather_synthetic_is_deterministic():
    from datetime import datetime, timezone
    when = datetime(2024, 1, 15, 8, 0, tzinfo=timezone.utc)
    w1 = _synthetic_weather(12.97, 77.59, when)
    w2 = _synthetic_weather(12.97, 77.59, when)
    assert w1.temp_c == w2.temp_c
    assert w1.rain_1h_mm == w2.rain_1h_mm
    assert w1.weather_main == w2.weather_main


def test_weather_features_schema():
    wf = get_weather_features(12.97, 77.59)
    assert wf.source in ("openweather_live", "synthetic_fallback")
    assert 0 <= wf.is_rainy <= 1
    assert wf.temp_c > -10 and wf.temp_c < 50  # sane range for Bengaluru


def test_haversine_known_distance():
    # roughly 1 degree latitude ~ 111km
    d = _haversine_m(12.0, 77.0, 13.0, 77.0)
    assert 109_000 < d < 112_000


def test_road_graph_has_nodes_and_edges():
    rg = build_graph_from_incident_corridors()
    assert rg.graph.number_of_nodes() > 0
    assert rg.graph.number_of_edges() > 0
    assert rg.source == "incident_derived"


def test_road_graph_no_isolated_nodes():
    rg = build_graph_from_incident_corridors()
    isolated = [n for n in rg.graph.nodes if rg.graph.degree(n) == 0]
    assert len(isolated) == 0, "isolated nodes break betweenness centrality computation"


def test_road_graph_node_features_schema():
    rg = build_graph_from_incident_corridors()
    feats = rg.node_features()
    assert {"node", "degree", "betweenness", "lat", "lon"}.issubset(feats.columns)
    assert (feats["betweenness"] >= 0).all()
    assert (feats["betweenness"] <= 1).all()
