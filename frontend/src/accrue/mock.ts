// In-memory AccrueClient for demos and UI work before the off-chain library
// exists. State lives for one page load. Delays stand in for chain reads and
// for the time a wallet takes to sign and submit, so loading and pending
// states show up the way they will on preprod.

import { protocolFee } from "@/lib/fee"
import { vestedAmount } from "@/lib/vesting"
import type {
  AccrueClient,
  Allocation,
  Campaign,
  ClaimGrantResult,
  ClaimResult,
  CloseResult,
  CreateCampaignInput,
  CreateCampaignResult,
  Epoch,
  FeeQuote,
  FundingAsset,
  Grant,
  RewardAsset,
  TopUpResult,
  TxResult,
} from "./client"

const DAY = 86_400_000
const FEE_BPS = 100
/** Claims per transaction. The real cap comes from the devnet budget measurement. */
const CLAIM_BATCH_SIZE = 20

export const DEMO_SPONSOR =
  "addr_test1qr7kz6c0x9v4wq3l2j8m5n0p4s6t8u2w4y6a8c0e2g4j6l8n0q2s4u6w8y0b2d4f6h8k0m2p4r6t8v0x2z4b6d8f0hq9v3ts"
export const DEMO_PARTICIPANT =
  "addr_test1qz3f8w0e9r2t5y7u1i4o6p8a3s5d7f9g2h4j6k8l1z3x5c7v9b2n4m6q8w1e3r5t7y9u2i4o6p8a1s3d5f7g9h2jx7l0qe"

const DEMO: RewardAsset = {
  policyId: "5e2c7a1f9b4d3e8a6c0f2b7d9e1a4c6f8b3d5e7a9c1f2b4d6e8a0c3f",
  assetName: "44454d4f",
  ticker: "DEMO",
  decimals: 6,
}

const RWD: RewardAsset = {
  policyId: "9c4e1b7a3f6d2e8c0a5b9f1d4e7a2c6b8f0d3e5a7c9b1f4d6e8a2c0b",
  assetName: "74525744",
  ticker: "tRWD",
  decimals: 2,
}

interface CampaignRecord extends Omit<Campaign, "status"> {
  closed: boolean
}

interface State {
  campaigns: CampaignRecord[]
  allocations: Allocation[]
  /** Demo wallet allocations in epochs computed but not yet published. */
  pendingAllocations: Allocation[]
  grants: Grant[]
}

function units(whole: number, asset: RewardAsset): bigint {
  // Demo figures are written in whole tokens with at most two decimals.
  return BigInt(Math.round(whole * 100)) * 10n ** BigInt(asset.decimals) / 100n
}

