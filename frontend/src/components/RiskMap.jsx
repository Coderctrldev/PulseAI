import React, { useMemo, useState } from 'react'
import RiskBadge from './RiskBadge.jsx'
import { useDateContext } from '../context/DateContext.jsx'
import {
  MapContainer,
  TileLayer,
  CircleMarker,
  Popup,
} from 'react-leaflet'
import 'leaflet/dist/leaflet.css'

const RISK_HEX = { Low: '#3DDC84', Moderate: '#FFB020', High: '#FF6B4A', Severe: '#E0294B' }

function getRiskBand(score) {
  if (score < 25) return 'Low'
  if (score < 50) return 'Moderate'
  if (score < 75) return 'High'
  return 'Severe'
}

export default function RiskMap() {
  const [selected, setSelected] = useState(null)
  // Use the globally selected date's incidents
  const { dateIncidents, selectedDate } = useDateContext()

  // Build per-zone summaries from the date-filtered incidents
  const topZones = useMemo(() => {
    const grouped = {}
    dateIncidents.forEach(i => {
      if (!i.latitude || !i.longitude) return
      if (!grouped[i.spatial_key]) {
        grouped[i.spatial_key] = {
          spatial_key: i.spatial_key,
          lat: i.latitude,
          lon: i.longitude,
          totalRisk: 0,
          maxRisk: 0,
          totalDuration: 0,
          count: 0,
        }
      }
      const z = grouped[i.spatial_key]
      z.totalRisk    += i.congestion_risk_score
      z.maxRisk       = Math.max(z.maxRisk, i.congestion_risk_score)
      z.totalDuration += i.predicted_duration_minutes ?? 0
      z.count         += 1
    })
    return Object.values(grouped)
      .map(z => ({
        spatial_key:              z.spatial_key,
        lat:                      z.lat,
        lon:                      z.lon,
        mean_congestion_risk:     z.totalRisk / z.count,
        max_congestion_risk:      z.maxRisk,
        mean_predicted_duration:  z.totalDuration / z.count,
        active_incident_count:    z.count,
        risk_band:                getRiskBand(z.totalRisk / z.count),
      }))
      .sort((a, b) => b.mean_congestion_risk - a.mean_congestion_risk)
      .slice(0, 15)
  }, [dateIncidents])

  return (
    <div className="grid-2" style={{ gridTemplateColumns: '1fr 320px', alignItems: 'start' }}>
      <div className="panel">
        <div className="panel-header">
          <span className="panel-title">Zone Risk Map</span>
          <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
            {/* Date badge so the map view is self-labelling */}
            <span style={{ fontFamily: 'var(--font-mono)', fontSize: 11, color: 'var(--text-muted)' }}>
              {selectedDate}
            </span>
            {Object.entries(RISK_HEX).map(([band, color]) => (
              <div key={band} style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 11, fontFamily: 'var(--font-mono)', color: 'var(--text-secondary)' }}>
                <span style={{ width: 7, height: 7, borderRadius: '50%', background: color, display: 'inline-block' }} />
                {band}
              </div>
            ))}
          </div>
        </div>

        <div className="panel-body" style={{ padding: 0 }}>
          <MapContainer center={[12.9716, 77.5946]} zoom={11} style={{ height: '640px', width: '100%' }}>
            <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
            {topZones.map(zone => (
              <CircleMarker
                key={zone.spatial_key}
                center={[zone.lat, zone.lon]}
                radius={5 + Math.sqrt(zone.active_incident_count)}
                pathOptions={{
                  color:       RISK_HEX[zone.risk_band],
                  fillColor:   RISK_HEX[zone.risk_band],
                  fillOpacity: 0.4,
                }}
                eventHandlers={{ click: () => setSelected(zone) }}
              >
                <Popup>
                  <strong>{zone.spatial_key}</strong><br />
                  Risk Band: {zone.risk_band}<br />
                  Active Incidents: {zone.active_incident_count}<br />
                  Recommendation:{' '}
                  {zone.mean_congestion_risk > 75
                    ? 'Deploy Personnel'
                    : zone.mean_congestion_risk > 50
                    ? 'Prepare Diversion'
                    : 'Monitor'}
                </Popup>
              </CircleMarker>
            ))}
          </MapContainer>
        </div>

        <div style={{ padding: '10px 20px', borderTop: '1px solid var(--border-hairline)', fontSize: 11, color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
          BUBBLE SIZE = INCIDENT COUNT · COLOR = MEAN CONGESTION RISK · CLICK A ZONE FOR DETAIL · {topZones.length} ZONES SHOWN
        </div>
      </div>

      <div className="panel">
        <div className="panel-header">
          <span className="panel-title">Zone Detail</span>
        </div>
        <div className="panel-body">
          {!selected
            ? <div style={{ color: 'var(--text-muted)', fontSize: 13 }}>Select a zone on the map to see its incident breakdown.</div>
            : <ZoneDetail zone={selected} incidents={dateIncidents} />
          }
        </div>
      </div>
    </div>
  )
}

function ZoneDetail({ zone, incidents }) {
  const zoneIncidents = incidents.filter(i => i.spatial_key === zone.spatial_key)
  const manpowerTotal = zoneIncidents.reduce((s, i) => s + (i.manpower_count ?? 0), 0)

  return (
    <div>
      <div style={{ fontSize: 18, fontWeight: 700, marginBottom: 4 }}>{zone.spatial_key}</div>
      <div style={{ marginBottom: 16 }}><RiskBadge band={zone.risk_band} /></div>

      <DetailRow label="Mean Congestion Risk"   value={zone.mean_congestion_risk.toFixed(1)} />
      <DetailRow label="Max Congestion Risk"    value={zone.max_congestion_risk.toFixed(1)} />
      <DetailRow label="Active Incidents"        value={zone.active_incident_count} />
      <DetailRow label="Mean Predicted Duration" value={`${(zone.mean_predicted_duration / 60).toFixed(1)} hr`} />
      <DetailRow label="Total Manpower Deployed" value={manpowerTotal} />

      {zoneIncidents.length > 0 && (
        <>
          <div className="eyebrow" style={{ marginTop: 20, marginBottom: 8 }}>SAMPLE INCIDENTS</div>
          {zoneIncidents.slice(0, 4).map(i => (
            <div key={i.id} style={{ display: 'flex', justifyContent: 'space-between', padding: '6px 0', borderBottom: '1px solid var(--border-hairline)', fontSize: 12 }}>
              <span style={{ fontFamily: 'var(--font-display)', color: 'var(--text-secondary)' }}>
                {i.event_cause.replace(/_/g, ' ')}
              </span>
              <span className="mono" style={{ color: 'var(--text-primary)' }}>
                {i.congestion_risk_score.toFixed(1)}
              </span>
            </div>
          ))}
        </>
      )}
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
