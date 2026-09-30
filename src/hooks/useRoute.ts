import { useEffect, useMemo } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { routeByPath, type SeoRoute } from '../seo/routes'
import type { ToolId } from '../types'
import { bindNavigate } from '../router'

/**
 * The current route, derived from the URL.
 *
 * The store used to hold `activeTool` and `activePath` alongside a hand-rolled
 * `pushState`. That gave two sources of truth — the address bar and the store —
 * which then disagreed, and the symptoms were all scroll- and
 * layout-position-shaped rather than obviously routing-shaped.
 */
export function useRoute(): SeoRoute {
  const { pathname } = useLocation()
  return useMemo(() => routeByPath(pathname), [pathname])
}

export function useActiveTool(): ToolId {
  return useRoute().tool
}

/**
 * Hands this component's `navigate` to the store-backed helpers in src/router.ts.
 *
 * Must render inside the router. Returns the same function so callers can use
 * it directly instead of also importing the bridge.
 */
export function useRouterBridge(): (to: string, options?: { replace?: boolean }) => void {
  const navigate = useNavigate()
  useEffect(() => {
    bindNavigate((to, options) => navigate(to, options))
  }, [navigate])
  return navigate
}

/**
 * Starts every route at the top.
 *
 * Keyed on the location key rather than the pathname, because the key changes
 * on every navigation — including one that replaces the entry — while the
 * pathname does not. That is what makes an in-page view change (the flow
 * builder swapping between its list and its canvas) reset the scroll even
 * though the URL never moved.
 *
 * Skipped on mount: on a fresh load or a reload, restoring the reader's
 * position is what they asked for by reloading.
 */
export function useScrollReset(): void {
  const { key } = useLocation()
  useEffect(() => {
    // 'default' is the key the first location gets, so mount is identifiable
    // without a ref that would also swallow the first real navigation.
    if (key === 'default') return
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' })
  }, [key])
}

/**
 * Resets the scroll when a view swaps its own internal mode.
 *
 * Some transitions change nothing about the URL — /flows moving between its
 * list, builder and run screens is component state, not navigation. No router
 * can see those, so the view that owns the transition has to say so.
 */
export function useScrollResetOn(dependency: unknown): void {
  const first = useMemo(() => ({ current: true }), [])
  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' })
  }, [dependency])
}
