// In-memory AccrueClient for demos and UI work before the off-chain library
// exists. State lives for one page load. Delays stand in for chain reads and
// for the time a wallet takes to sign and submit, so loading and pending
// states show up the way they will on preprod.

import { blake2b } from "@noble/hashes/blake2.js"
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils.js"
import { protocolFee } from "@/lib/fee"
import { lifecycleByEpoch } from "@/lib/lifecycle"
import { vestedAmount } from "@/lib/vesting"
import {
  ADA,
  CLAIM_BATCH_SIZE,
  type AccrueClient,
  type Allocation,
  type Campaign,
  type CampaignReport,
  type ClaimResult,
  type CloseResult,
  type CreateCampaignInput,
  type CreateCampaignResult,
  type Epoch,
  type FeeQuote,
  type FundingAsset,
  type Grant,
  type RecoverableGrant,
  type RecoverGrantResult,
  type RewardAsset,
  type Shard,
  type ShardTx,
  type TopUpResult,
  type TxResult,
  type WithdrawResult,
} from "./client"

const DAY = 86_400_000
const FEE_BPS = 100

export const DEMO_SPONSOR =
  "addr_test1qr7kz6c0x9v4wq3l2j8m5n0p4s6t8u2w4y6a8c0e2g4j6l8n0q2s4u6w8y0b2d4f6h8k0m2p4r6t8v0x2z4b6d8f0hq9v3ts"
export const DEMO_PARTICIPANT =
  "addr_test1qz3f8w0e9r2t5y7u1i4o6p8a3s5d7f9g2h4j6k8l1z3x5c7v9b2n4m6q8w1e3r5t7y9u2i4o6p8a1s3d5f7g9h2jx7l0qe"
const OTHER_PARTICIPANTS = [
  "addr_test1qp8d2k5m7n9q1s3u5w7y9a2c4e6g8j0l2n4p6r8t0v2x4z6b8d0f2h4k6m8p0r2t4v6x8z0b2d4f6h8k0m2p4r6t8v0x2z4bq7d3a",
  "addr_test1qq5r7t9v1x3z5b7d9f1h3k5m7p9r1t3v5x7z9b1d3f5h7k9m1p3r5t7v9x1z3b5d7f9h1k3m5p7r9t1v3x5z7b9d1f3h5kx2m8c",
]

const DEMO: RewardAsset = {
  kind: "token",
  policyId: "5e2c7a1f9b4d3e8a6c0f2b7d9e1a4c6f8b3d5e7a9c1f2b4d6e8a0c3f",
  assetName: "44454d4f",
  ticker: "DEMO",
  decimals: 6,
}

const RWD: RewardAsset = {
  kind: "token",
  policyId: "9c4e1b7a3f6d2e8c0a5b9f1d4e7a2c6b8f0d3e5a7c9b1f4d6e8a2c0b",
  assetName: "74525744",
  ticker: "tRWD",
  decimals: 2,
}

/** Unit the demo indexer counts qualifying deposits in. */
const ACTIVITY_UNIT = "tLP deposited"

interface CampaignRecord extends Omit<Campaign, "status"> {
  closed: boolean
  /** Withdrawn from grants by participants, for the report. */
  withdrawn: bigint
  /** Publish and claim transactions that spent the shard token, oldest first. */
  claimTxs: ShardTx[]
}

interface State {
  campaigns: CampaignRecord[]
  allocations: Allocation[]
  /** Demo wallet allocations in epochs computed but not yet published. */
  pendingAllocations: Allocation[]
  grants: Grant[]
  /** Allocation files by URL, so Verify can hash the same bytes the indexer wrote. */
  files: Map<string, Uint8Array>
}

function units(whole: number, asset: RewardAsset): bigint {
  // Demo figures are written in whole tokens with at most two decimals.
  return (BigInt(Math.round(whole * 100)) * 10n ** BigInt(asset.decimals)) / 100n
}

function randomHex(bytes: number): string {
  const out = new Uint8Array(bytes)
  crypto.getRandomValues(out)
  return Array.from(out, (b) => b.toString(16).padStart(2, "0")).join("")
}

