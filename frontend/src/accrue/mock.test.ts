import { describe, expect, it } from "vitest"
import { blake2b } from "@noble/hashes/blake2.js"
import { bytesToHex } from "@noble/hashes/utils.js"
import { applyClaimToShards, makeShards, MockAccrueClient } from "./mock"
import type { Epoch } from "./client"

const C1 = "b7e41d09c2a85f36e1d4a7c90b25e8f3d6a1c4e7b0d3f6a9c2e5b8d1a0c1"
const C2 = "3f8a2d6c9e1b4f7a0d3c6e9b2f5a8d1c4e7b0a3d6f9c2e5b8a1d4c7fa0c2"

describe("shards", () => {
  it("split an epoch's total exactly", () => {
    const s = makeShards(100n, 3)
    expect(s.map((x) => x.allocated)).toEqual([33n, 33n, 34n])
  })

  it("fill claims lowest shard first", () => {
    const e = { epoch: 1, status: "published", shards: makeShards(100n, 2) } as Epoch
    applyClaimToShards([e], 70n)
    expect(e.shards.map((x) => x.claimed)).toEqual([50n, 20n])
  })
})

describe("MockAccrueClient", () => {
  it("publishes an epoch into shards and moves claims into them", async () => {
    const client = new MockAccrueClient({ latency: 0 })
    await client.publishEpoch(C1, 3)
    const c = await client.getCampaign(C1)
    const e3 = c!.epochs.find((e) => e.epoch === 3)!
    expect(e3.shards.length).toBeGreaterThan(1)
    expect(e3.shards.reduce((s, x) => s + x.allocated, 0n)).toBe(e3.allocated)
    await client.claim(C1)
    const after = await client.getCampaign(C1)
    const claimed = after!.epochs.flatMap((e) => e.shards).reduce((s, x) => s + x.claimed, 0n)
    expect(claimed).toBe(after!.claimed)
  })

  it("refuses to publish inside the claim window", async () => {
    const DAY = 86_400_000
    let t = Date.now()
    const client = new MockAccrueClient({ latency: 0, now: () => t })
    t += 50 * DAY // c1's deadline is 62 days out, its window 14 days
    await expect(client.publishEpoch(C1, 3)).rejects.toThrow(/claim window/)
  })

  it("recovers a grant after its recovery time and counts it in the report", async () => {
    const client = new MockAccrueClient({ latency: 0 })
    const list = await client.listRecoverableGrants(C2)
    const ready = list.find((g) => g.recoveryTime <= Date.now())!
    const r = await client.recoverGrant(ready.ref)
    expect(r.amount).toBe(ready.remaining)
    const report = await client.getCampaignReport(C2)
    expect(report!.byEpoch.reduce((sum, e) => sum + e.recovered, 0n)).toBe(ready.remaining)
    expect((await client.listRecoverableGrants(C2)).some((g) => g.ref === ready.ref)).toBe(false)
  })

  it("refuses to recover a grant before its recovery time", async () => {
    const client = new MockAccrueClient({ latency: 0 })
    const list = await client.listRecoverableGrants(C2)
    const early = list.find((g) => g.recoveryTime > Date.now())!
    await expect(client.recoverGrant(early.ref)).rejects.toThrow(/recovery time/)
  })

  it("serves allocation files that hash to the published allocations hash", async () => {
    const client = new MockAccrueClient({ latency: 0 })
    const c = await client.getCampaign(C1)
    for (const e of c!.epochs.filter((x) => x.allocationsUrl)) {
      const bytes = await client.fetchAllocationFile(e.allocationsUrl!)
      expect(bytesToHex(blake2b(bytes, { dkLen: 32 }))).toBe(e.allocationsHash)
    }
  })
})
