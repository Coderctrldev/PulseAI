import React, { useMemo, useState } from 'react'
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend } from 'recharts'

// --- mirrors src/simulation/signal_timing.py + simulation_engine.py ---
// Re-implemented in JS so the dashboard's "Signal Lab" is a real, live
// calculator (not a static screenshot), without requiring the Python
// backend to be running for the demo. Same Webster's-method formulas.

const MIN_CYCLE_S = 40
const MAX_CYCLE_S = 150
const MIN_GREEN_S = 7
const LOST_TIME_PER_PHASE_S = 4
const SATURATION_FLOW = 0.5
const ARRIVAL_FLOW_SCALE = 0.22

function websterCycleLength(Y, L) {
  const Yc = Math.min(Y, 0.95)
  const C = (1.5 * L + 5) / (1 - Yc)
  return Math.max(MIN_CYCLE_S, Math.min(MAX_CYCLE_S, C))
}

function allocateGreenSplits(L, C, demands, names) {
  const effectiveGreen = C - L
  const totalDemand = demands.reduce((a, b) => a + b, 0) || 1
  let phases = names.map((name, i) => ({
    name,
    demand: demands[i],
    relDemand: demands[i] / totalDemand,
    green: Math.max(MIN_GREEN_S, (demands[i] / totalDemand) * effectiveGreen),
  }))
  const totalG = phases.reduce((a, p) => a + p.green, 0)
  if (totalG > effectiveGreen && totalG > 0) {
    const scale = effectiveGreen / totalG
    phases = phases.map(p => ({ ...p, green: Math.max(MIN_GREEN_S * 0.8, p.green * scale) }))
  }
  return phases
}

function recommendPlan(scores) {
  const names = Object.keys(scores)
  const n = names.length
  const L = LOST_TIME_PER_PHASE_S * n
  const demands = names.map(name => 0.15 + (scores[name] / 100) * 0.75)
  const Y = Math.min((demands.reduce((a, b) => a + b, 0) / n) * n * 0.5, 0.92)
  const C = websterCycleLength(Y, L)
  const phases = allocateGreenSplits(L, C, demands, names)
  return { cycleLength: C, lostTime: L, phases }
}

function naivePlan(scores) {
  const names = Object.keys(scores)
  const n = names.length
  const L = LOST_TIME_PER_PHASE_S * n
  const C = 120
  const effectiveGreen = C - L
  const gEach = Math.max(MIN_GREEN_S, effectiveGreen / n)
  const phases = names.map(name => ({ name, demand: 1 / n, relDemand: 1 / n, green: gEach }))
  return { cycleLength: C, lostTime: L, phases }
}

function arrivalFlow(score) {
  return (score / 100) * ARRIVAL_FLOW_SCALE * SATURATION_FLOW + 0.02
}

function websterDelay(C, g, q, s = SATURATION_FLOW) {
  if (g <= 0 || C <= 0) return Infinity
  const capacity = s * (g / C)
  const x = capacity > 0 ? q / capacity : 1.5
  const xCalc = Math.min(x, 0.95)
  const uniformDelay = (C * Math.pow(1 - g / C, 2)) / (2 * (1 - xCalc * (g / C)))
  const randomDelay = q > 0 ? Math.pow(xCalc, 2) / (2 * q * (1 - xCalc)) : 0
  if (x > 1.0) {
    return uniformDelay + randomDelay + (x - 1.0) * C * 2.0
  }
  return uniformDelay + randomDelay
}

function simulatePlan(plan, scores) {
  let totalWeighted = 0
  let totalFlow = 0
  const results = plan.phases.map(p => {
    const score = scores[p.name] ?? 0
    const q = arrivalFlow(score)
    const d = websterDelay(plan.cycleLength, p.green, q)
    totalWeighted += d * q
    totalFlow += q
    const capacity = SATURATION_FLOW * (p.green / plan.cycleLength)
    return { approach: p.name, green: p.green, q, x: capacity > 0 ? Math.min(q / capacity, 1.5) : 1.5, delay: d }
  })
  return { results, avgDelay: totalFlow > 0 ? totalWeighted / totalFlow : 0 }
}

