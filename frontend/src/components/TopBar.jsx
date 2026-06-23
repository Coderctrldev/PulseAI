import React, { useEffect, useState } from 'react'
import summary from '../data/dashboard_summary.json'
import { useDateContext } from '../context/DateContext.jsx'

export default function TopBar({ viewLabel }) {
  const [now, setNow] = useState(new Date())
  const { selectedDate, setSelectedDate, availableDates } = useDateContext()

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(t)
  }, [])

  const timeStr = now.toLocaleTimeString('en-IN', { hour12: false })
  const dateStr = now.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })

  return (
    <header style={styles.bar}>
      <div style={styles.left}>
        <span className="eyebrow">VIEW</span>
        <h1 style={styles.title}>{viewLabel}</h1>
      </div>

      <div style={styles.right}>
        {/* Global date selector — controls all panels simultaneously */}
        <div style={styles.datePicker}>
          <span className="eyebrow" style={{ marginRight: 8, color: 'var(--text-muted)' }}>DATA DATE</span>
          <select
            value={selectedDate ?? ''}
            onChange={e => setSelectedDate(e.target.value)}
            style={styles.select}
          >
            {availableDates.map(d => (
              <option key={d} value={d}>{d}</option>
            ))}
          </select>
        </div>

        <div style={styles.divider} />

        <div style={styles.stat}>
          <span className="dot pulse" style={{ color: 'var(--signal-low)' }} />
          <span style={styles.statLabel}>{summary.zones_covered} zones live</span>
        </div>

        <div style={styles.divider} />

        <div className="mono" style={styles.clock}>
          {dateStr} · {timeStr} IST
        </div>
      </div>
    </header>
  )
}

const styles = {
  bar: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '18px 32px',
    borderBottom: '1px solid var(--border-hairline)',
    background: 'var(--bg-panel)',
  },
  left: { display: 'flex', flexDirection: 'column', gap: 2 },
  title: { fontSize: 20, fontWeight: 800, margin: 0, letterSpacing: '-0.01em' },
  right: { display: 'flex', alignItems: 'center', gap: 16 },
  datePicker: { display: 'flex', alignItems: 'center' },
  select: {
    background: 'var(--bg-inset)',
    border: '1px solid var(--border-strong)',
    color: 'var(--text-primary)',
    padding: '5px 10px',
    fontSize: 12,
    fontFamily: 'var(--font-mono)',
    cursor: 'pointer',
  },
  stat: { display: 'flex', alignItems: 'center', gap: 8 },
  statLabel: { fontFamily: 'var(--font-mono)', fontSize: 12, color: 'var(--text-secondary)' },
  divider: { width: 1, height: 16, background: 'var(--border-strong)' },
  clock: { fontSize: 12.5, color: 'var(--text-secondary)' },
}
