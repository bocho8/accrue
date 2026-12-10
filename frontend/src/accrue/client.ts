// The seam between the UI and the Accrue off-chain library.
//
// The off-chain builders (createCampaign, publishEpoch, claimBatch, topUp,
// closeCampaign) do not exist yet, so the UI talks to this interface only.
// MockAccrueClient fills it with demo data today. LiveAccrueClient will wrap
// the off-chain library and the connected wallet once it lands.
//
// Every amount is a bigint in the reward asset's smallest unit. Every time is
// POSIX milliseconds, matching the campaign datum on chain.

/** A native asset a campaign pays out. `decimals` comes from the token registry. */
export interface RewardAsset {
  policyId: string
  /** Hex-encoded asset name. */
  assetName: string
  ticker: string
  decimals: number
}

export type EpochStatus = "open" | "ready" | "published"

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
  vestCliffMs: number
  vestDurationMs: number
  recoveryAfterMs: number
  claimDeadline: number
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
  /** Already taken out of the grant by the participant. */
  claimed: bigint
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

export interface ClaimGrantResult extends TxResult {
  amount: bigint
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
  /** Takes the vested, unclaimed part of a grant. */
  claimGrant(grantRef: string): Promise<ClaimGrantResult>
}
