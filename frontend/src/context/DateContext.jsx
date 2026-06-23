import React, { createContext, useContext, useMemo, useState } from 'react'
import incidents from '../data/incidents_snapshot.json'

const DateContext = createContext(null)

export function DateProvider({ children }) {
  // Derive all unique dates from the dataset, sorted ascending
  const availableDates = useMemo(() => {
    const seen = new Set()
    incidents.forEach(i => {
      if (i.start_datetime) seen.add(i.start_datetime.slice(0, 10))
    })
    return [...seen].sort()
  }, [])

  // Default to the most recent date
  const [selectedDate, setSelectedDate] = useState(
    availableDates[availableDates.length - 1] ?? null
  )

  // All incidents for the selected date
  const dateIncidents = useMemo(() => {
    if (!selectedDate) return []
    return incidents.filter(i => i.start_datetime?.startsWith(selectedDate))
  }, [selectedDate])

  return (
    <DateContext.Provider value={{ selectedDate, setSelectedDate, availableDates, dateIncidents, allIncidents: incidents }}>
      {children}
    </DateContext.Provider>
  )
}

export function useDateContext() {
  const ctx = useContext(DateContext)
  if (!ctx) throw new Error('useDateContext must be used within DateProvider')
  return ctx
}
