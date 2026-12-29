import { useEffect, useState } from 'react'

/** Now, and again when a new day begins. */
export function useToday(): Date {
  const [today, setToday] = useState(() => new Date())
  useEffect(() => {
    const midnight = new Date(today)
    midnight.setHours(24, 0, 0, 0)
    const look = () => {
      if (Date.now() >= midnight.getTime()) setToday(new Date())
    }
    // A computer that slept through midnight wakes with a late timer, so looking counts as well.
    const timer = window.setTimeout(look, midnight.getTime() - Date.now() + 1000)
    document.addEventListener('visibilitychange', look)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', look)
    }
  }, [today])
  return today
}
