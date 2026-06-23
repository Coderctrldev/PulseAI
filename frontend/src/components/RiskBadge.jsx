import React from 'react'

const CLASS_MAP = {
  Low: 'badge badge-low',
  Moderate: 'badge badge-moderate',
  High: 'badge badge-high',
  Severe: 'badge badge-severe',
}

export default function RiskBadge({ band }) {
  return (
    <span className={CLASS_MAP[band] || 'badge'}>
      <span className="dot" />
      {band}
    </span>
  )
}
