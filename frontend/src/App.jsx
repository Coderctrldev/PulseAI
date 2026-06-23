import React, { useState } from 'react'
import Sidebar from './components/Sidebar.jsx'
import TopBar from './components/TopBar.jsx'
import OverviewPanel from './components/OverviewPanel.jsx'
import IncidentFeed from './components/IncidentFeed.jsx'
import RiskMap from './components/RiskMap.jsx'
import SignalLab from './components/SignalLab.jsx'
import { DateProvider } from './context/DateContext.jsx'

import './styles/app.css'

const VIEWS = {
  overview: 'Overview',
  map: 'Risk Map',
  feed: 'Incident Feed',
  signal: 'Signal Lab',
}

export default function App() {
  const [view, setView] = useState('overview')

  return (
    // DateProvider wraps the entire shell so every panel reads the same date
    <DateProvider>
      <div className="app-shell">
        <Sidebar view={view} setView={setView} views={VIEWS} />
        <div className="app-main">
          <TopBar viewLabel={VIEWS[view]} />
          <div className="app-content">
            {view === 'overview' && <OverviewPanel />}
            {view === 'map'      && <RiskMap />}
            {view === 'feed'     && <IncidentFeed />}
            {view === 'signal'   && <SignalLab />}
          </div>
        </div>
      </div>
    </DateProvider>
  )
}

