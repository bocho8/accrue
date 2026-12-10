import { describe, expect, it } from "vitest"
import { createProvider, demeterUrl, resolveProvider, type MeshProviders } from "./provider"

describe("resolveProvider", () => {
  it("defaults to Koios with no key", () => {
    expect(resolveProvider({}, "preprod")).toEqual({ ok: true, settings: { kind: "koios", network: "preprod" } })
  })

  it("passes a key without a provider name to Koios as its token", () => {
    expect(resolveProvider({ VITE_PROVIDER_KEY: "tok" }, "preprod")).toEqual({
      ok: true,
      settings: { kind: "koios", network: "preprod", token: "tok" },
    })
  })

  it("takes the Blockfrost project ID as the key", () => {
    expect(resolveProvider({ VITE_PROVIDER: "blockfrost", VITE_PROVIDER_KEY: "preprodAbc123" }, "preprod")).toEqual({
      ok: true,
      settings: { kind: "blockfrost", network: "preprod", projectId: "preprodAbc123" },
    })
  })

  it("asks for a Blockfrost project ID when the key is empty", () => {
    const r = resolveProvider({ VITE_PROVIDER: "blockfrost" }, "preprod")
    expect(r).toEqual({ ok: false, error: "Set VITE_PROVIDER_KEY to your Blockfrost project ID." })
  })

  it("rejects a Blockfrost project ID for another network", () => {
    const r = resolveProvider({ VITE_PROVIDER: "blockfrost", VITE_PROVIDER_KEY: "mainnetXyz" }, "preprod")
    expect(r.ok).toBe(false)
  })

  it("uses Koios with an optional bearer token", () => {
    expect(resolveProvider({ VITE_PROVIDER: "koios" }, "preprod")).toEqual({
      ok: true,
      settings: { kind: "koios", network: "preprod" },
    })
    expect(resolveProvider({ VITE_PROVIDER: "koios", VITE_PROVIDER_KEY: "tok" }, "mainnet")).toEqual({
      ok: true,
      settings: { kind: "koios", network: "mainnet", token: "tok" },
    })
  })

  it("builds the Demeter Blockfrost-compatible URL from the key", () => {
    expect(resolveProvider({ VITE_PROVIDER: "demeter", VITE_PROVIDER_KEY: "dmtr_k1" }, "preprod")).toEqual({
      ok: true,
      settings: { kind: "demeter", network: "preprod", url: "https://dmtr_k1.cardano-preprod.blockfrost-m1.demeter.run/api/v0" },
    })
  })

  it("falls back to the old VITE_DEMETER_API_KEY", () => {
    const url = demeterUrl("old", "preprod")
    expect(resolveProvider({ VITE_DEMETER_API_KEY: "old" }, "preprod")).toEqual({
      ok: true,
      settings: { kind: "demeter", network: "preprod", url },
    })
    expect(resolveProvider({ VITE_PROVIDER: "demeter", VITE_DEMETER_API_KEY: "old" }, "preprod")).toEqual({
      ok: true,
      settings: { kind: "demeter", network: "preprod", url },
    })
  })

  it("prefers VITE_PROVIDER_KEY over the old Demeter key", () => {
    const r = resolveProvider({ VITE_PROVIDER: "demeter", VITE_PROVIDER_KEY: "new", VITE_DEMETER_API_KEY: "old" }, "preprod")
    expect(r.ok && r.settings.kind === "demeter" && r.settings.url).toBe(demeterUrl("new", "preprod"))
  })

  it("rejects an unknown provider name", () => {
    expect(resolveProvider({ VITE_PROVIDER: "ogmios", VITE_PROVIDER_KEY: "x" }, "preprod").ok).toBe(false)
  })
})

describe("createProvider", () => {
  class FakeBlockfrost {
    args: unknown[]
    constructor(...args: unknown[]) { this.args = args }
  }
  class FakeKoios extends FakeBlockfrost {}
  const mesh = { BlockfrostProvider: FakeBlockfrost, KoiosProvider: FakeKoios } as unknown as MeshProviders

  it("passes the project ID to Mesh's BlockfrostProvider", async () => {
    const p = (await createProvider({ kind: "blockfrost", network: "preprod", projectId: "preprodX" }, mesh)) as unknown as FakeBlockfrost
    expect(p).toBeInstanceOf(FakeBlockfrost)
    expect(p.args).toEqual(["preprodX"])
  })

  it("points BlockfrostProvider at the Demeter URL", async () => {
    const url = demeterUrl("k", "preprod")
    const p = (await createProvider({ kind: "demeter", network: "preprod", url }, mesh)) as unknown as FakeBlockfrost
    expect(p.args).toEqual([url])
  })

  it("builds KoiosProvider with and without a token, mapping mainnet to api", async () => {
    const withToken = (await createProvider({ kind: "koios", network: "mainnet", token: "t" }, mesh)) as unknown as FakeKoios
    expect(withToken).toBeInstanceOf(FakeKoios)
    expect(withToken.args).toEqual(["api", "t"])
    const open = (await createProvider({ kind: "koios", network: "preprod" }, mesh)) as unknown as FakeKoios
    expect(open.args).toEqual(["preprod"])
  })
})