function hash(text: string): string {
  return bytesToHex(blake2b(utf8ToBytes(text), { dkLen: 32 }))
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/** Splits an epoch's total over `k` shards. The last shard takes the rounding remainder. */
export function makeShards(total: bigint, k: number): Shard[] {
  const each = total / BigInt(k)
  return Array.from({ length: k }, (_, i) => ({
    index: i,
    allocated: i === k - 1 ? total - each * BigInt(k - 1) : each,
    claimed: 0n,
  }))
}

/** Marks `amount` as claimed, oldest epoch and lowest shard first, or within one epoch. */
export function applyClaimToShards(epochs: Epoch[], amount: bigint, epoch?: number): void {
  let left = amount
  for (const e of epochs) {
    if (e.status !== "published" || (epoch !== undefined && e.epoch !== epoch)) continue
    for (const s of e.shards) {
      if (left <= 0n) return
      const take = s.allocated - s.claimed < left ? s.allocated - s.claimed : left
      s.claimed += take
      left -= take
    }
  }
}

/** Demo claim transactions: one per batch of claimed allocations, per epoch. */
function seedClaimTxs(campaignId: string, epochs: Epoch[]): ShardTx[] {
  const out: ShardTx[] = []
  for (const e of epochs) {
    if (e.status !== "published") continue
    out.push({ kind: "publish", epoch: e.epoch, txHash: e.txHash! })
    const claimed = e.shards.reduce((s, x) => s + x.claimed, 0n)
    if (claimed === 0n || e.allocated === 0n) continue
    const count = Math.round((Number((claimed * 1_000n) / e.allocated) / 1_000) * e.participants)
    for (let i = 0; i < Math.ceil(count / CLAIM_BATCH_SIZE); i++) out.push({ kind: "claim", epoch: e.epoch, txHash: hash(`claim:${campaignId}:${e.epoch}:${i}`) })
  }
  return out
}

function shardCount(participants: number): number {
  return Math.max(1, Math.ceil(participants / 16))
}

/**
 * Writes the demo allocation file for an epoch and fills in its hash and URL.
 * The file goes in a data: URL, so the link works offline and Verify hashes
 * exactly the bytes behind the link.
 */
function writeAllocationFile(files: Map<string, Uint8Array>, campaignId: string, e: Epoch, asset: RewardAsset): void {
  const text = JSON.stringify(
    {
      campaign: campaignId,
      epoch: e.epoch,
      asset: asset.kind === "ada" ? "lovelace" : `${asset.policyId}.${asset.assetName}`,
      participants: e.participants,
      total: e.allocated.toString(),
      qualifyingVolume: e.qualifyingVolume.toString(),
      shards: e.shards.map((s) => ({ index: s.index, amount: s.allocated.toString() })),
    },
    null,
    2
  )
  const bytes = utf8ToBytes(text)
  let binary = ""
  for (const b of bytes) binary += String.fromCharCode(b)
  const url = `data:application/json;base64,${btoa(binary)}`
  files.set(url, bytes)
  e.allocationsUrl = url
  e.allocationsHash = bytesToHex(blake2b(bytes, { dkLen: 32 }))
}

function epochRow(
  campaignId: string,
  n: number,
  startsAt: number,
  length: number,
  status: Epoch["status"],
  participants: number,
  allocated: bigint,
  volume: number
): Epoch {
  const published = status === "published"
  return {
    epoch: n,
    startsAt,
    endsAt: startsAt + length,
    status,
    participants,
    allocated,
    qualifyingVolume: BigInt(volume),
    shards: published ? makeShards(allocated, shardCount(participants)) : [],
    ...(published ? { txHash: randomHex(32), allocationsRoot: hash(`root:${campaignId}:${n}`) } : {}),
  }
}

function seed(now: number): State {
  const files = new Map<string, Uint8Array>()
  // Campaign token units: a 28-byte policy ID followed by the asset name.
  const c1Id = "b7e41d09c2a85f36e1d4a7c90b25e8f3d6a1c4e7b0d3f6a9c2e5b8d1a0c1"
  const c2Id = "3f8a2d6c9e1b4f7a0d3c6e9b2f5a8d1c4e7b0a3d6f9c2e5b8a1d4c7fa0c2"
  const c3Id = "e1a5c9d3b7f2a6e0c4d8b2f6a0e4c8d2b6f0a4e8c2d6b0f4a8e2c6d0b4a0c3"
  const c1Start = now - 23 * DAY
  const c2Start = now - 150 * DAY
  const c3Start = now - 5 * DAY

  const c1Epochs: Epoch[] = [
    epochRow(c1Id, 1, c1Start, 7 * DAY, "published", 41, units(38_400, DEMO), 1_920_000),
    epochRow(c1Id, 2, c1Start + 7 * DAY, 7 * DAY, "published", 57, units(41_250, DEMO), 2_750_000),
    epochRow(c1Id, 3, c1Start + 14 * DAY, 7 * DAY, "ready", 63, units(44_910.75, DEMO), 3_980_000),
    epochRow(c1Id, 4, c1Start + 21 * DAY, 7 * DAY, "open", 0, 0n, 0),
  ]
  // Epoch 1 is fully claimed into grants.
  applyClaimToShards(c1Epochs, units(38_400, DEMO))

  const c2Volumes = [410_000, 640_000, 590_000, 380_000]
  const c2Epochs: Epoch[] = [1, 2, 3, 4].map((n) =>
    epochRow(c2Id, n, c2Start + (n - 1) * 14 * DAY, 14 * DAY, "published", [18, 24, 22, 19][n - 1], units([3_200, 4_150, 3_870, 2_740][n - 1], RWD), c2Volumes[n - 1])
  )
  const c2Claimed = units(3_200 + 4_150 + 3_870 + 2_740 - 1_520.5, RWD)
  applyClaimToShards(c2Epochs, c2Claimed)

  const c1Funded = units(250_000, DEMO)
  const c1: CampaignRecord = {
    id: c1Id,
    sponsor: DEMO_SPONSOR,
    rewardAsset: DEMO,
    funded: c1Funded,
    feesPaid: protocolFee(c1Funded, FEE_BPS),
    pool: units(250_000 - 38_400, DEMO),
    claimed: units(38_400, DEMO),
    unclaimed: units(41_250, DEMO),
    unclaimedCount: 57,
    recovered: 0n,
    withdrawn: units(1_200, DEMO),
    vestCliffMs: 7 * DAY,
    vestDurationMs: 90 * DAY,
    recoveryAfterMs: 30 * DAY,
    claimDeadline: now + 62 * DAY,
    minClaimWindowMs: 14 * DAY,
    epochs: c1Epochs,
    createdAt: c1Start,
    closed: false,
    claimTxs: seedClaimTxs(c1Id, c1Epochs),
  }

  const c2Total = units(20_000, RWD)
  const c2: CampaignRecord = {
    id: c2Id,
    sponsor: DEMO_SPONSOR,
    rewardAsset: RWD,
    funded: c2Total,
    feesPaid: protocolFee(c2Total, FEE_BPS),
    pool: c2Total - c2Claimed,
    claimed: c2Claimed,
    unclaimed: units(1_520.5, RWD),
    unclaimedCount: 6,
    recovered: 0n,
    withdrawn: units(7_800, RWD),
    vestCliffMs: 0,
    vestDurationMs: 60 * DAY,
    recoveryAfterMs: 30 * DAY,
    claimDeadline: now - 5 * DAY,
    minClaimWindowMs: 7 * DAY,
    epochs: c2Epochs,
    createdAt: c2Start,
    closed: false,
    claimTxs: seedClaimTxs(c2Id, c2Epochs),
  }

  const c3Funded = units(5_000, ADA)
  const c3: CampaignRecord = {
    id: c3Id,
    sponsor: DEMO_SPONSOR,
    rewardAsset: ADA,
    funded: c3Funded,
    feesPaid: protocolFee(c3Funded, FEE_BPS),
    pool: c3Funded,
    claimed: 0n,
    unclaimed: 0n,
    unclaimedCount: 0,
    recovered: 0n,
    withdrawn: 0n,
    vestCliffMs: 0,
    vestDurationMs: 30 * DAY,
    recoveryAfterMs: 30 * DAY,
    claimDeadline: now + 40 * DAY,
    minClaimWindowMs: 7 * DAY,
    epochs: [epochRow(c3Id, 1, c3Start, 7 * DAY, "open", 0, 0n, 0)],
    createdAt: c3Start,
    closed: false,
    claimTxs: [],
  }

  for (const c of [c1, c2]) {
    for (const e of c.epochs) if (e.status !== "open") writeAllocationFile(files, c.id, e, c.rewardAsset)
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

  const grant = (campaign: CampaignRecord, participant: string, total: number, withdrawn: number, vestStart: number): Grant => {
    const start = vestStart + campaign.vestCliffMs
    return {
      ref: `${randomHex(32)}#${Math.floor(Math.random() * 4)}`,
      campaignId: campaign.id,
      rewardAsset: campaign.rewardAsset,
      participant,
      total: units(total, campaign.rewardAsset),
      vested: 0n,
      withdrawn: units(withdrawn, campaign.rewardAsset),
      vestStart,
      start,
      end: start + campaign.vestDurationMs,
      recoveryTime: start + campaign.vestDurationMs + campaign.recoveryAfterMs,
    }
  }

  const grants: Grant[] = [
    grant(c1, DEMO_PARTICIPANT, 2_000, 0, c1Start + 9 * DAY),
    // Fully vested a little over two weeks ago, so its recovery time is still ahead.
    grant(c2, DEMO_PARTICIPANT, 640, 400, now - 75 * DAY),
    // Other participants' grants whose recovery time has passed, for the sponsor's recovery list.
    grant(c2, OTHER_PARTICIPANTS[0], 900, 300, now - 100 * DAY),
    grant(c2, OTHER_PARTICIPANTS[1], 1_250, 0, now - 95 * DAY),
  ]

  return { campaigns: [c1, c2, c3], allocations, pendingAllocations, grants, files }
}

/** Where the edge-case allocation file lives: a URL the mock can't serve, so Verify shows a fetch error. */
const UNREACHABLE_FILE = "https://files.accrue.example/allocations/campaign-c4d8e2f6a0b4c8d2e6f0a4b8c2d6e0f4a8b2c6d0e4f8a2b6c0d4e8f2a6b0c4/epoch-2.json"

/**
 * Campaigns that stress the layout, added with ?mock=edge in dev: 50 epochs,
 * an epoch split over 240 shards, and a long ticker whose second allocation
 * file can't be fetched.
 */
function seedEdge(now: number, files: Map<string, Uint8Array>): CampaignRecord[] {
  const base = (id: string, asset: RewardAsset, epochs: Epoch[], funded: number, extra: Partial<CampaignRecord> = {}): CampaignRecord => {
    const claimed = epochs.flatMap((e) => e.shards).reduce((s, x) => s + x.claimed, 0n)
    const published = epochs.filter((e) => e.status === "published").reduce((s, e) => s + e.allocated, 0n)
    const f = units(funded, asset)
    return {
      id,
      sponsor: DEMO_SPONSOR,
      rewardAsset: asset,
      funded: f,
      feesPaid: protocolFee(f, FEE_BPS),
      pool: f - claimed,
      claimed,
      unclaimed: published - claimed,
      unclaimedCount: Math.max(0, epochs.filter((e) => e.status === "published").reduce((s, e) => s + e.participants, 0) - epochs.length * 10),
      recovered: 0n,
      withdrawn: claimed / 3n,
      vestCliffMs: 7 * DAY,
      vestDurationMs: 90 * DAY,
      recoveryAfterMs: 30 * DAY,
      claimDeadline: now + 60 * DAY,
      minClaimWindowMs: 14 * DAY,
      epochs,
      createdAt: epochs[0].startsAt,
      closed: false,
      claimTxs: seedClaimTxs(id, epochs),
      ...extra,
    }
  }

  const fiftyId = "a0f4b8c2d6e0a4f8b2c6d0e4a8f2b6c0d4e8a2f6b0c4d8e2a6f0b4c8d2e050"
  const start50 = now - 50 * 7 * DAY - 3 * DAY
  const fifty = Array.from({ length: 50 }, (_, i) =>
    epochRow(fiftyId, i + 1, start50 + i * 7 * DAY, 7 * DAY, i < 48 ? "published" : i === 48 ? "ready" : "open", 30 + ((i * 37) % 90), units(i === 49 ? 0 : 20_000 + ((i * 4_100) % 26_000), DEMO), i === 49 ? 0 : 900_000 + ((i * 230_000) % 3_100_000))
  )
  for (const e of fifty.slice(0, 40)) applyClaimToShards(fifty, e.allocated - (e.epoch > 30 ? e.allocated / 3n : 0n), e.epoch)

  const shardsId = "b1c5d9e3a7f1b5c9d3e7a1f5b9c3d7e1a5f9b3c7d1e5a9f3b7c1d5e9a3f7b240"
  const startS = now - 20 * DAY
  const shardEpochs = [
    epochRow(shardsId, 1, startS, 7 * DAY, "published", 3_840, units(960_000, DEMO), 48_000_000),
    epochRow(shardsId, 2, startS + 7 * DAY, 7 * DAY, "published", 12, units(4_000, DEMO), 210_000),
    epochRow(shardsId, 3, startS + 14 * DAY, 7 * DAY, "open", 0, 0n, 0),
  ]
  applyClaimToShards(shardEpochs, units(612_000, DEMO), 1)

  const LP: RewardAsset = { kind: "token", policyId: "c4d8e2f6a0b4c8d2e6f0a4b8c2d6e0f4a8b2c6d0e4f8a2b6c0d4e8f2", assetName: "4d75", ticker: "MuesliSwap_LP_ADA_iUSD_v2", decimals: 6 }
  const tickerId = "c4d8e2f6a0b4c8d2e6f0a4b8c2d6e0f4a8b2c6d0e4f8a2b6c0d4e8f2a6b0c4"
  const startT = now - 16 * DAY
  const tickerEpochs = [
    epochRow(tickerId, 1, startT, 7 * DAY, "published", 22, units(12_500, LP), 640_000),
    epochRow(tickerId, 2, startT + 7 * DAY, 7 * DAY, "published", 31, units(18_250.5, LP), 920_000),
    epochRow(tickerId, 3, startT + 14 * DAY, 7 * DAY, "open", 0, 0n, 0),
  ]
  applyClaimToShards(tickerEpochs, units(12_500, LP), 1)

  const records = [
    base(fiftyId, DEMO, fifty, 2_000_000),
    base(shardsId, DEMO, shardEpochs, 1_500_000),
    base(tickerId, LP, tickerEpochs, 100_000),
  ]
  for (const c of records) for (const e of c.epochs) if (e.status !== "open") writeAllocationFile(files, c.id, e, c.rewardAsset)
  tickerEpochs[1].allocationsUrl = UNREACHABLE_FILE
  return records
}

export interface MockOptions {
  /** Multiplies every delay. Tests pass 0. */
  latency?: number
  now?: () => number
  /** "edge" adds campaigns that stress the layout. The default demo data stays clean. */
  scenario?: "edge"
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
    if (options.scenario === "edge") this.state.campaigns.push(...seedEdge(this.now(), this.state.files))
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
    const { closed, withdrawn: _withdrawn, claimTxs: _claimTxs, ...rest } = record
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
      { asset: ADA, balance: units(12_480, ADA) },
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
    if (input.claimDeadline - input.minClaimWindowMs <= this.now()) {
      return Promise.reject(new Error("The claim window must end before the claim deadline."))
    }
    return this.submit(() => {
      const now = this.now()
      const id = randomHex(30)
      const fee = protocolFee(input.poolAmount, FEE_BPS)
      this.state.campaigns.push({
        id,
        sponsor: DEMO_SPONSOR,
        rewardAsset: input.rewardAsset,
        funded: input.poolAmount,
        feesPaid: fee,
        pool: input.poolAmount,
        claimed: 0n,
        unclaimed: 0n,
        unclaimedCount: 0,
        recovered: 0n,
        withdrawn: 0n,
        vestCliffMs: input.vestCliffMs,
        vestDurationMs: input.vestDurationMs,
        recoveryAfterMs: input.recoveryAfterMs,
        claimDeadline: input.claimDeadline,
        minClaimWindowMs: input.minClaimWindowMs,
        epochs: [epochRow(id, 1, now, 7 * DAY, "open", 0, 0n, 0)],
        createdAt: now,
        closed: false,
        claimTxs: [],
      })
      return { campaignId: id, feeAmount: fee }
    })
  }

  publishEpoch(campaignId: string, epoch: number): Promise<TxResult> {
    return this.submit(() => {
      const c = this.record(campaignId)
      const e = c.epochs.find((x) => x.epoch === epoch)
      if (!e || e.status !== "ready") throw new Error(`Epoch ${epoch} has no allocations to publish.`)
      if (this.now() >= c.claimDeadline - c.minClaimWindowMs) {
        throw new Error("Too close to the claim deadline to publish: participants would have less than the claim window.")
      }
      e.status = "published"
      e.shards = makeShards(e.allocated, shardCount(e.participants))
      e.allocationsRoot = hash(`root:${campaignId}:${epoch}`)
      c.unclaimed += e.allocated
      c.unclaimedCount += e.participants
      const moving = this.state.pendingAllocations.filter((a) => a.campaignId === campaignId && a.epoch === epoch)
      this.state.pendingAllocations = this.state.pendingAllocations.filter((a) => !moving.includes(a))
      this.state.allocations.push(...moving.map((a) => ({ ...a, vestStart: this.now() })))
      return {}
    }).then((r) => {
      const e = this.record(campaignId).epochs.find((x) => x.epoch === epoch)
      if (e) {
        e.txHash = r.txHash
        this.record(campaignId).claimTxs.push({ kind: "publish", epoch, txHash: r.txHash })
      }
      return r
    })
  }

  claim(campaignId: string, participant?: string): Promise<ClaimResult> {
    let firstEpoch = 0
    return this.submit(() => {
      const c = this.record(campaignId)
      firstEpoch = c.epochs.find((e) => e.shards.some((s) => s.claimed < s.allocated))?.epoch ?? 0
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
      for (const a of batch) applyClaimToShards(c.epochs, a.amount, a.epoch)
      if (participant === undefined) {
        const demoLeft = this.state.allocations.filter((a) => a.campaignId === campaignId).reduce((s, a) => s + a.amount, 0n)
        const othersCount = c.unclaimedCount - this.state.allocations.filter((a) => a.campaignId === campaignId).length
        const take = Math.min(othersCount, CLAIM_BATCH_SIZE - count)
        if (take > 0) {
          const othersAmount = c.unclaimed - demoLeft
          const othersTaken = take === othersCount ? othersAmount : (othersAmount * BigInt(take)) / BigInt(othersCount)
          applyClaimToShards(c.epochs, othersTaken)
          amount += othersTaken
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
          withdrawn: 0n,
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
    }).then((r) => {
      this.record(campaignId).claimTxs.push({ kind: "claim", epoch: firstEpoch, txHash: r.txHash })
      return r
    })
  }

  topUp(campaignId: string, amount: bigint): Promise<TopUpResult> {
    return this.submit(() => {
      const c = this.record(campaignId)
      if (c.closed) throw new Error("This campaign is closed.")
      if (this.now() >= c.claimDeadline) throw new Error("The claim deadline has passed.")
      const fee = protocolFee(amount, FEE_BPS)
      c.pool += amount
      c.funded += amount
      c.feesPaid += fee
      return { feeAmount: fee }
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

  withdraw(grantRef: string): Promise<WithdrawResult> {
    return this.submit(() => {
      const g = this.state.grants.find((x) => x.ref === grantRef)
      if (!g) throw new Error("No grant with this reference.")
      const available = vestedAmount(g, this.now()) - g.withdrawn
      if (available <= 0n) throw new Error("Nothing in this grant has vested yet.")
      g.withdrawn += available
      this.record(g.campaignId).withdrawn += available
      return { amount: available }
    })
  }

  listRecoverableGrants(campaignId: string): Promise<RecoverableGrant[]> {
    return this.read(() => {
      const now = this.now()
      return this.state.grants
        .filter((g) => g.campaignId === campaignId && g.total > g.withdrawn)
        .map((g) => ({ ...g, vested: vestedAmount(g, now), remaining: g.total - g.withdrawn }))
        .sort((a, b) => a.recoveryTime - b.recoveryTime)
    })
  }

  recoverGrant(grantRef: string): Promise<RecoverGrantResult> {
    return this.submit(() => {
      const g = this.state.grants.find((x) => x.ref === grantRef)
      if (!g) throw new Error("No grant with this reference.")
      if (this.now() < g.recoveryTime) throw new Error("This grant's recovery time has not passed yet.")
      const amount = g.total - g.withdrawn
      if (amount <= 0n) throw new Error("This grant holds nothing to recover.")
      this.state.grants = this.state.grants.filter((x) => x !== g)
      this.record(g.campaignId).recovered += amount
      return { amount }
    })
  }

  getCampaignReport(campaignId: string): Promise<CampaignReport | null> {
    return this.read(() => {
      const c = this.state.campaigns.find((x) => x.id === campaignId)
      if (!c) return null
      return {
        campaign: this.view(c),
        byEpoch: lifecycleByEpoch(c.epochs, c.withdrawn, c.recovered, c.closed),
        shardTxs: c.claimTxs,
        activityUnit: ACTIVITY_UNIT,
      }
    })
  }

  fetchAllocationFile(url: string): Promise<Uint8Array> {
    return this.read(() => {
      const bytes = this.state.files.get(url)
      if (!bytes && url.startsWith("https://")) throw new Error(`GET ${url} failed: 503 Service Unavailable`)
      if (!bytes) throw new Error("The allocation file is not available.")
      return bytes
    }, 300)
  }
}
