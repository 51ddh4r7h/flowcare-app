import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { CONFIG_BOUNDS, DEMO_CONFIG, type DriftConfig } from '~/lib/config'

/* ---------------------------------- Theme ---------------------------------- */

export type ThemeChoice = 'system' | 'light' | 'night'

const THEME_COOKIE = 'fc_theme'
const LAB_CONFIG_KEY = 'fc_lab_config'
const THEME_COLOR: Record<'light' | 'night', string> = { light: '#E9E8E3', night: '#10122E' }

export function readThemeCookie(): ThemeChoice {
  if (typeof document === 'undefined') return 'system'
  const m = document.cookie.match(/(?:^|;\s*)fc_theme=(system|light|night)/)
  return (m?.[1] as ThemeChoice | undefined) ?? 'system'
}

function effectiveTheme(choice: ThemeChoice): 'light' | 'night' {
  if (choice !== 'system') return choice
  if (typeof window === 'undefined') return 'light'
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'night' : 'light'
}

function applyTheme(choice: ThemeChoice) {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  if (choice === 'system') root.removeAttribute('data-theme')
  else root.setAttribute('data-theme', choice)
  const meta = document.getElementById('fc-theme-color')
  if (meta) meta.setAttribute('content', THEME_COLOR[effectiveTheme(choice)])
}

/* -------------------------------- Lab config ------------------------------- */

function sanitizeConfig(raw: unknown): Partial<DriftConfig> {
  if (!raw || typeof raw !== 'object') return {}
  const r = raw as Record<string, unknown>
  const out: Partial<DriftConfig> = {}
  const num = (key: keyof typeof CONFIG_BOUNDS) => {
    const v = r[key]
    if (typeof v !== 'number' || !Number.isFinite(v)) return
    const b = CONFIG_BOUNDS[key]
    const clamped = Math.min(b.max, Math.max(b.min, v))
    // snap floats to the slider step
    const snapped = Math.round(clamped / b.step) * b.step
    ;(out as Record<string, number>)[key] = Math.round(snapped * 100) / 100
  }
  num('driftLow')
  num('driftHigh')
  num('sustainedWeeks')
  num('baselineWeeks')
  num('priorStrength')
  if (typeof r.examGuard === 'boolean') out.examGuard = r.examGuard
  return out
}

/* --------------------------------- Context --------------------------------- */

type AppContextValue = {
  config: DriftConfig
  setConfig: (patch: Partial<DriftConfig>) => void
  resetConfig: () => void
  isDefaultConfig: boolean
  theme: ThemeChoice
  setTheme: (t: ThemeChoice) => void
  toast: (message: string) => void
}

const AppContext = createContext<AppContextValue | null>(null)

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext)
  if (!ctx) throw new Error('useApp must be used inside AppProviders')
  return ctx
}

export function AppProviders({ children }: { children: ReactNode }) {
  const [overrides, setOverrides] = useState<Partial<DriftConfig>>({})
  const [theme, setThemeState] = useState<ThemeChoice>('system')
  const [toastMessage, setToastMessage] = useState<string | null>(null)
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Load saved Lab values and theme choice after hydration (SSR renders the defaults).
  useEffect(() => {
    setThemeState(readThemeCookie())
    try {
      const stored = window.localStorage.getItem(LAB_CONFIG_KEY)
      if (stored) setOverrides(sanitizeConfig(JSON.parse(stored)))
    } catch {
      /* ignore unreadable storage */
    }
  }, [])

  // Keep the browser theme-color in step with the system preference.
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const onChange = () => applyTheme(theme)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [theme])

  const setTheme = useCallback((next: ThemeChoice) => {
    setThemeState(next)
    document.cookie = `${THEME_COOKIE}=${next}; path=/; max-age=${60 * 60 * 24 * 365}; samesite=lax`
    applyTheme(next)
  }, [])

  const persist = useCallback((next: Partial<DriftConfig>) => {
    setOverrides(next)
    try {
      if (Object.keys(next).length === 0) window.localStorage.removeItem(LAB_CONFIG_KEY)
      else window.localStorage.setItem(LAB_CONFIG_KEY, JSON.stringify(next))
    } catch {
      /* storage may be unavailable */
    }
  }, [])

  const setConfig = useCallback((patch: Partial<DriftConfig>) => {
    setOverrides((prev) => {
      const next = { ...prev, ...patch }
      try {
        window.localStorage.setItem(LAB_CONFIG_KEY, JSON.stringify(next))
      } catch {
        /* ignore */
      }
      return next
    })
  }, [])

  const resetConfig = useCallback(() => persist({}), [persist])

  const toast = useCallback((message: string) => {
    setToastMessage(message)
    if (toastTimer.current) clearTimeout(toastTimer.current)
    toastTimer.current = setTimeout(() => setToastMessage(null), 3200)
  }, [])

  useEffect(() => {
    return () => {
      if (toastTimer.current) clearTimeout(toastTimer.current)
    }
  }, [])

  const config = useMemo<DriftConfig>(() => ({ ...DEMO_CONFIG, ...overrides }), [overrides])
  const isDefaultConfig = useMemo(
    () => (Object.keys(DEMO_CONFIG) as Array<keyof DriftConfig>).every((k) => config[k] === DEMO_CONFIG[k]),
    [config],
  )

  const value = useMemo<AppContextValue>(
    () => ({ config, setConfig, resetConfig, isDefaultConfig, theme, setTheme, toast }),
    [config, setConfig, resetConfig, isDefaultConfig, theme, setTheme, toast],
  )

  return (
    <AppContext.Provider value={value}>
      {children}
      {toastMessage ? (
        <div className="toast no-print" role="status" aria-live="polite">
          {toastMessage}
        </div>
      ) : null}
    </AppContext.Provider>
  )
}
