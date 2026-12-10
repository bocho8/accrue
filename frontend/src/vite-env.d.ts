/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_ACCRUE_CLIENT?: "mock" | "live"
  readonly VITE_CARDANO_NETWORK?: "preprod" | "preview" | "mainnet"
  readonly VITE_DEMETER_API_KEY?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
