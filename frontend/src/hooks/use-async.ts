import { useCallback, useEffect, useRef, useState } from "react"

export type AsyncState<T> =
  | { status: "loading"; data?: T }
  | { status: "error"; error: Error; data?: T }
  | { status: "ready"; data: T }

/**
 * Runs a read and tracks its state. `reload` keeps the old data on screen
 * while it refetches, so a refresh after a transaction doesn't blank the page.
 */
export function useAsync<T>(load: () => Promise<T>, deps: unknown[]) {
  const [state, setState] = useState<AsyncState<T>>({ status: "loading" })
  const run = useRef(0)

  const fetch = useCallback(() => {
    const id = ++run.current
    setState((s) => ({ status: "loading", data: s.data }))
    load().then(
      (data) => id === run.current && setState({ status: "ready", data }),
      (error: unknown) =>
        id === run.current &&
        setState((s) => ({
          status: "error",
          error: error instanceof Error ? error : new Error(String(error)),
          data: s.data,
        }))
    )
  }, deps)

  useEffect(() => {
    fetch()
  }, [fetch])

  return { ...state, reload: fetch }
}
