import { useCallback, useState } from "react"
import type { TxResult } from "@/accrue/client"

export type TxState<R extends TxResult> =
  | { status: "idle" }
  | { status: "pending" }
  | { status: "submitted"; result: R }
  | { status: "failed"; error: string }

/** Tracks one transaction from signing to submission. */
export function useTx<R extends TxResult, A extends unknown[]>(
  send: (...args: A) => Promise<R>,
  onSubmitted?: (result: R) => void
) {
  const [state, setState] = useState<TxState<R>>({ status: "idle" })

  const run = useCallback(
    async (...args: A) => {
      setState({ status: "pending" })
      try {
        const result = await send(...args)
        setState({ status: "submitted", result })
        onSubmitted?.(result)
      } catch (e) {
        setState({ status: "failed", error: e instanceof Error ? e.message : "The transaction failed." })
      }
    },
    [send, onSubmitted]
  )

  const reset = useCallback(() => setState({ status: "idle" }), [])

  return { state, run, reset, pending: state.status === "pending" }
}
