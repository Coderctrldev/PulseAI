import React from 'react'

const ICONS = {
  overview: '◧',
  map: '◎',
  feed: '☰',
  signal: '◐',
  model: '▦',
}

export default function Sidebar({ view, setView, views }) {
  return (
    <aside style={styles.sidebar}>
      <div style={styles.brand}>
        <div style={styles.brandMark}>
          <span style={styles.brandDot} className="pulse" />
        </div>
        <div style={styles.brandText}>
          <div style={styles.brandTitle}>TRAFFIC<br/>COMMAND</div>
          <div style={styles.brandSub}>BENGALURU</div>
        </div>
      </div>

      <nav style={styles.nav}>
        {Object.entries(views).map(([key, label]) => (
          <button
            key={key}
            onClick={() => setView(key)}
            style={{
              ...styles.navItem,
              ...(view === key ? styles.navItemActive : {}),
            }}
          >
            <span style={styles.navIcon}>{ICONS[key]}</span>
            <span style={styles.navLabel}>{label}</span>
          </button>
        ))}
      </nav>

      
    </aside>
  )
}

const styles = {
  sidebar: {
    background: 'var(--bg-panel)',
    borderRight: '1px solid var(--border-hairline)',
    display: 'flex',
    flexDirection: 'column',
    padding: '20px 0',
  },
  brand: {
    display: 'flex',
    alignItems: 'center',
    gap: 10,
    padding: '0 20px 24px',
    borderBottom: '1px solid var(--border-hairline)',
    marginBottom: 16,
  },
  brandMark: {
    width: 28,
    height: 28,
    border: '1px solid var(--signal-moderate)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  brandDot: {
    width: 8,
    height: 8,
    borderRadius: '50%',
    background: 'var(--signal-moderate)',
  },
  brandText: { lineHeight: 1.2 },
  brandTitle: {
    fontFamily: 'var(--font-mono)',
    fontSize: 11,
    fontWeight: 700,
    letterSpacing: '0.04em',
    color: 'var(--text-primary)',
  },
  brandSub: {
    fontFamily: 'var(--font-mono)',
    fontSize: 9,
    letterSpacing: '0.1em',
    color: 'var(--text-muted)',
    marginTop: 2,
  },
  nav: {
    display: 'flex',
    flexDirection: 'column',
    gap: 2,
    padding: '0 12px',
    flex: 1,
  },
  navItem: {
    display: 'flex',
    alignItems: 'center',
    gap: 10,
    padding: '10px 12px',
    background: 'transparent',
    border: 'none',
    borderLeft: '2px solid transparent',
    color: 'var(--text-secondary)',
    fontSize: 13,
    fontWeight: 600,
    textAlign: 'left',
    width: '100%',
  },
  navItemActive: {
    background: 'var(--bg-panel-raised)',
    borderLeft: '2px solid var(--accent)',
    color: 'var(--text-primary)',
  },
  navIcon: {
    fontFamily: 'var(--font-mono)',
    fontSize: 14,
    width: 16,
    textAlign: 'center',
    flexShrink: 0,
  },
  navLabel: {
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
  },
  footer: {
    padding: '16px 20px 0',
    borderTop: '1px solid var(--border-hairline)',
    marginTop: 16,
  },
  footerLine: {
    fontFamily: 'var(--font-mono)',
    fontSize: 9,
    color: 'var(--text-muted)',
    letterSpacing: '0.04em',
    lineHeight: 1.6,
  },
}
