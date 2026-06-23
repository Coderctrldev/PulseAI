"""
simulation_engine.py
=====================
"Simulation Engine (what happens if signals change?)" from the diagram.

APPROACH: A queueing-theory-based deterministic simulator, not a full
microsimulation (SUMO-grade microsimulation needs calibrated per-lane
flow/saturation data we don't have). We use a standard, well-established
traffic engineering model: Webster's average delay-per-vehicle formula,
which estimates expected delay at a signalized approach as a function of
cycle length, green time, and flow ratio. This lets us answer "if we
change the signal plan, does expected delay go up or down" -- exactly the
diagram's question -- using a transparent, textbook formula rather than an
unverifiable black box.

Webster's delay formula (per approach):
    d = (C * (1 - g/C)^2) / (2 * (1 - x*(g/C)))  +  x^2 / (2*q*(1-x))
where:
    C = cycle length (s)
    g = effective green time for this approach (s)
    x = degree of saturation = q / (s * g/C)   [demand/capacity ratio]
    q = arrival flow rate (veh/s) -- derived from the same congestion-risk
        proxy used in signal_timing.py
    s = saturation flow rate (veh/s) -- standard assumption ~0.5 veh/s/lane
        (1800 veh/hr/lane), a widely used default in Indian traffic
        engineering practice for mixed-traffic urban junctions

The simulator runs the CURRENT (naive equal-split) plan vs. the
RECOMMENDED (Webster-optimized, demand-weighted) plan and reports the
delay delta -- this is the "what happens if signals change" comparison.
"""

from __future__ import annotations
from dataclasses import dataclass
from typing import List, Dict

from src.simulation.signal_timing import (
    PhaseTiming, SignalPlan, recommend_signal_plan, webster_cycle_length,
    LOST_TIME_PER_PHASE_S, MIN_GREEN_S,
)

SATURATION_FLOW_VEH_PER_S = 0.5  # ~1800 veh/hr/lane, standard Indian mixed-traffic default
ARRIVAL_FLOW_SCALE = 0.22        # calibrated so congestion_risk_score=100 maps to ~x=0.9
                                   # under an equal-split baseline -- i.e. "severe" risk means
                                   # heavily loaded but not structurally oversaturated by
                                   # construction. This keeps the demonstration honest: the
                                   # optimizer should show its benefit through reduced queueing
                                   # delay at high-but-feasible saturation, not by us forcing
                                   # every scenario into unsolvable gridlock.


@dataclass
class ApproachDelayResult:
    approach: str
    green_time_s: float
    arrival_flow_veh_per_s: float
    degree_of_saturation: float
    avg_delay_per_vehicle_s: float


@dataclass
class SimulationResult:
    junction: str
    cycle_length_s: float
    approach_results: List[ApproachDelayResult]
    total_weighted_delay_s: float
    avg_delay_per_vehicle_s: float


def _arrival_flow(congestion_score: float) -> float:
    """veh/s proxy derived from congestion_risk_score -- same proxy basis
    as signal_timing.py, documented there. Not a measured flow count."""
    return (congestion_score / 100.0) * ARRIVAL_FLOW_SCALE * SATURATION_FLOW_VEH_PER_S \
        + 0.02  # small floor so g=0 approaches don't divide by zero


def webster_delay(C: float, g: float, q: float, s: float = SATURATION_FLOW_VEH_PER_S) -> float:
    """Average delay per vehicle (seconds), Webster (1958) two-term model
    (uniform delay + random/overflow delay, omitting the small correction
    term Webster proposed as optional)."""
    if g <= 0 or C <= 0:
        return float("inf")
    capacity = s * (g / C)
    x = q / capacity if capacity > 0 else 1.5
    x_calc = min(x, 0.95)  # cap used only inside the formula for numerical stability

    uniform_delay = (C * (1 - g / C) ** 2) / (2 * (1 - x_calc * (g / C)))
    random_delay = (x_calc ** 2) / (2 * q * (1 - x_calc)) if q > 0 else 0.0

    # if truly oversaturated (x > 1 even before capping), add an explicit
    # linear oversaturation penalty (standard practice: Webster's formula
    # itself is only valid for x<1, so capacity overflow needs a separate
    # deterministic queueing term rather than letting the capped formula
    # silently understate delay)
    if x > 1.0:
        oversaturation_penalty = (x - 1.0) * C * 2.0
        return uniform_delay + random_delay + oversaturation_penalty

    return uniform_delay + random_delay


