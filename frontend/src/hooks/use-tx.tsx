import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import type { TxResult } from "@/accrue/client"

export type TxState<R extends TxResult> =
  | { status: "idle" }
  | { status: "pending" }
  | { status: "submitted"; result: R }
  | { status: "failed"; error: string }

export interface TxEntry {
  key: string
  /** A few words for the header, such as "Publish epoch 3". */
  label: string
  args: unknown[]
  state: TxState<TxResult>
  /** When the state last changed, to find the latest transaction. */
  at: number
}

interface TxStore {
  entries: Record<string, TxEntry>
  start: (key: string, label: string, args: unknown[], send: () => Promise<TxResult>) => void
  reset: (key: string) => void
  /** Called with the result once a transaction under `key` is submitted. */
  subscribe: (key: string, fn: (result: TxResult) => void) => () => void
}

const TxContext = createContext<TxStore | null>(null)

/**
 * Holds every transaction's state above the router, so leaving a screen while
 * the wallet signs doesn't lose the spinner or the result.
 */
export function TxProvider({ children }: { children: ReactNode }) {
  const [entries, setEntries] = useState<Record<string, TxEntry>>({})
  const pending = useRef(new Set<string>())
  const listeners = useRef(new Map<string, Set<(result: TxResult) => void>>())

  const put = useCallback((key: string, patch: Omit<TxEntry, "key" | "at">) => {
    setEntries((e) => ({ ...e, [key]: { key, at: Date.now(), ...patch } }))
  }, [])

  const start = useCallback<TxStore["start"]>(
    (key, label, args, send) => {
      // A second press while the wallet is still signing does nothing.
      if (pending.current.has(key)) return
      pending.current.add(key)
      put(key, { label, args, state: { status: "pending" } })
      send().then(
        (result) => {
          pending.current.delete(key)
          put(key, { label, args, state: { status: "submitted", result } })
          listeners.current.get(key)?.forEach((fn) => fn(result))
        },
        (e: unknown) => {
          pending.current.delete(key)
          put(key, { label, args, state: { status: "failed", error: e instanceof Error ? e.message : "The transaction failed." } })
        }
      )
    },
    [put]
  )

  const reset = useCallback((key: string) => {
    if (pending.current.has(key)) return
    setEntries((e) => {
      if (!(key in e)) return e
      const next = { ...e }
      delete next[key]
      return next
    })
  }, [])

  const subscribe = useCallback<TxStore["subscribe"]>((key, fn) => {
    const set = listeners.current.get(key) ?? new Set()
    set.add(fn)
    listeners.current.set(key, set)
    return () => {
      set.delete(fn)
    }
  }, [])

  const value = useMemo(() => ({ entries, start, reset, subscribe }), [entries, start, reset, subscribe])
  return <TxContext.Provider value={value}>{children}</TxContext.Provider>
}

function useTxStore(): TxStore {
  const store = useContext(TxContext)
  if (!store) throw new Error("useTx needs a TxProvider above it.")
  return store
}

const idle: TxState<never> = { status: "idle" }

/**
 * Tracks one transaction from signing to submission under `key`, such as
 * `publish:<campaign>`. The state outlives the component, so a screen shows
 * the same spinner or result when the user comes back to it.
 */
export function useTx<R extends TxResult, A extends unknown[]>(
  key: string,
  send: (...args: A) => Promise<R>,
  options: { label: string | ((...args: A) => string); onSubmitted?: (result: R) => void }
) {
  const store = useTxStore()
  const entry = store.entries[key]
  const onSubmitted = useRef(options.onSubmitted)
  onSubmitted.current = options.onSubmitted
  const label = useRef(options.label)
  label.current = options.label

  useEffect(() => store.subscribe(key, (r) => onSubmitted.current?.(r as R)), [store, key])

  const run = useCallback(
    (...args: A) => {
      const l = label.current
      store.start(key, typeof l === "function" ? l(...args) : l, args, () => send(...args))
    },
    [store, key, send]
  )
  const reset = useCallback(() => store.reset(key), [store, key])
  const state = (entry?.state ?? idle) as TxState<R>

  return { state, args: (entry?.args ?? []) as Partial<A>, run, reset, pending: state.status === "pending" }
}

/** Every tracked transaction, newest first. For the header and for results shown away from their button. */
export function useTxLog(prefix = ""): TxEntry[] {
  const { entries } = useTxStore()
  return useMemo(
    () => Object.values(entries).filter((e) => e.key.startsWith(prefix)).sort((a, b) => b.at - a.at),
    [entries, prefix]
  )
}
