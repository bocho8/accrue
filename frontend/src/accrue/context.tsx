import { createContext, useContext, useState, type ReactNode } from "react"
import { config, type ClientKind } from "@/config"
import type { AccrueClient } from "./client"
import { LiveAccrueClient } from "./live"
import { MockAccrueClient } from "./mock"

/** In dev, `?mock=edge` before the hash loads the mock with layout edge cases. */
function mockScenario(): "edge" | undefined {
  if (!import.meta.env.DEV || typeof window === "undefined") return undefined
  return new URLSearchParams(window.location.search).get("mock") === "edge" ? "edge" : undefined
}

export function createAccrueClient(kind: ClientKind): AccrueClient {
  return kind === "live" ? new LiveAccrueClient() : new MockAccrueClient({ scenario: mockScenario() })
}

const ClientContext = createContext<AccrueClient | null>(null)

export function AccrueProvider({ client, children }: { client?: AccrueClient; children: ReactNode }) {
  // One client per page load. The mock keeps its state in this instance.
  const [value] = useState(() => client ?? createAccrueClient(config.clientKind))
  return <ClientContext.Provider value={value}>{children}</ClientContext.Provider>
}

export function useAccrue(): AccrueClient {
  const client = useContext(ClientContext)
  if (!client) throw new Error("useAccrue needs an AccrueProvider above it.")
  return client
}
