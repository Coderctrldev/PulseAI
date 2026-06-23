import React, { useMemo } from 'react'
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell } from 'recharts'
import RiskBadge from './RiskBadge.jsx'
import { useDateContext } from '../context/DateContext.jsx'

const RISK_HEX = { Low: '#3DDC84', Moderate: '#FFB020', High: '#FF6B4A', Severe: '#E0294B' }

function getRiskBand(score) {
  if (score < 25) return 'Low'
  if (score < 50) return 'Moderate'
  if (score < 75) return 'High'
  return 'Severe'
}

function zoneRecommendations(riskBand) {
  switch (riskBand) {
    case 'Severe':   return 'Deploy Traffic Unit'
    case 'High':     return 'Prepare Diversion'
    case 'Moderate': return 'Increase Patrol'
    default:         return 'Routine Monitoring'
  }
}

export default function OverviewPanel() {
  // All panels now read the same date from context
  const { dateIncidents, selectedDate } = useDateContext()

  const riskDist = useMemo(() => {
    const counts = { Low: 0, Moderate: 0, High: 0, Severe: 0 }
    dateIncidents.forEach(i => { if (counts[i.risk_band] !== undefined) counts[i.risk_band]++ })
    return Object.entries(counts).map(([band, count]) => ({ band, count }))
  }, [dateIncidents])

  const causeDist = useMemo(() => {
    const counts = {}
    dateIncidents.forEach(i => { counts[i.event_cause] = (counts[i.event_cause] || 0) + 1 })
    return Object.entries(counts)
      .map(([cause, count]) => ({ cause: cause.replace(/_/g, ' '), count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 8)
  }, [dateIncidents])

  const topZones = useMemo(() => {
    const grouped = {}
    dateIncidents.forEach(i => {
      if (!grouped[i.spatial_key]) grouped[i.spatial_key] = { spatial_key: i.spatial_key, totalRisk: 0, count: 0 }
      grouped[i.spatial_key].totalRisk += i.congestion_risk_score
      grouped[i.spatial_key].count += 1
    })
    return Object.values(grouped)
      .map(z => ({
        spatial_key: z.spatial_key,
        mean_congestion_risk: z.totalRisk / z.count,
        active_incident_count: z.count,
      }))
      .sort((a, b) => b.mean_congestion_risk - a.mean_congestion_risk)
      .slice(0, 6)
  }, [dateIncidents])

  const activeIncidents  = dateIncidents.length
  const severeIncidents  = dateIncidents.filter(i => i.risk_band === 'Severe').length
  // JSON field is requires_road_closure_numeric (1/0), not a boolean
  const roadClosures     = dateIncidents.filter(i => i.requires_road_closure_numeric === 1).length
  const zonesUnderAlert  = topZones.filter(z => {
    const band = getRiskBand(z.mean_congestion_risk)
    return band === 'High' || band === 'Severe'
  }).length

  return (
    <div>
      <div style={{ marginBottom: 16, color: 'var(--text-muted)', fontSize: 13 }}>
        Operational Snapshot: {selectedDate}
      </div>

      {/* KPI CARDS */}
      <div className="grid-4 section-gap">
        <MetricCard label="Active Incidents"  value={activeIncidents}  sub="Across Bengaluru" />
        <MetricCard label="Severe Incidents"  value={severeIncidents}  sub="Immediate attention required" accent="var(--signal-high)" />
        <MetricCard label="Road Closures"     value={roadClosures}     sub="Diversion planning needed" />
        <MetricCard label="Zones Under Alert" value={zonesUnderAlert}  sub="High & Severe risk zones" />
      </div>

      {/* RISK ZONES + RECOMMENDATIONS */}
      <div className="grid-2 section-gap">
        <div className="panel">
          <div className="panel-header">
            <span className="panel-title">Highest-Risk Zones</span>
            <span className="eyebrow mono">PRIORITY AREAS</span>
          </div>
          <table>
            <thead>
              <tr>
                <th>Zone / Station</th>
                <th>Risk</th>
                <th>Incidents</th>
                <th>Band</th>
                <th>Recommendation</th>
              </tr>
            </thead>
            <tbody>
              {topZones.length === 0 ? (
                <tr><td colSpan={5} style={{ textAlign: 'center', color: 'var(--text-muted)', padding: 24 }}>No incidents on this date.</td></tr>
              ) : topZones.map(z => (
                <tr key={z.spatial_key}>
                  <td style={{ color: 'var(--text-primary)', fontFamily: 'var(--font-display)', fontWeight: 600 }}>
                    {z.spatial_key}
                  </td>
                  <td>{z.mean_congestion_risk.toFixed(1)}</td>
                  <td>{z.active_incident_count}</td>
                  <td><RiskBadge band={getRiskBand(z.mean_congestion_risk)} /></td>
                  <td>{zoneRecommendations(getRiskBand(z.mean_congestion_risk))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* ANALYTICS CHARTS */}
      <div className="grid-2 section-gap">
        <div className="panel">
          <div className="panel-header">
            <span className="panel-title">City Risk Snapshot</span>
            <span className="eyebrow mono">{dateIncidents.length} INCIDENTS</span>
          </div>
          <div className="panel-body" style={{ height: 220 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={riskDist} margin={{ top: 4, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="2 4" stroke="var(--border-hairline)" vertical={false} />
                <XAxis dataKey="band" tick={{ fill: 'var(--text-secondary)', fontSize: 12, fontFamily: 'var(--font-mono)' }} axisLine={{ stroke: 'var(--border-strong)' }} tickLine={false} />
                <YAxis tick={{ fill: 'var(--text-secondary)', fontSize: 11, fontFamily: 'var(--font-mono)' }} axisLine={false} tickLine={false} />
                <Tooltip />
                <Bar dataKey="count" radius={[2, 2, 0, 0]}>
                  {riskDist.map((d, i) => <Cell key={i} fill={RISK_HEX[d.band]} />)}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="panel">
          <div className="panel-header">
            <span className="panel-title">Top Incident Causes</span>
            <span className="eyebrow mono">TOP 8</span>
          </div>
          <div className="panel-body" style={{ height: 220 }}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={causeDist} layout="vertical" margin={{ top: 4, right: 16, left: 8, bottom: 0 }}>
                <CartesianGrid strokeDasharray="2 4" stroke="var(--border-hairline)" horizontal={false} />
                <XAxis type="number" tick={{ fill: 'var(--text-secondary)', fontSize: 12, fontFamily: 'var(--font-mono)' }} axisLine={false} tickLine={false} />
                <YAxis dataKey="cause" type="category" width={140} tick={{ fill: 'var(--text-secondary)', fontSize: 13, fontFamily: 'var(--font-display)' }} axisLine={false} tickLine={false} />
                <Tooltip />
                <Bar dataKey="count" fill="var(--accent)" radius={[0, 2, 2, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  )
}

function MetricCard({ label, value, sub, accent }) {
  return (
    <div className="panel" style={{ padding: '20px 20px 18px' }}>
      <div className="eyebrow" style={{ marginBottom: 10 }}>{label}</div>
      <div className="mono" style={{ fontSize: 32, fontWeight: 700, color: accent || 'var(--text-primary)', lineHeight: 1 }}>
        {value}
      </div>
      <div style={{ fontSize: 12.5, color: 'var(--text-muted)', marginTop: 8 }}>{sub}</div>
    </div>
  )
}
