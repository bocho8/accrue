// Build-time settings from .env. See .env.example.

export type ClientKind = "mock" | "live"
export type CardanoNetwork = "preprod" | "preview" | "mainnet"

const clientKind: ClientKind = import.meta.env.VITE_ACCRUE_CLIENT === "live" ? "live" : "mock"

const network = (import.meta.env.VITE_CARDANO_NETWORK ?? "preprod") as CardanoNetwork

export const config = {
  clientKind,
  network,
  demeterApiKey: import.meta.env.VITE_DEMETER_API_KEY ?? "",
}

const explorerBase: Record<CardanoNetwork, string> = {
  preprod: "https://preprod.cardanoscan.io",
  preview: "https://preview.cardanoscan.io",
  mainnet: "https://cardanoscan.io",
}

export function txUrl(txHash: string): string {
  return `${explorerBase[config.network]}/transaction/${txHash}`
}
