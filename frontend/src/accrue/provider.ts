// The chain provider the live client reads from and submits through. The
// sponsor or participant running the frontend supplies the key in .env, so
// this module is the one place that turns those settings into a Mesh provider.

import type { BlockfrostProvider, KoiosProvider } from "@meshsdk/core"

export type ProviderKind = "blockfrost" | "koios" | "demeter"
export type ProviderNetwork = "preprod" | "preview" | "mainnet"

export interface ProviderEnv {
  VITE_PROVIDER?: string
  VITE_PROVIDER_KEY?: string
  /** Koios API base URL. Empty uses the public host, which browsers can't call; see .env.example. */
  VITE_KOIOS_URL?: string
  /** Older name for the Demeter key. Read when VITE_PROVIDER_KEY is empty. */
  VITE_DEMETER_API_KEY?: string
}

export type ProviderSettings =
  | { kind: "blockfrost"; network: ProviderNetwork; projectId: string }
  | { kind: "koios"; network: ProviderNetwork; token?: string; url?: string }
  | { kind: "demeter"; network: ProviderNetwork; url: string }

export type ProviderResolution = { ok: true; settings: ProviderSettings } | { ok: false; error: string }

const KINDS: ProviderKind[] = ["blockfrost", "koios", "demeter"]

/**
 * Reads VITE_PROVIDER and VITE_PROVIDER_KEY. Koios is the default, since it needs no key. A build
 * that only sets the old VITE_DEMETER_API_KEY keeps working as Demeter.
 */
export function resolveProvider(env: ProviderEnv, network: ProviderNetwork): ProviderResolution {
  const key = env.VITE_PROVIDER_KEY?.trim() ?? ""
  const legacyDemeter = env.VITE_DEMETER_API_KEY?.trim() ?? ""
  const koiosUrl = env.VITE_KOIOS_URL?.trim().replace(/\/$/, "") ?? ""
  const named = env.VITE_PROVIDER?.trim().toLowerCase() ?? ""
  const kind: string = named || (key === "" && legacyDemeter !== "" ? "demeter" : "koios")

  if (!KINDS.includes(kind as ProviderKind)) {
    return { ok: false, error: `VITE_PROVIDER is "${kind}". Use blockfrost, koios or demeter.` }
  }

  switch (kind as ProviderKind) {
    case "blockfrost": {
      if (key === "") return { ok: false, error: "Set VITE_PROVIDER_KEY to your Blockfrost project ID." }
      // Blockfrost project IDs start with their network, and Mesh picks the API host from it.
      if (!key.startsWith(network)) {
        return { ok: false, error: `This Blockfrost project ID is not for ${network}. Use a ${network} project.` }
      }
      return { ok: true, settings: { kind: "blockfrost", network, projectId: key } }
    }
    case "koios":
      return {
        ok: true,
        settings: { kind: "koios", network, ...(key ? { token: key } : {}), ...(koiosUrl ? { url: koiosUrl } : {}) },
      }
    case "demeter": {
      const demeterKey = key || legacyDemeter
      if (demeterKey === "") return { ok: false, error: "Set VITE_PROVIDER_KEY to your Demeter Blockfrost key." }
      return { ok: true, settings: { kind: "demeter", network, url: demeterUrl(demeterKey, network) } }
    }
  }
}

export function demeterUrl(key: string, network: ProviderNetwork): string {
  return `https://${encodeURIComponent(key)}.cardano-${network}.blockfrost-m1.demeter.run/api/v0`
}

/** Koios names mainnet "api" in its host, as in api.koios.rest. */
export function koiosNetwork(network: ProviderNetwork): "api" | "preprod" | "preview" {
  return network === "mainnet" ? "api" : network
}

export type MeshProvider = BlockfrostProvider | KoiosProvider

export interface MeshProviders {
  BlockfrostProvider: typeof BlockfrostProvider
  KoiosProvider: typeof KoiosProvider
}

/**
 * Builds the Mesh provider. Mesh is loaded on first use, since it brings the
 * serialization library and its WASM. Tests pass their own constructors.
 */
export async function createProvider(settings: ProviderSettings, mesh?: MeshProviders): Promise<MeshProvider> {
  const { BlockfrostProvider, KoiosProvider } = mesh ?? (await import("@meshsdk/core"))
  switch (settings.kind) {
    case "blockfrost":
      return new BlockfrostProvider(settings.projectId)
    case "demeter":
      return new BlockfrostProvider(settings.url)
    case "koios": {
      const network = koiosNetwork(settings.network)
      // Mesh only sends the Authorization header when the token argument is a string.
      const Build = KoiosProvider as unknown as new (network: string, token?: string) => KoiosProvider
      const provider = settings.token ? new Build(network, settings.token) : new Build(network)
      // Mesh builds the host from the network name. A proxy or another
      // Koios host replaces it on the same axios instance.
      if (settings.url) (provider as unknown as { _axiosInstance: { defaults: { baseURL: string } } })._axiosInstance.defaults.baseURL = settings.url
      return provider
    }
  }
}
