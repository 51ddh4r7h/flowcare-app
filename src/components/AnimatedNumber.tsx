import { useEffect, useRef, useState } from 'react'

/**
 * A number that animates to its new value over 400ms (numbers shift as you drag Lab sliders).
 * Respects prefers-reduced-motion.
 */
export function AnimatedNumber({
  value,
  format = (v) => v.toFixed(2),
  className = 'num',
  duration = 400,
}: {
  value: number
  format?: (v: number) => string
  className?: string
  duration?: number
}) {
  const [shown, setShown] = useState(value)
  const fromRef = useRef(value)
  const rafRef = useRef<number | null>(null)

  useEffect(() => {
    const from = fromRef.current
    const to = value
    if (from === to) return
    const reduce =
      typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduce || duration <= 0) {
      fromRef.current = to
      setShown(to)
      return
    }
    const start = performance.now()
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration)
      const eased = 1 - Math.pow(1 - t, 3)
      const v = from + (to - from) * eased
      setShown(v)
      fromRef.current = v
      if (t < 1) rafRef.current = requestAnimationFrame(tick)
      else {
        fromRef.current = to
        setShown(to)
      }
    }
    rafRef.current = requestAnimationFrame(tick)
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current)
      fromRef.current = to
    }
  }, [value, duration])

  return <span className={className}>{format(shown)}</span>
}
