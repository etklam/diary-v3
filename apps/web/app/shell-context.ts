import { createContext, useContext } from 'react'

/**
 * The confirmed viewer, shared by the shell chrome and every routed surface.
 *
 * The shell renders the quick composer in its sidebar, outside the router
 * `<Outlet>`, so outlet context cannot reach it. This context covers the whole
 * shell tree — sidebar, main and the routed content — while `Outlet` keeps its
 * own context for consumers that are already route-aware.
 */
export type Viewer = { id: string; role: 'USER' | 'ADMIN'; timezone: string }

export type ShellOutletContext = {
  authenticated: boolean | null
  viewer: Viewer | null
  /** The viewer request failed. Distinct from a signed-out `viewer: null`. */
  viewerError: boolean
  /** Ask for the viewer again — retry after a failure, or re-read after a write. */
  refreshViewer: () => void
}

export const ViewerContext = createContext<ShellOutletContext | null>(null)

/** Read the shell's viewer state. Throws outside the signed-in shell. */
export function useViewerContext(): ShellOutletContext {
  const value = useContext(ViewerContext)
  if (!value) throw new Error('useViewerContext must be used inside the shell')
  return value
}

/**
 * Read the shell's viewer state when the component may also render standalone
 * (for example in a focused unit test), then fall back to its own request.
 */
export function useOptionalViewer(): ShellOutletContext | null {
  return useContext(ViewerContext)
}
