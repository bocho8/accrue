import { describe, expect, it } from "vitest"
import type { Epoch } from "@/accrue/client"
import { makeShards, applyClaimToShards, MockAccrueClient } from "@/accrue/mock"
import { lifecycleByEpoch } from "./lifecycle"

const epoch = (n: number, status: Epoch["status"], allocated: bigint): Epoch =>
  ({ epoch: n, status, allocated, shards: status === "published" ? makeShards(allocated, 2) : [] }) as unknown as Epoch

describe("lifecycleByEpoch", () => {
  const epochs = [epoch(1, "published", 1_000n), epoch(2, "published", 500n), epoch(3, "ready", 700n), epoch(4, "open", 0n)]
  applyClaimToShards(epochs, 1_000n, 1)
  applyClaimToShards(epochs, 200n, 2)

  it("has one entry per published epoch and no snapshot for now", () => {
    const rows = lifecycleByEpoch(epochs, 300n, 60n)
    expect(rows.map((r) => r.epoch)).toEqual([1, 2])
  })

  it("adds each epoch's parts up to what it published", () => {
    for (const [r, e] of lifecycleByEpoch(epochs, 300n, 60n).map((r, i) => [r, epochs[i]] as const)) {
      expect(r.withdrawn + r.vesting + r.unclaimed + r.recovered).toBe(e.allocated)
    }
  })

  it("splits withdrawn and recovered in proportion to each epoch's claims, exactly", () => {
    const rows = lifecycleByEpoch(epochs, 300n, 60n)
    expect(rows.reduce((s, r) => s + r.withdrawn, 0n)).toBe(300n)
    expect(rows.reduce((s, r) => s + r.recovered, 0n)).toBe(60n)
    expect(rows[0].withdrawn).toBe(250n) // 1000 of 1200 claimed
    expect(rows[1].unclaimed).toBe(300n)
  })

  it("counts unclaimed as zero once the campaign is closed", () => {
    expect(lifecycleByEpoch(epochs, 0n, 0n, true).every((r) => r.unclaimed === 0n)).toBe(true)
  })

  it("is what the mock report serves", async () => {
    const client = new MockAccrueClient({ latency: 0 })
    const list = await client.listCampaigns()
    for (const c of list) {
      const r = await client.getCampaignReport(c.id)
      expect(r!.byEpoch.map((x) => x.epoch)).toEqual(c.epochs.filter((e) => e.status === "published").map((e) => e.epoch))
    }
  })
})
