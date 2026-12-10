import { act, fireEvent, render, screen } from "@testing-library/react"
import { useState } from "react"
import { describe, expect, it, vi } from "vitest"
import type { TxResult } from "@/accrue/client"
import { TxProvider, useTx, useTxLog } from "./use-tx"

function deferred() {
  let resolve!: (r: TxResult) => void
  const promise = new Promise<TxResult>((r) => (resolve = r))
  return { promise, resolve }
}

function Sender({ send }: { send: () => Promise<TxResult> }) {
  const tx = useTx<TxResult, []>("demo", send, { label: "Demo tx" })
  return (
    <button type="button" onClick={() => tx.run()}>
      {tx.state.status}
    </button>
  )
}

function Header() {
  const latest = useTxLog()[0]
  return <p data-testid="header">{latest ? `${latest.label} ${latest.state.status}` : "none"}</p>
}

function App({ send }: { send: () => Promise<TxResult> }) {
  const [shown, setShown] = useState(true)
  return (
    <TxProvider>
      <Header />
      <button type="button" onClick={() => setShown((s) => !s)}>
        toggle
      </button>
      {shown && <Sender send={send} />}
    </TxProvider>
  )
}

describe("useTx", () => {
  it("ignores a second press while the wallet signs", () => {
    const d = deferred()
    const send = vi.fn(() => d.promise)
    render(<App send={send} />)
    fireEvent.click(screen.getByText("idle"))
    fireEvent.click(screen.getByText("pending"))
    expect(send).toHaveBeenCalledTimes(1)
  })

  it("keeps the state when the screen unmounts and comes back", async () => {
    const d = deferred()
    render(<App send={() => d.promise} />)
    fireEvent.click(screen.getByText("idle"))
    fireEvent.click(screen.getByText("toggle"))
    expect(screen.getByTestId("header").textContent).toBe("Demo tx pending")
    await act(async () => d.resolve({ txHash: "ab" }))
    fireEvent.click(screen.getByText("toggle"))
    expect(screen.getByText("submitted")).toBeTruthy()
    expect(screen.getByTestId("header").textContent).toBe("Demo tx submitted")
  })
})
