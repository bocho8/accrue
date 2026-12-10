// Build-time settings from .env. See .env.example.

import { resolveProvider } from "@/accrue/provider"

export type ClientKind = "mock" | "live"
export type CardanoNetwork = "preprod" | "preview" | "mainnet"

const clientKind: ClientKind = import.meta.env.VITE_ACCRUE_CLIENT === "live" ? "live" : "mock"

const network = (import.meta.env.VITE_CARDANO_NETWORK ?? "preprod") as CardanoNetwork

export const config = {
  clientKind,
  network,
  /** Which chain provider the live client uses, or why the settings don't work. */
  provider: resolveProvider(
    {
      VITE_PROVIDER: import.meta.env.VITE_PROVIDER,
      VITE_PROVIDER_KEY: import.meta.env.VITE_PROVIDER_KEY,
      VITE_DEMETER_API_KEY: import.meta.env.VITE_DEMETER_API_KEY,
    },
    network
  ),
}

const explorerBase: Record<CardanoNetwork, string> = {
  preprod: "https://preprod.cardanoscan.io",
  preview: "https://preview.cardanoscan.io",
  mainnet: "https://cardanoscan.io",
}

export function txUrl(txHash: string): string {
  return `${explorerBase[config.network]}/transaction/${txHash}`
}
