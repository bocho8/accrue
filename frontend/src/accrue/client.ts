// The seam between the UI and the Accrue off-chain library.
//
// The off-chain builders (createCampaign, publishEpoch, claimBatch, topUp,
// closeCampaign) do not exist yet, so the UI talks to this interface only.
// MockAccrueClient fills it with demo data today. LiveAccrueClient will wrap
// the off-chain library and the connected wallet once it lands.
//
// Every amount is a bigint in the reward asset's smallest unit. Every time is
// POSIX milliseconds, matching the campaign datum on chain.

/**
 * What a campaign pays out: ada, or a native token whose `decimals` come from
 * the token registry. Ada has an empty policy ID and asset name, ticker ₳ and
 * 6 decimals (lovelace).
 */
export interface RewardAsset {
  kind: "ada" | "token"
  policyId: string
  /** Hex-encoded asset name. */
  assetName: string
  ticker: string
  decimals: number
}

export const ADA: RewardAsset = { kind: "ada", policyId: "", assetName: "", ticker: "₳", decimals: 6 }

/** Claims per transaction, until the devnet budget measurement gives the real cap. */
export const CLAIM_BATCH_SIZE = 20

export type EpochStatus = "open" | "ready" | "published"

/**
 * A published epoch's allocations are split over K shards, each its own trie
 * on chain, so claims against different shards don't contend.
 */
export interface Shard {
  index: number
  allocated: bigint
  claimed: bigint
}

export interface Epoch {
  epoch: number
  /** Window in which qualifying actions count toward this epoch. */
  startsAt: number
  endsAt: number
  /**
   * open: still earning. ready: allocations computed, not yet published.
   * published: allocations are in the allocation root.
   */
  status: EpochStatus
  participants: number
  /** Sum of this epoch's allocations. Zero while the epoch is open. */
  allocated: bigint
  /** Publish transaction, once published. */
  txHash?: string
  /** Empty until published. */
  shards: Shard[]
  /** Qualifying activity the indexer counted in this epoch, in the activity's own unit. */
  qualifyingVolume: bigint
  /** blake2b-256 of the allocation file, hex. Set once computed. */
  allocationsHash?: string
  /** Allocation root committed on chain, hex. Set once published. */
  allocationsRoot?: string
  /** Where anyone can download the allocation file to recompute the root. */
  allocationsUrl?: string
}

export type CampaignStatus = "active" | "closable" | "closed"

export interface Campaign {
  /** Campaign token unit (policy ID + asset name). Stable across the campaign's life. */
  id: string
  sponsor: string
  rewardAsset: RewardAsset
  /** What the reward pool holds now. */
  pool: bigint
  /** Everything ever added to the reward pool, excluding protocol fees. */
  funded: bigint
  /** Allocations published and not yet claimed. */
  unclaimed: bigint
  unclaimedCount: number
  /** Allocations already turned into grants. */
  claimed: bigint
  /** Protocol fees paid on every funding, at create and each top-up. */
  feesPaid: bigint
  /** Taken back by the sponsor from grants after their recovery time. */
  recovered: bigint
  vestCliffMs: number
  vestDurationMs: number
  recoveryAfterMs: number
  claimDeadline: number
  /**
   * Publishing must leave participants at least this long to claim, so no
   * epoch can be published after claimDeadline minus this window.
   */
  minClaimWindowMs: number
  epochs: Epoch[]
  status: CampaignStatus
  createdAt: number
}

/** One participant's earnings in one epoch, published and not yet claimed. */
export interface Allocation {
  campaignId: string
  rewardAsset: RewardAsset
  epoch: number
  participant: string
  amount: bigint
  /** Set by the sponsor at publish. The grant starts vesting at vestStart plus the cliff. */
  vestStart: number
  claimDeadline: number
}

/** An allocation locked under a linear vesting schedule for one participant. */
export interface Grant {
  /** Vesting UTxO reference, `txHash#index`. */
  ref: string
  campaignId: string
  rewardAsset: RewardAsset
  participant: string
  total: bigint
  /** Vested amount at the time of the read. Use vestingAt() for a live value. */
  vested: bigint
  /** Already withdrawn from the grant by the participant. */
  withdrawn: bigint
  /** The allocation's vest start. The cliff runs from here to `start`. */
  vestStart: number
  /** Vesting starts here (vest start plus cliff) and is linear until `end`. */
  start: number
  end: number
  /** After this time the sponsor may recover what the grant still holds. */
  recoveryTime: number
}