function randomHex(bytes: number): string {
  const out = new Uint8Array(bytes)
  crypto.getRandomValues(out)
  return Array.from(out, (b) => b.toString(16).padStart(2, "0")).join("")
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function seed(now: number): State {
  // Campaign token units: a 28-byte policy ID followed by the asset name.
  const c1Id = "b7e41d09c2a85f36e1d4a7c90b25e8f3d6a1c4e7b0d3f6a9c2e5b8d1a0c1"
  const c2Id = "3f8a2d6c9e1b4f7a0d3c6e9b2f5a8d1c4e7b0a3d6f9c2e5b8a1d4c7fa0c2"
  const c1Start = now - 23 * DAY
  const c2Start = now - 150 * DAY

  const c1Epochs: Epoch[] = [
    { epoch: 1, startsAt: c1Start, endsAt: c1Start + 7 * DAY, status: "published", participants: 41, allocated: units(38_400, DEMO), txHash: randomHex(32) },
    { epoch: 2, startsAt: c1Start + 7 * DAY, endsAt: c1Start + 14 * DAY, status: "published", participants: 57, allocated: units(41_250, DEMO), txHash: randomHex(32) },
    { epoch: 3, startsAt: c1Start + 14 * DAY, endsAt: c1Start + 21 * DAY, status: "ready", participants: 63, allocated: units(44_910.75, DEMO) },
    { epoch: 4, startsAt: c1Start + 21 * DAY, endsAt: c1Start + 28 * DAY, status: "open", participants: 0, allocated: 0n },
  ]

  const c2Epochs: Epoch[] = [1, 2, 3, 4].map((n) => ({
    epoch: n,
    startsAt: c2Start + (n - 1) * 14 * DAY,
    endsAt: c2Start + n * 14 * DAY,
    status: "published" as const,
    participants: [18, 24, 22, 19][n - 1],
    allocated: units([3_200, 4_150, 3_870, 2_740][n - 1], RWD),
    txHash: randomHex(32),
  }))

  const c1: CampaignRecord = {
    id: c1Id,
    sponsor: DEMO_SPONSOR,
    rewardAsset: DEMO,
    funded: units(250_000, DEMO),
    pool: units(250_000 - 38_400, DEMO),
    claimed: units(38_400, DEMO),
    unclaimed: units(41_250, DEMO),
    unclaimedCount: 57,
    vestCliffMs: 7 * DAY,
    vestDurationMs: 90 * DAY,
    recoveryAfterMs: 30 * DAY,
    claimDeadline: now + 62 * DAY,
    epochs: c1Epochs,
    createdAt: c1Start,
    closed: false,
  }

  const c2Total = units(20_000, RWD)
  const c2Claimed = units(3_200 + 4_150 + 3_870 + 2_740 - 1_520.5, RWD)
  const c2: CampaignRecord = {
    id: c2Id,
    sponsor: DEMO_SPONSOR,
    rewardAsset: RWD,
    funded: c2Total,
    pool: c2Total - c2Claimed,
    claimed: c2Claimed,
    unclaimed: units(1_520.5, RWD),
    unclaimedCount: 6,
    vestCliffMs: 0,
    vestDurationMs: 60 * DAY,
    recoveryAfterMs: 30 * DAY,
    claimDeadline: now - 5 * DAY,
    epochs: c2Epochs,
    createdAt: c2Start,
    closed: false,
  }

  const allocations: Allocation[] = [
    {
      campaignId: c1Id,
      rewardAsset: DEMO,
      epoch: 2,
      participant: DEMO_PARTICIPANT,
      amount: units(1_240.5, DEMO),
      vestStart: c1Start + 16 * DAY,
      claimDeadline: c1.claimDeadline,
    },
  ]

  const pendingAllocations: Allocation[] = [
    {
      campaignId: c1Id,
      rewardAsset: DEMO,
      epoch: 3,
      participant: DEMO_PARTICIPANT,
      amount: units(310.25, DEMO),
      vestStart: now,
      claimDeadline: c1.claimDeadline,
    },
  ]

  const g1VestStart = c1Start + 9 * DAY
  const g1Start = g1VestStart + c1.vestCliffMs
  // Fully vested a little over two weeks ago, so its recovery time is still ahead.
  const g2Start = now - 75 * DAY
  const grants: Grant[] = [
    {
      ref: `${randomHex(32)}#1`,
      campaignId: c1Id,
      rewardAsset: DEMO,
      participant: DEMO_PARTICIPANT,
      total: units(2_000, DEMO),
      vested: 0n,
      claimed: 0n,
      vestStart: g1VestStart,
      start: g1Start,
      end: g1Start + c1.vestDurationMs,
      recoveryTime: g1Start + c1.vestDurationMs + c1.recoveryAfterMs,
    },
    {
      ref: `${randomHex(32)}#3`,
      campaignId: c2Id,
      rewardAsset: RWD,
      participant: DEMO_PARTICIPANT,
      total: units(640, RWD),
      vested: 0n,
      claimed: units(400, RWD),
      vestStart: g2Start,
      start: g2Start,
      end: g2Start + c2.vestDurationMs,
      recoveryTime: g2Start + c2.vestDurationMs + c2.recoveryAfterMs,
    },
  ]

  return { campaigns: [c1, c2], allocations, pendingAllocations, grants }
}

export interface MockOptions {
  /** Multiplies every delay. Tests pass 0. */
  latency?: number
  now?: () => number
}

export class MockAccrueClient implements AccrueClient {
  readonly kind = "mock" as const
  private state: State
  private latency: number
  private now: () => number

  constructor(options: MockOptions = {}) {
    this.latency = options.latency ?? 1
    this.now = options.now ?? Date.now
    this.state = seed(this.now())
  }

  private async read<T>(value: () => T, ms = 450): Promise<T> {
    await sleep(ms * this.latency)
    // Callers get copies, so UI code can't mutate the mock's state by accident.
    return structuredClone(value())
  }

  /** Stands in for signing in the wallet and submitting the transaction. */
  private async submit<T>(apply: () => T): Promise<T & TxResult> {
    await sleep(1_400 * this.latency)
    const result = apply()
    return { ...structuredClone(result), txHash: randomHex(32) }
  }

  private view(record: CampaignRecord): Campaign {
    const { closed, ...rest } = record
    const status = closed ? "closed" : this.now() >= record.claimDeadline ? "closable" : "active"
    return { ...rest, status }
  }

  private record(id: string): CampaignRecord {
    const found = this.state.campaigns.find((c) => c.id === id)
    if (!found) throw new Error("No campaign with this ID.")
    return found
  }

  listCampaigns(): Promise<Campaign[]> {
    return this.read(() =>
      [...this.state.campaigns].sort((a, b) => b.createdAt - a.createdAt).map((c) => this.view(c))
    )
  }

  getCampaign(id: string): Promise<Campaign | null> {
    return this.read(() => {
      const found = this.state.campaigns.find((c) => c.id === id)
      return found ? this.view(found) : null
    })
  }

  listFundingAssets(): Promise<FundingAsset[]> {
    return this.read(() => [
      { asset: DEMO, balance: units(1_000_000, DEMO) },
      { asset: RWD, balance: units(48_250, RWD) },
    ])
  }

  quoteFee(amount: bigint): Promise<FeeQuote> {
    return this.read(() => {
      const fee = protocolFee(amount, FEE_BPS)
      return { amount, fee, feeBps: FEE_BPS, total: amount + fee }
    }, 150)
  }

  createCampaign(input: CreateCampaignInput): Promise<CreateCampaignResult> {
    if (input.claimDeadline <= this.now()) {
      return Promise.reject(new Error("The claim deadline must be in the future."))
    }
    return this.submit(() => {
      const now = this.now()
      const id = randomHex(30)
      this.state.campaigns.push({
        id,
        sponsor: DEMO_SPONSOR,
        rewardAsset: input.rewardAsset,
        funded: input.poolAmount,
        pool: input.poolAmount,
        claimed: 0n,
        unclaimed: 0n,
        unclaimedCount: 0,
        vestCliffMs: input.vestCliffMs,
        vestDurationMs: input.vestDurationMs,
        recoveryAfterMs: input.recoveryAfterMs,
        claimDeadline: input.claimDeadline,
        epochs: [{ epoch: 1, startsAt: now, endsAt: now + 7 * DAY, status: "open", participants: 0, allocated: 0n }],
        createdAt: now,
        closed: false,
      })
      return { campaignId: id, feeAmount: protocolFee(input.poolAmount, FEE_BPS) }
    })
  }

  publishEpoch(campaignId: string, epoch: number): Promise<TxResult> {
    return this.submit(() => {
      const c = this.record(campaignId)
      const e = c.epochs.find((x) => x.epoch === epoch)
      if (!e || e.status !== "ready") throw new Error(`Epoch ${epoch} has no allocations to publish.`)
      e.status = "published"
      c.unclaimed += e.allocated
      c.unclaimedCount += e.participants
      const moving = this.state.pendingAllocations.filter((a) => a.campaignId === campaignId && a.epoch === epoch)
      this.state.pendingAllocations = this.state.pendingAllocations.filter((a) => !moving.includes(a))
      this.state.allocations.push(...moving.map((a) => ({ ...a, vestStart: this.now() })))
      return {}
    }).then((r) => {
      const e = this.record(campaignId).epochs.find((x) => x.epoch === epoch)
      if (e) e.txHash = r.txHash
      return r
    })
  }

  claim(campaignId: string, participant?: string): Promise<ClaimResult> {
    return this.submit(() => {
      const c = this.record(campaignId)
      if (this.now() >= c.claimDeadline) throw new Error("The claim deadline has passed.")
      const mine = this.state.allocations.filter(
        (a) => a.campaignId === campaignId && (participant === undefined || a.participant === participant)
      )
      if (participant !== undefined && mine.length === 0) throw new Error("No allocations to claim in this campaign.")
      if (c.unclaimedCount === 0) throw new Error("Every allocation in this campaign is already claimed.")

      // Demo wallet allocations go first, then the rest of the batch is
      // filled from other participants' allocations, which the mock keeps
      // only as totals.
      const batch = mine.slice(0, CLAIM_BATCH_SIZE)
      let count = batch.length
      let amount = batch.reduce((sum, a) => sum + a.amount, 0n)
      if (participant === undefined) {
        const demoLeft = this.state.allocations.filter((a) => a.campaignId === campaignId).reduce((s, a) => s + a.amount, 0n)
        const othersCount = c.unclaimedCount - this.state.allocations.filter((a) => a.campaignId === campaignId).length
        const take = Math.min(othersCount, CLAIM_BATCH_SIZE - count)
        if (take > 0) {
          const othersAmount = c.unclaimed - demoLeft
          amount += take === othersCount ? othersAmount : (othersAmount * BigInt(take)) / BigInt(othersCount)
          count += take
        }
      }

      for (const a of batch) {
        const start = a.vestStart + c.vestCliffMs
        this.state.grants.push({
          ref: `${randomHex(32)}#${this.state.grants.length + 1}`,
          campaignId,
          rewardAsset: c.rewardAsset,
          participant: a.participant,
          total: a.amount,
          vested: 0n,
          claimed: 0n,
          vestStart: a.vestStart,
          start,
          end: start + c.vestDurationMs,
          recoveryTime: start + c.vestDurationMs + c.recoveryAfterMs,
        })
      }
      this.state.allocations = this.state.allocations.filter((a) => !batch.includes(a))
      c.unclaimed -= amount
      c.unclaimedCount -= count
      c.claimed += amount
      c.pool -= amount
      return { claimedCount: count, claimedAmount: amount }
    })
  }

  topUp(campaignId: string, amount: bigint): Promise<TopUpResult> {
    return this.submit(() => {
      const c = this.record(campaignId)
      if (c.closed) throw new Error("This campaign is closed.")
      if (this.now() >= c.claimDeadline) throw new Error("The claim deadline has passed.")
      c.pool += amount
      c.funded += amount
      return { feeAmount: protocolFee(amount, FEE_BPS) }
    })
  }

  closeCampaign(campaignId: string): Promise<CloseResult> {
    return this.submit(() => {
      const c = this.record(campaignId)
      if (this.now() < c.claimDeadline) throw new Error("The claim deadline has not passed yet.")
      if (c.closed) throw new Error("This campaign is already closed.")
      const returned = c.pool
      c.pool = 0n
      c.unclaimed = 0n
      c.unclaimedCount = 0
      c.closed = true
      return { returned }
    })
  }

  listAllocations(participant: string): Promise<Allocation[]> {
    return this.read(() =>
      this.state.allocations
        .filter((a) => a.participant === participant)
        .filter((a) => !this.record(a.campaignId).closed)
    )
  }

  listGrants(participant: string): Promise<Grant[]> {
    return this.read(() => {
      const now = this.now()
      return this.state.grants
        .filter((g) => g.participant === participant)
        .map((g) => ({ ...g, vested: vestedAmount(g, now) }))
    })
  }

  claimGrant(grantRef: string): Promise<ClaimGrantResult> {
    return this.submit(() => {
      const g = this.state.grants.find((x) => x.ref === grantRef)
      if (!g) throw new Error("No grant with this reference.")
      const available = vestedAmount(g, this.now()) - g.claimed
      if (available <= 0n) throw new Error("Nothing in this grant has vested yet.")
      g.claimed += available
      return { amount: available }
    })
  }
}
