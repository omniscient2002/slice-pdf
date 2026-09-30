import { pathForTool } from './seo/routes'
import type { ToolId } from './types'

/**
 * A bridge to the router for code that cannot use hooks.
 *
 * The workspace reset actions (`setTool`, and carrying a result into another
 * tool) live in the store, but where to navigate is now the router's business
 * rather than the store's. Hooks cannot be called from the store, so a
 * component inside the router hands its `navigate` function over once on mount.
 *
 * The alternative — leaving the store writing the path itself — is what this
 * replaced: routing state in a store that no router agrees with is how you end
 * up with two sources of truth and a scroll position nobody can explain.
 */

type Navigate = (to: string, options?: { replace?: boolean }) => void

let navigateFn: Navigate | null = null

/** Called once by `RouterBridge`, which must render inside the router. */
export function bindNavigate(fn: Navigate): void {
  navigateFn = fn
}

/**
 * Navigates if the router is mounted. Falling back to a full page load keeps
 * non-browser callers (tests, the Android share handler) working instead of
 * silently doing nothing when there is no router above them.
 */
export function navigateTo(to: string, options?: { replace?: boolean }): void {
  if (navigateFn) {
    navigateFn(to, options)
  } else if (typeof window !== 'undefined') {
    window.location.assign(to)
  }
}

export function navigateToTool(tool: ToolId, options?: { replace?: boolean }): void {
  navigateTo(pathForTool(tool), options)
}
