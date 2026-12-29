import { useEffect, useState } from 'react'

/** The time, not older than half a minute as long as something depends on it. */
export function useMinute(needed: boolean): Date {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    if (!needed) return
    const look = () => {
      setNow(new Date())
    }
    const timer = window.setInterval(look, 30_000)
    // Timers sleep with the computer and in pages behind others.
    document.addEventListener('visibilitychange', look)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', look)
    }
  }, [needed])
  return now
}