const DEFAULT_APPROACHES = [
  { name: 'North (Hosur Rd)', score: 68 },
  { name: 'South (Hosur Rd)', score: 52 },
  { name: 'East (ORR)', score: 74 },
  { name: 'West (ORR)', score: 45 },
]

const PRESETS = {
  'Silk Board (skewed, real-world-like)': [
    { name: 'North (Hosur Rd)', score: 68 }, { name: 'South (Hosur Rd)', score: 52 },
    { name: 'East (ORR)', score: 74 }, { name: 'West (ORR)', score: 45 },
  ],
  'Balanced 4-way (low gain expected)': [
    { name: 'North', score: 48 }, { name: 'South', score: 50 }, { name: 'East', score: 47 }, { name: 'West', score: 51 },
  ],
  'Heavily skewed (high gain expected)': [
    { name: 'Main Arterial', score: 88 }, { name: 'Side St A', score: 18 },
    { name: 'Side St B', score: 12 }, { name: 'Side St C', score: 15 },
  ],
  'Two-phase junction': [
    { name: 'Main Road', score: 70 }, { name: 'Cross Road', score: 28 },
  ],
}

export default function SignalLab() {
  const [junctionName, setJunctionName] = useState('SilkBoardJunc')
  const [approaches, setApproaches] = useState(DEFAULT_APPROACHES)

  const scores = useMemo(() => Object.fromEntries(approaches.map(a => [a.name, a.score])), [approaches])

  const baseline = useMemo(() => naivePlan(scores), [scores])
  const optimized = useMemo(() => recommendPlan(scores), [scores])
  const baselineSim = useMemo(() => simulatePlan(baseline, scores), [baseline, scores])
  const optimizedSim = useMemo(() => simulatePlan(optimized, scores), [optimized, scores])

  const reductionPct = baselineSim.avgDelay > 0
    ? ((baselineSim.avgDelay - optimizedSim.avgDelay) / baselineSim.avgDelay) * 100
    : 0

  const chartData = approaches.map((a, i) => ({
    name: a.name.length > 14 ? a.name.slice(0, 13) + '…' : a.name,
    baseline: Math.round(baselineSim.results[i]?.delay ?? 0),
    optimized: Math.round(optimizedSim.results[i]?.delay ?? 0),
  }))

  function updateScore(i, val) {
    setApproaches(prev => prev.map((a, idx) => idx === i ? { ...a, score: Number(val) } : a))
  }

  function applyPreset(name) {
    setApproaches(PRESETS[name])
  }

  return (
    <div>
      <div className="panel section-gap">
        <div className="panel-header">
          <span className="panel-title">Signal Timing Recommendation Engine</span>
          <span className="eyebrow mono">WEBSTER'S METHOD (1958)</span>
        </div>
        <div className="panel-body">
          <p style={{ fontSize: 13, color: 'var(--text-secondary)', lineHeight: 1.6, marginTop: 0, maxWidth: 760 }}>
            Adjust each approach's congestion risk score (fed from the Impact Prediction Layer) and watch the
            recommended green-split + cycle length update live, alongside a simulated delay-per-vehicle comparison
            against a naive fixed 120s equal-split baseline. Demand per approach is a documented proxy derived from
            congestion risk, not a measured vehicle count — see the Model Card for why.
          </p>

          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 24 }}>
            {Object.keys(PRESETS).map(name => (
              <button key={name} className="btn" style={{ fontSize: 12 }} onClick={() => applyPreset(name)}>{name}</button>
            ))}
          </div>

          <div className="grid-2">
            <div>
              <div className="eyebrow" style={{ marginBottom: 12 }}>APPROACH CONGESTION RISK INPUT</div>
              {approaches.map((a, i) => (
                <div key={a.name} style={{ marginBottom: 16 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12.5, marginBottom: 6 }}>
                    <span style={{ color: 'var(--text-secondary)' }}>{a.name}</span>
                    <span className="mono" style={{ color: 'var(--text-primary)', fontWeight: 600 }}>{a.score}</span>
                  </div>
                  <input
                    type="range" min={0} max={100} value={a.score}
                    onChange={e => updateScore(i, e.target.value)}
                    style={{ width: '100%', accentColor: 'var(--accent)' }}
                  />
                </div>
              ))}
            </div>

            <div>
              <div className="eyebrow" style={{ marginBottom: 12 }}>RECOMMENDED SIGNAL PLAN</div>
              <DetailRow label="Cycle Length" value={`${optimized.cycleLength.toFixed(1)}s`} />
              <DetailRow label="Total Lost Time" value={`${optimized.lostTime}s`} />
              {optimized.phases.map(p => (
                <DetailRow key={p.name} label={`${p.name} green`} value={`${p.green.toFixed(1)}s`} />
              ))}
            </div>
          </div>
        </div>
      </div>

      <div className="grid-2">
        <div className="panel">
          <div className="panel-header">
            <span className="panel-title">Simulated Delay Comparison</span>
          </div>
          <div className="panel-body" style={{ height: 260 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 4, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="2 4" stroke="var(--border-hairline)" vertical={false} />
                <XAxis dataKey="name" tick={{ fill: 'var(--text-secondary)', fontSize: 10.5, fontFamily: 'var(--font-mono)' }} axisLine={{ stroke: 'var(--border-strong)' }} tickLine={false} />
                <YAxis tick={{ fill: 'var(--text-secondary)', fontSize: 11, fontFamily: 'var(--font-mono)' }} axisLine={false} tickLine={false} label={{ value: 'sec/vehicle', angle: -90, position: 'insideLeft', fill: 'var(--text-muted)', fontSize: 11 }} />
                <Tooltip contentStyle={{ background: 'var(--bg-panel-raised)', border: '1px solid var(--border-strong)', fontFamily: 'var(--font-mono)', fontSize: 12 }} cursor={{ fill: 'var(--bg-panel-raised)' }} />
                <Legend wrapperStyle={{ fontSize: 11, fontFamily: 'var(--font-mono)' }} />
                <Bar dataKey="baseline" name="Baseline (equal split)" fill="var(--text-muted)" radius={[2, 2, 0, 0]} />
                <Bar dataKey="optimized" name="Optimized (Webster)" fill="var(--accent)" radius={[2, 2, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="panel">
          <div className="panel-header">
            <span className="panel-title">Verdict</span>
          </div>
          <div className="panel-body">
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 12, marginBottom: 16 }}>
              <span className="mono" style={{ fontSize: 36, fontWeight: 700, color: reductionPct > 0 ? 'var(--signal-low)' : 'var(--signal-high)' }}>
                {reductionPct > 0 ? '−' : '+'}{Math.abs(reductionPct).toFixed(1)}%
              </span>
              <span style={{ fontSize: 13, color: 'var(--text-secondary)' }}>avg delay / vehicle</span>
            </div>
            <DetailRow label="Baseline avg delay" value={`${baselineSim.avgDelay.toFixed(1)}s`} />
            <DetailRow label="Optimized avg delay" value={`${optimizedSim.avgDelay.toFixed(1)}s`} />
            <p style={{ fontSize: 12.5, color: 'var(--text-secondary)', lineHeight: 1.6, marginTop: 16 }}>
              {reductionPct < 0
                ? 'Demand is roughly balanced across approaches here — demand-weighted optimization offers little benefit over a well-tuned equal split. Recommend keeping the current plan.'
                : reductionPct < 10
                ? 'Modest improvement available — a low-risk, low-impact retiming.'
                : 'Demand is skewed enough that retiming is recommended — significant delay reduction available.'}
            </p>
          </div>
        </div>
      </div>
    </div>
  )
}

function DetailRow({ label, value }) {
  return (
    <div style={{ display: 'flex', justifyContent: 'space-between', padding: '8px 0', borderBottom: '1px solid var(--border-hairline)' }}>
      <span style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>{label}</span>
      <span className="mono" style={{ fontSize: 13, color: 'var(--text-primary)', fontWeight: 600 }}>{value}</span>
    </div>
  )
}
