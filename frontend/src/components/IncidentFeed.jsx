import React, { useMemo, useState } from 'react'
import RiskBadge from './RiskBadge.jsx'
import { useDateContext } from '../context/DateContext.jsx'

export default function IncidentFeed() {
  const [bandFilter, setBandFilter] = useState('All')
  const [search, setSearch]         = useState('')
  const [sortDesc, setSortDesc]     = useState(true)

  // dateIncidents is already filtered to the globally selected date
  const { dateIncidents, allIncidents, selectedDate } = useDateContext()

  const filtered = useMemo(() => {
    let rows = dateIncidents
    if (bandFilter !== 'All') rows = rows.filter(r => r.risk_band === bandFilter)
    if (search.trim()) {
      const q = search.toLowerCase()
      rows = rows.filter(r =>
        (r.spatial_key  || '').toLowerCase().includes(q) ||
        (r.event_cause  || '').toLowerCase().includes(q) ||
        (r.id           || '').toLowerCase().includes(q)
      )
    }
    rows = [...rows].sort((a, b) =>
      sortDesc
        ? b.congestion_risk_score - a.congestion_risk_score
        : a.congestion_risk_score - b.congestion_risk_score
    )
    return rows
  }, [dateIncidents, bandFilter, search, sortDesc])

  // Aggregate manpower & barricades for the current date
  const manpowerTotal   = useMemo(() => dateIncidents.reduce((s, i) => s + (i.manpower_count   ?? 0), 0), [dateIncidents])
  const barricadeTotal  = useMemo(() => dateIncidents.reduce((s, i) => s + (i.barricades_count ?? 0), 0), [dateIncidents])

  return (
    <div className="panel">
      {/* HEADER + FILTERS */}
      <div className="panel-header" style={{ flexWrap: 'wrap', gap: 12 }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <span className="panel-title">Incident Feed</span>
          <span style={{ fontSize: 11.5, fontFamily: 'var(--font-mono)', color: 'var(--text-muted)' }}>
            {selectedDate} · {manpowerTotal} personnel deployed · {barricadeTotal} barricades
          </span>
        </div>

        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <input
            placeholder="Search zone, cause, ID..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            style={inputStyle}
          />
          {['All', 'Low', 'Moderate', 'High', 'Severe'].map(b => (
            <button
              key={b}
              onClick={() => setBandFilter(b)}
              className="btn"
              style={{
                padding: '6px 12px',
                fontSize: 12,
                ...(bandFilter === b ? { borderColor: 'var(--accent)', background: 'var(--accent-dim)' } : {}),
              }}
            >
              {b}
            </button>
          ))}
        </div>
      </div>

      {/* TABLE */}
      <div style={{ maxHeight: 560, overflowY: 'auto' }}>
        <table>
          <thead>
            <tr style={{ position: 'sticky', top: 0, background: 'var(--bg-panel)', zIndex: 1 }}>
              <th>ID</th>
              <th>Zone</th>
              <th>Cause</th>
              <th onClick={() => setSortDesc(s => !s)} style={{ cursor: 'pointer' }}>
                Risk Score {sortDesc ? '↓' : '↑'}
              </th>
              <th>Band</th>
              <th>Pred. Duration</th>
              <th title="Personnel deployed at this incident">Manpower</th>
              <th title="Barricades deployed">Barricades</th>
              <th>Road Closure</th>
              <th>Priority</th>
            </tr>
          </thead>
          <tbody>
            {filtered.slice(0, 150).map(row => (
              <tr key={row.id}>
                <td style={{ fontFamily: 'var(--font-mono)', fontSize: 11 }}>{row.id}</td>
                <td style={{ color: 'var(--text-primary)' }}>{row.spatial_key}</td>
                <td style={{ fontFamily: 'var(--font-display)' }}>{row.event_cause.replace(/_/g, ' ')}</td>
                <td style={{ color: 'var(--text-primary)', fontWeight: 600 }}>
                  {row.congestion_risk_score.toFixed(1)}
                </td>
                <td><RiskBadge band={row.risk_band} /></td>
                <td>
                  {row.predicted_duration_minutes < 1000
                    ? `${row.predicted_duration_minutes.toFixed(0)} min`
                    : `${(row.predicted_duration_minutes / 60).toFixed(1)} hr`}
                </td>
                {/* Manpower data comes directly from incidents_snapshot.json */}
                <td style={{ color: 'var(--text-primary)', fontWeight: 600 }}>
                  {row.manpower_count ?? '—'}
                </td>
                <td style={{ color: 'var(--text-secondary)' }}>
                  {row.barricades_count ?? '—'}
                </td>
                <td>
                  {row.requires_road_closure_numeric === 1
                    ? <span style={{ color: 'var(--signal-high)', fontWeight: 600 }}>YES</span>
                    : <span style={{ color: 'var(--text-muted)' }}>No</span>}
                </td>
                <td style={{ fontFamily: 'var(--font-display)', fontSize: 11.5 }}>
                  {row.response_priority}
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        {filtered.length === 0 && (
          <div style={{ padding: 40, textAlign: 'center', color: 'var(--text-muted)' }}>
            No incidents match this filter.
          </div>
        )}
      </div>

      {/* FOOTER */}
      <div style={{
        padding: '10px 20px',
        borderTop: '1px solid var(--border-hairline)',
        fontSize: 11.5,
        color: 'var(--text-muted)',
        fontFamily: 'var(--font-mono)',
        display: 'flex',
        justifyContent: 'space-between',
      }}>
        <span>
          SHOWING {Math.min(filtered.length, 150)} OF {filtered.length} MATCHING · {dateIncidents.length} ON {selectedDate}
        </span>
        <span>
          {allIncidents.length} TOTAL IN DATASET
        </span>
      </div>
    </div>
  )
}

const inputStyle = {
  background: 'var(--bg-inset)',
  border: '1px solid var(--border-strong)',
  color: 'var(--text-primary)',
  padding: '6px 10px',
  fontSize: 12.5,
  fontFamily: 'var(--font-mono)',
  width: 200,
}
