/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_ACCRUE_CLIENT?: "mock" | "live"
  readonly VITE_CARDANO_NETWORK?: "preprod" | "preview" | "mainnet"
  readonly VITE_PROVIDER?: "blockfrost" | "koios" | "demeter"
  readonly VITE_PROVIDER_KEY?: string
  /** Koios API base URL. Defaults to the dev server's /koios proxy. A production build needs this set. */
  readonly VITE_KOIOS_URL?: string
  /** Older name for the Demeter key, still read when VITE_PROVIDER_KEY is empty. */
  readonly VITE_DEMETER_API_KEY?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
