import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react"
import { config } from "@/config"
import { DEMO_PARTICIPANT } from "@/accrue/mock"
import { setLiveWallet } from "@/accrue/live-wallet"

/** A CIP-30 wallet the browser has injected into `window.cardano`. */
export interface InstalledWallet {
  id: string
  name: string
  icon: string
}

export interface ConnectedWallet {
  id: string
  name: string
  address: string
  demo: boolean
}

type Status = "disconnected" | "connecting" | "connected"

interface WalletContextValue {
  status: Status
  wallet: ConnectedWallet | null
  error: string | null
  installed: () => InstalledWallet[]
  /** Only offered while the mock client is active. */
  demoAvailable: boolean
  connect: (id: string) => Promise<void>
  disconnect: () => void
}

const DEMO_ID = "demo"

interface Cip30Entry {
  name?: string
  icon?: string
  apiVersion?: string
  enable?: unknown
}

function readInstalled(): InstalledWallet[] {
  const injected = (window as { cardano?: Record<string, Cip30Entry> }).cardano
  if (!injected) return []
  return Object.entries(injected)
    .filter(([, w]) => w && typeof w === "object" && typeof w.enable === "function" && w.name)
    .map(([id, w]) => ({ id, name: w.name as string, icon: w.icon ?? "" }))
}

const WalletContext = createContext<WalletContextValue | null>(null)

export function WalletProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>("disconnected")
  const [wallet, setWallet] = useState<ConnectedWallet | null>(null)
  const [error, setError] = useState<string | null>(null)
  const demoAvailable = config.clientKind === "mock"

  const connect = useCallback(
    async (id: string) => {
      setError(null)
      setStatus("connecting")
      try {
        if (id === DEMO_ID && demoAvailable) {
          setWallet({ id, name: "Demo wallet", address: DEMO_PARTICIPANT, demo: true })
          setStatus("connected")
          return
        }
        // Mesh pulls in the serialization library and its WASM. Load it only
        // when someone connects a real wallet, so the first paint stays light.
        const { BrowserWallet } = await import("@meshsdk/core")
        const api = await BrowserWallet.enable(id)
        const networkId = await api.getNetworkId()
        const wantMainnet = config.network === "mainnet"
        if ((networkId === 1) !== wantMainnet) {
          throw new Error(`This wallet is on another network. Switch it to ${config.network}.`)
        }
        const address = await api.getChangeAddress()
        const name = readInstalled().find((w) => w.id === id)?.name ?? id
        setLiveWallet(api)
        setWallet({ id, name, address, demo: false })
        setStatus("connected")
      } catch (e) {
        setWallet(null)
        setStatus("disconnected")
        setError(e instanceof Error ? e.message : "The wallet refused the connection.")
      }
    },
    [demoAvailable]
  )

  const disconnect = useCallback(() => {
    setLiveWallet(null)
    setWallet(null)
    setStatus("disconnected")
    setError(null)
  }, [])

  const value = useMemo(
    () => ({ status, wallet, error, installed: readInstalled, demoAvailable, connect, disconnect }),
    [status, wallet, error, demoAvailable, connect, disconnect]
  )

  return <WalletContext.Provider value={value}>{children}</WalletContext.Provider>
}

export function useWallet(): WalletContextValue {
  const value = useContext(WalletContext)
  if (!value) throw new Error("useWallet needs a WalletProvider above it.")
  return value
}

export { DEMO_ID }
