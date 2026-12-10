import path from "node:path"
import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { nodePolyfills } from "vite-plugin-node-polyfills"
import { defineConfig } from "vitest/config"

const offChain = path.resolve(import.meta.dirname, "../off-chain")

// The public Koios host answers browsers only from its own origins, so the
// dev and preview servers forward /koios/<network> to it.
const koiosProxy = Object.fromEntries(
  ["preprod", "preview", "api"].map((net) => [
    `/koios/${net}`,
    {
      target: `https://${net}.koios.rest`,
      changeOrigin: true,
      rewrite: (p: string) => p.replace(`/koios/${net}`, "/api/v1"),
    },
  ])
)

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    // The off-chain library and its dependencies (merkle-patricia-forestry,
    // Mesh) read Buffer, process and a few Node modules at runtime. Globals are
    // set in src/polyfills.ts: the plugin's injection breaks on CJS modules under rolldown.
    nodePolyfills({ include: ["buffer", "crypto", "stream", "util", "events", "vm"], globals: { Buffer: false, process: false, global: false } }),
  ],
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./src"),
      // The off-chain source, built with the frontend. Its browser entry has no Node imports.
      "@accrue/off-chain": path.resolve(offChain, "src/index.ts"),
      "@accrue/deployments": path.resolve(offChain, "deployments"),
    },
    // One copy of Mesh for the wallet code and the off-chain library.
    dedupe: ["@meshsdk/core", "@meshsdk/core-cst", "@meshsdk/transaction", "@meshsdk/common", "@meshsdk/provider", "@meshsdk/wallet"],
  },
  server: { fs: { allow: [path.resolve(import.meta.dirname, "..")] }, proxy: koiosProxy },
  preview: { proxy: koiosProxy },
  test: {
    environment: "jsdom",
    setupFiles: ["./src/test/setup.ts"],
    css: false,
  },
})