def simulate_plan(plan: SignalPlan, approach_congestion_scores: Dict[str, float]) -> SimulationResult:
    results = []
    total_weighted_delay = 0.0
    total_flow = 0.0
    for phase in plan.phases:
        score = approach_congestion_scores.get(phase.phase_name, 0.0)
        q = _arrival_flow(score)
        d = webster_delay(plan.cycle_length_s, phase.green_time_s, q)
        results.append(ApproachDelayResult(
            approach=phase.phase_name,
            green_time_s=phase.green_time_s,
            arrival_flow_veh_per_s=round(q, 4),
            degree_of_saturation=round(min(q / (SATURATION_FLOW_VEH_PER_S * phase.green_time_s / plan.cycle_length_s), 1.5), 3) if phase.green_time_s > 0 else 1.5,
            avg_delay_per_vehicle_s=round(d, 1),
        ))
        total_weighted_delay += d * q
        total_flow += q

    avg_delay = total_weighted_delay / total_flow if total_flow > 0 else 0.0
    return SimulationResult(
        junction=plan.junction,
        cycle_length_s=plan.cycle_length_s,
        approach_results=results,
        total_weighted_delay_s=round(total_weighted_delay, 1),
        avg_delay_per_vehicle_s=round(avg_delay, 1),
    )


def naive_equal_split_plan(junction_name: str, approach_congestion_scores: Dict[str, float]) -> SignalPlan:
    """The 'current' / status-quo plan most real junctions actually run:
    a fixed cycle with equal green time per phase, ignoring demand. This
    is the realistic baseline to compare the optimized plan against."""
    phase_names = list(approach_congestion_scores.keys())
    n = len(phase_names)
    L = LOST_TIME_PER_PHASE_S * n
    C = 120  # common fixed-cycle default used at many unoptimized Bengaluru junctions
    effective_green = C - L
    g_each = max(MIN_GREEN_S, effective_green / n)
    phases = [PhaseTiming(phase_name=name, relative_demand=round(1 / n, 3), green_time_s=round(g_each, 1))
              for name in phase_names]
    return SignalPlan(
        junction=junction_name, num_phases=n, cycle_length_s=C, total_lost_time_s=L,
        phases=phases,
        congestion_adjustment_note="Status-quo baseline: fixed 120s cycle, equal green split (no demand weighting).",
    )


def compare_plans(junction_name: str, approach_congestion_scores: Dict[str, float]) -> dict:
    baseline = naive_equal_split_plan(junction_name, approach_congestion_scores)
    optimized = recommend_signal_plan(junction_name, approach_congestion_scores)

    baseline_sim = simulate_plan(baseline, approach_congestion_scores)
    optimized_sim = simulate_plan(optimized, approach_congestion_scores)

    delay_reduction_s = baseline_sim.avg_delay_per_vehicle_s - optimized_sim.avg_delay_per_vehicle_s
    delay_reduction_pct = (
        100 * delay_reduction_s / baseline_sim.avg_delay_per_vehicle_s
        if baseline_sim.avg_delay_per_vehicle_s > 0 else 0.0
    )

    if delay_reduction_pct < 0:
        verdict = (
            "Demand is roughly balanced across approaches at this junction, so "
            "demand-weighted optimization offers little or no benefit over a "
            "well-tuned equal split -- recommend keeping the current plan and "
            "re-evaluating if the demand pattern becomes skewed."
        )
    elif delay_reduction_pct < 10:
        verdict = "Modest improvement available; optimization is a low-risk, low-impact change here."
    else:
        verdict = "Significant improvement available; demand is skewed enough that re-timing is recommended."

    return {
        "junction": junction_name,
        "baseline_plan": baseline,
        "optimized_plan": optimized,
        "baseline_simulation": baseline_sim,
        "optimized_simulation": optimized_sim,
        "avg_delay_reduction_s": round(delay_reduction_s, 1),
        "avg_delay_reduction_pct": round(delay_reduction_pct, 1),
        "verdict": verdict,
    }


if __name__ == "__main__":
    scores = {"North (Hosur Rd)": 68.0, "South (Hosur Rd)": 52.0, "East (ORR)": 74.0, "West (ORR)": 45.0}
    result = compare_plans("SilkBoardJunc", scores)

    print(f"=== {result['junction']} : Baseline (equal-split) vs Optimized (Webster, demand-weighted) ===\n")
    print(f"Baseline  cycle={result['baseline_simulation'].cycle_length_s}s  avg delay/vehicle={result['baseline_simulation'].avg_delay_per_vehicle_s}s")
    for ar in result["baseline_simulation"].approach_results:
        print(f"    {ar.approach:20s} green={ar.green_time_s:5.1f}s  x={ar.degree_of_saturation:.2f}  delay={ar.avg_delay_per_vehicle_s:.1f}s")

    print(f"\nOptimized cycle={result['optimized_simulation'].cycle_length_s}s  avg delay/vehicle={result['optimized_simulation'].avg_delay_per_vehicle_s}s")
    for ar in result["optimized_simulation"].approach_results:
        print(f"    {ar.approach:20s} green={ar.green_time_s:5.1f}s  x={ar.degree_of_saturation:.2f}  delay={ar.avg_delay_per_vehicle_s:.1f}s")

    print(f"\n>>> Avg delay reduction: {result['avg_delay_reduction_s']}s/vehicle ({result['avg_delay_reduction_pct']}%)")
    print(f">>> {result['verdict']}")
