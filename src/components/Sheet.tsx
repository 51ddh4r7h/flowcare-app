import { useCallback, useEffect, useId, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react'

/**
 * Bottom sheet: full-bleed, square top, closes on backdrop tap, Escape, swipe-down and back.
 *
 * mode = 'route': the sheet is a route (for example /weeks/7); closing navigates away.
 * mode = 'push':  the sheet is local state; opening pushes a history entry so the phone's
 *                 back gesture closes it, and closing steps back through that entry.
 *
 * History handling is StrictMode-safe: the effect never calls history.back() in cleanup, and a
 * remount reuses an entry this sheet already pushed.
 */
export function Sheet({
  label,
  onClose,
  mode = 'push',
  children,
  hideClose = false,
}: {
  label: string
  onClose: () => void
  mode?: 'route' | 'push'
  children: ReactNode
  hideClose?: boolean
}) {
  const sheetRef = useRef<HTMLDivElement>(null)
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose
  const sheetId = useId()
  const [dragY, setDragY] = useState(0)
  const drag = useRef<{ id: number; startY: number; startT: number; dy: number } | null>(null)

  const requestClose = useCallback(() => {
    if (mode === 'push' && (window.history.state as { fcSheet?: string } | null)?.fcSheet) {
      window.history.back()
      return
    }
    onCloseRef.current()
  }, [mode])

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    sheetRef.current?.focus({ preventScroll: true })
    const bodyOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'

    let onPop: (() => void) | null = null
    if (mode === 'push') {
      const current = window.history.state as { fcSheet?: string } | null
      if (!current?.fcSheet) {
        window.history.pushState({ ...(current ?? {}), fcSheet: sheetId }, '')
      }
      onPop = () => {
        onCloseRef.current()
      }
      window.addEventListener('popstate', onPop)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        requestClose()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      if (onPop) window.removeEventListener('popstate', onPop)
      document.body.style.overflow = bodyOverflow
      previous?.focus?.({ preventScroll: true })
    }
  }, [mode, requestClose, sheetId])

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    drag.current = { id: e.pointerId, startY: e.clientY, startT: performance.now(), dy: 0 }
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current
    if (!d || d.id !== e.pointerId) return
    d.dy = Math.max(0, e.clientY - d.startY)
    setDragY(d.dy)
  }
  const endDrag = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current
    if (!d || d.id !== e.pointerId) return
    drag.current = null
    const elapsed = Math.max(1, performance.now() - d.startT)
    const velocity = d.dy / elapsed
    if (d.dy > 90 || (d.dy > 36 && velocity > 0.5)) requestClose()
    setDragY(0)
  }

  return (
    <div
      className="sheet-backdrop no-print"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) requestClose()
      }}
    >
      <div
        ref={sheetRef}
        className="sheet"
        role="dialog"
        aria-modal="true"
        aria-label={label}
        tabIndex={-1}
        style={dragY ? { transform: `translateY(${dragY}px)`, transition: 'none', animation: 'none' } : undefined}
      >
        <div
          className="sheet-grip"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          aria-hidden="true"
        >
          <span />
        </div>
        {!hideClose ? (
          <div className="row-between" style={{ marginBottom: 4 }}>
            <span className="kicker">{label}</span>
            <button type="button" className="sheet-close" onClick={requestClose} aria-label="Close">
              ×
            </button>
          </div>
        ) : null}
        {children}
      </div>
    </div>
  )
}
