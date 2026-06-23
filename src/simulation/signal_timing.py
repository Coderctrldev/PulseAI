"""
signal_timing.py
=================
"Traffic Signal Optimization Layer" + "Signal Timing Recommendation Engine"
from the architecture diagram.

APPROACH: Webster's method (1958) for signal cycle optimization -- the
same formula used in real-world traffic engineering practice (it's the
basis of the UK's TRANSYT and is taught as the standard analytical method
in every traffic engineering syllabus). We adapt it to consume the
congestion_risk_score as a proxy for relative approach demand, since we
don't have per-lane vehicle counts (no loop detectors / CCTV counts in
this dataset).

For a junction with N approaches (we model 4-approach junctions, the
overwhelming majority of signalized junctions), Webster's optimal cycle
length is:

    C_opt = (1.5 * L + 5) / (1 - Y)

where:
    L = total lost time per cycle (typically ~4s per phase for amber/all-red)
    Y = sum of critical flow ratios (y_i = q_i / s_i) across phases

Since we lack real flow/saturation-flow measurements, we DERIVE relative
demand per approach from the congestion_risk_score distribution at that
junction (higher recent incident risk -> proxy for higher relative
demand/disruption on that approach). This is again an explicitly-labeled
proxy, not a measured traffic count -- documented in the model card.

Green split per phase is then allocated proportionally to each phase's
critical flow ratio, per standard Webster practice:
    g_i = (y_i / Y) * (C_opt - L)
"""

from __future__ import annotations
from dataclasses import dataclass
from typing import List

MIN_CYCLE_S = 40
MAX_CYCLE_S = 150
MIN_GREEN_S = 7          # minimum green time per phase (safety floor, IRC:93 guidance)
LOST_TIME_PER_PHASE_S = 4  # amber + all-red clearance, standard assumption


@dataclass
class PhaseTiming:
    phase_name: str
    relative_demand: float   # 0-1, derived proxy
    green_time_s: float


@dataclass
class SignalPlan:
    junction: str
    num_phases: int
    cycle_length_s: float
    total_lost_time_s: float
    phases: List[PhaseTiming]
    congestion_adjustment_note: str


def webster_cycle_length(Y: float, L: float) -> float:
    """Standard Webster's formula, clipped to a practical/safe range."""
    Y = min(Y, 0.95)  # Webster's formula is undefined/unstable as Y->1
    C = (1.5 * L + 5) / (1 - Y)
    return max(MIN_CYCLE_S, min(MAX_CYCLE_S, C))


def allocate_green_splits(Y: float, L: float, C: float, demands: List[float], phase_names: List[str]) -> List[PhaseTiming]:
    effective_green = C - L
    total_demand = sum(demands) or 1.0
    phases = []
    for name, d in zip(phase_names, demands):
        g = max(MIN_GREEN_S, (d / total_demand) * effective_green)
        phases.append(PhaseTiming(phase_name=name, relative_demand=round(d / total_demand, 3), green_time_s=round(g, 1)))

    # renormalize so phases sum exactly to effective_green after applying
    # the MIN_GREEN_S floor (floor can push the raw sum over budget)
    total_g = sum(p.green_time_s for p in phases)
    if total_g > effective_green and total_g > 0:
        scale = effective_green / total_g
        for p in phases:
            p.green_time_s = round(max(MIN_GREEN_S * 0.8, p.green_time_s * scale), 1)
    return phases


def recommend_signal_plan(
    junction_name: str,
    approach_congestion_scores: dict,  # {"North": 62.0, "South": 40.0, "East": 30.0, "West": 55.0}
    baseline_demand: float = 0.15,      # demand floor so a 0-risk approach still gets fair minimum green
) -> SignalPlan:
    phase_names = list(approach_congestion_scores.keys())
    num_phases = len(phase_names)
    L = LOST_TIME_PER_PHASE_S * num_phases

    # convert congestion scores (0-100) into pseudo flow-ratios y_i in [0, 0.9]
    # higher recent incident risk on an approach -> treated as higher relative
    # demand pressure needing a longer green window
    demands = [baseline_demand + (score / 100) * 0.75 for score in approach_congestion_scores.values()]
    y_values = [d for d in demands]  # already normalized to ~[0.15, 0.9] range, used directly as y_i proxy
    Y = sum(y_values) / max(1, num_phases) * num_phases * 0.5  # scaled critical-flow-ratio sum proxy
    Y = min(Y, 0.92)

    C = webster_cycle_length(Y, L)
    phases = allocate_green_splits(Y, L, C, demands, phase_names)

    note = (
        f"Relative demand per approach is DERIVED from each approach's recent "
        f"congestion_risk_score (proxy), not measured vehicle counts -- this "
        f"junction has no loop detector / camera count data in the source "
        f"dataset. Cycle length computed via Webster's method (1958)."
    )

    return SignalPlan(
        junction=junction_name,
        num_phases=num_phases,
        cycle_length_s=round(C, 1),
        total_lost_time_s=L,
        phases=phases,
        congestion_adjustment_note=note,
    )


if __name__ == "__main__":
    plan = recommend_signal_plan(
        "SilkBoardJunc",
        approach_congestion_scores={"North (Hosur Rd)": 68.0, "South (Hosur Rd)": 52.0,
                                     "East (ORR)": 74.0, "West (ORR)": 45.0},
    )
    print(f"Junction: {plan.junction}")
    print(f"Cycle length: {plan.cycle_length_s}s (lost time: {plan.total_lost_time_s}s)")
    for p in plan.phases:
        print(f"  {p.phase_name:20s} demand={p.relative_demand:.3f}  green={p.green_time_s}s")
    print(f"Sum of greens + lost time: {sum(p.green_time_s for p in plan.phases) + plan.total_lost_time_s:.1f}s (target cycle: {plan.cycle_length_s}s)")
    print()
    print(plan.congestion_adjustment_note)
