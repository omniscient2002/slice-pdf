import { useState, useEffect } from 'react'

/**
 * Returns true if the user prefers reduced motion OR the device appears to be
 * low-end (< 4 GB RAM). Used to disable spring animations and use simple fades.
 */
export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false)

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    const prefers = mq.matches
    const lowMemory = typeof navigator !== 'undefined' && 'deviceMemory' in navigator && (navigator as any).deviceMemory < 4
    setReduced(prefers || lowMemory)
    const handler = (e: MediaQueryListEvent) => setReduced(e.matches || lowMemory)
    mq.addEventListener('change', handler)
    return () => mq.removeEventListener('change', handler)
  }, [])

  return reduced
}