export interface FeeQuote {
  /** Amount that goes into the reward pool. */
  amount: bigint
  /** Protocol fee, paid on top of the amount. */
  fee: bigint
  feeBps: number
  /** amount + fee: what leaves the sponsor's wallet, before network fees. */
  total: bigint
}

export interface TxResult {
  txHash: string
}

export interface CreateCampaignInput {
  rewardAsset: RewardAsset
  poolAmount: bigint
  vestCliffMs: number
  vestDurationMs: number
  recoveryAfterMs: number
  claimDeadline: number
  minClaimWindowMs: number
}

export interface CreateCampaignResult extends TxResult {
  campaignId: string
  feeAmount: bigint
}

export interface ClaimResult extends TxResult {
  /** Allocations turned into grants by this transaction. */
  claimedCount: number
  claimedAmount: bigint
}

export interface TopUpResult extends TxResult {
  feeAmount: bigint
}

export interface CloseResult extends TxResult {
  /** What the reward pool returned to the sponsor. */
  returned: bigint
}

export interface WithdrawResult extends TxResult {
  amount: bigint
}

export interface RecoverGrantResult extends TxResult {
  /** What the grant still held, now back with the sponsor. */
  amount: bigint
}

/** A grant in one of the sponsor's campaigns that still holds funds. */
export interface RecoverableGrant extends Grant {
  /** total minus withdrawn: what recovery would return. */
  remaining: bigint
}

/**
 * Where one published epoch's rewards are now, in the reward asset. The four
 * parts add up to what the epoch published.
 */
export interface EpochState {
  epoch: number
  /** Published, not yet claimed into grants. */
  unclaimed: bigint
  /** In grants, not yet withdrawn by participants. */
  vesting: bigint
  /** Withdrawn from grants by participants. */
  withdrawn: bigint
  /** Returned to the sponsor from grants after recovery time. */
  recovered: bigint
}

/** A transaction that spent the campaign's shard token: a publish or a claim batch. */
export interface ShardTx {
  kind: "publish" | "claim"
  epoch: number
  txHash: string
}

export interface CampaignReport {
  campaign: Campaign
  /** One entry per published epoch, oldest first. */
  byEpoch: EpochState[]
  /** Every publish and claim transaction, oldest first. */
  shardTxs: ShardTx[]
  /** Unit of the qualifying activity, such as the demo token deposited. */
  activityUnit: string
}

/** An asset the sponsor's wallet holds that can fund a campaign. */
export interface FundingAsset {
  asset: RewardAsset
  balance: bigint
}

export interface AccrueClient {
  readonly kind: "mock" | "live"

  listCampaigns(): Promise<Campaign[]>
  /** Resolves to null when no campaign has this ID. */
  getCampaign(id: string): Promise<Campaign | null>
  /** Assets in `owner`'s wallet that can fund a reward pool. */
  listFundingAssets(owner: string): Promise<FundingAsset[]>
  /** Reads the fee from the Settings UTxO. Rounds up, as the validator does. */
  quoteFee(amount: bigint): Promise<FeeQuote>

  createCampaign(input: CreateCampaignInput): Promise<CreateCampaignResult>
  publishEpoch(campaignId: string, epoch: number): Promise<TxResult>
  /**
   * Turns published allocations into grants. With a participant, claims only
   * theirs; without one, batches every unclaimed allocation the transaction
   * budget allows. Anyone may submit: grants always go to the participant.
   */
  claim(campaignId: string, participant?: string): Promise<ClaimResult>
  topUp(campaignId: string, amount: bigint): Promise<TopUpResult>
  /** Only valid after the claim deadline. */
  closeCampaign(campaignId: string): Promise<CloseResult>

  listAllocations(participant: string): Promise<Allocation[]>
  listGrants(participant: string): Promise<Grant[]>
  /** Withdraws the vested part of a grant the participant has not taken yet. */
  withdraw(grantRef: string): Promise<WithdrawResult>

  /** Grants from this campaign that still hold funds. Recoverable once their recoveryTime passes. */
  listRecoverableGrants(campaignId: string): Promise<RecoverableGrant[]>
  /** Sponsor only, after the grant's recovery time: takes back what it still holds. */
  recoverGrant(grantRef: string): Promise<RecoverGrantResult>

  /** Public, no wallet needed. Resolves to null when no campaign has this ID. */
  getCampaignReport(campaignId: string): Promise<CampaignReport | null>
  /** Raw bytes of an epoch's allocation file, to hash in the browser. */
  fetchAllocationFile(url: string): Promise<Uint8Array>
}
