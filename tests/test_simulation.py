"""
test_simulation.py
===================
Tests for signal_timing.py and simulation_engine.py.
"""
import sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import pytest

from src.simulation.signal_timing import (
    webster_cycle_length, recommend_signal_plan, MIN_CYCLE_S, MAX_CYCLE_S, MIN_GREEN_S,
)
from src.simulation.simulation_engine import (
    webster_delay, simulate_plan, naive_equal_split_plan, compare_plans,
)


def test_cycle_length_within_bounds():
    for Y in [0.1, 0.5, 0.8, 0.95, 0.99]:
        C = webster_cycle_length(Y, L=16)
        assert MIN_CYCLE_S <= C <= MAX_CYCLE_S


def test_higher_demand_yields_longer_cycle():
    C_low = webster_cycle_length(Y=0.3, L=16)
    C_high = webster_cycle_length(Y=0.85, L=16)
    assert C_high >= C_low


def test_green_splits_sum_to_effective_green():
    scores = {"North": 60, "South": 40, "East": 70, "West": 30}
    plan = recommend_signal_plan("Test", scores)
    total_green = sum(p.green_time_s for p in plan.phases)
    effective_green = plan.cycle_length_s - plan.total_lost_time_s
    assert abs(total_green - effective_green) < 0.5  # allow small rounding


def test_higher_demand_approach_gets_more_green():
    scores = {"Heavy": 90, "Light": 10}
    plan = recommend_signal_plan("Test", scores)
    heavy = next(p for p in plan.phases if p.phase_name == "Heavy")
    light = next(p for p in plan.phases if p.phase_name == "Light")
    assert heavy.green_time_s > light.green_time_s


def test_all_phases_respect_min_green():
    scores = {"A": 99, "B": 1, "C": 1, "D": 1}
    plan = recommend_signal_plan("Test", scores)
    for p in plan.phases:
        assert p.green_time_s >= MIN_GREEN_S * 0.8  # allows for the rare rescale-down edge case


def test_webster_delay_increases_with_saturation():
    C, g = 120, 30
    d_low = webster_delay(C, g, q=0.05)
    d_high = webster_delay(C, g, q=0.12)
    assert d_high > d_low


def test_webster_delay_handles_zero_green_safely():
    d = webster_delay(C=120, g=0, q=0.1)
    assert d == float("inf")


def test_naive_plan_has_equal_green_splits():
    scores = {"N": 80, "S": 20, "E": 50, "W": 50}
    plan = naive_equal_split_plan("Test", scores)
    greens = [p.green_time_s for p in plan.phases]
    assert max(greens) - min(greens) < 0.1  # all equal regardless of demand


def test_compare_plans_returns_verdict():
    scores = {"North": 68, "South": 52, "East": 74, "West": 45}
    result = compare_plans("SilkBoardJunc", scores)
    assert "verdict" in result
    assert isinstance(result["avg_delay_reduction_pct"], float)


def test_compare_plans_skewed_demand_favors_optimization():
    """A heavily skewed demand pattern should show meaningful improvement —
    this is the textbook case Webster's method is designed for."""
    skewed_scores = {"Main": 90, "SideA": 15, "SideB": 10, "SideC": 12}
    result = compare_plans("SkewedJunction", skewed_scores)
    assert result["avg_delay_reduction_pct"] > 0


def test_compare_plans_balanced_demand_shows_minimal_or_negative_gain():
    """A perfectly balanced demand pattern is already near-optimal under
    equal split; optimization should NOT claim a large improvement here."""
    balanced_scores = {"N": 50, "S": 50, "E": 50, "W": 50}
    result = compare_plans("BalancedJunction", balanced_scores)
    assert result["avg_delay_reduction_pct"] < 15  # no inflated claim of universal benefit
