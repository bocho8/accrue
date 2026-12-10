//// Datums and redeemers of the `campaign` validator. Off-chain code mirrors
//// these shapes byte for byte through the blueprint.

use aiken/merkle_patricia_forestry.{Proof}
use cardano/address.{Credential}
use cardano/assets.{AssetName, PolicyId}
use cardano/transaction.{OutputReference}

/// The campaign UTxO: the unpublished part of the reward pool. Fixed at
/// Create. Shards copy the schedule fields, so every grant of the campaign
/// gets the same schedule.
pub type Campaign {
  sponsor: Credential,
  /// `("", "")` for ada.
  reward: (PolicyId, AssetName),
  /// ms added to an allocation's `vest_start` to get the grant's start.
  vest_cliff: Int,
  /// ms from grant start to grant end.
  vest_duration: Int,
  /// ms from grant end to the grant's recovery time.
  recovery_after: Int,
  /// POSIX ms. Claims must happen before it, Close after it.
  claim_deadline: Int,
  /// ms. Publish must be valid only up to `claim_deadline - min_claim_window`,
  /// so every published allocation stays claimable for at least this long.
  min_claim_window: Int,
}

/// A shard UTxO: a slice of one epoch's allocations and the reward that pays
/// them. Only `allocations` changes after Publish.
pub type Shard {
  /// The campaign id: the 28 bytes both token names share.
  campaign: ByteArray,
  epoch: Int,
  /// Position of this shard among the epoch's shards, from 0.
  shard: Int,
  /// Root of the shard's allocation trie. 32 zero bytes once empty.
  allocations: ByteArray,
  /// blake2b_256 of the epoch's published allocation file. Anyone can fetch
  /// the file, check it against this hash and recompute every shard root.
  allocations_hash: ByteArray,
  sponsor: Credential,
  reward: (PolicyId, AssetName),
  vest_cliff: Int,
  vest_duration: Int,
  recovery_after: Int,
  claim_deadline: Int,
}

/// The inline datum of every UTxO at the `campaign` address. The token a UTxO
/// holds must match the constructor, so a datum alone proves nothing.
pub type CampaignDatum {
  CampaignState(Campaign)
  ShardState(Shard)
}

/// One allocation being claimed. The validator rebuilds the trie leaf from
/// these fields, so a claim cannot name a beneficiary or amount the sponsor
/// did not publish.
pub type ClaimItem {
  beneficiary: Credential,
  epoch: Int,
  amount: Int,
  vest_start: Int,
  /// Proof of the leaf against the root as left by the previous item.
  proof: Proof,
}

pub type CampaignRedeemer {
  /// Campaign. Moves reward from the pool into one new shard per root.
  /// `allocations_hash` goes into every shard of the epoch.
  Publish { epoch: Int, roots: List<ByteArray>, allocations_hash: ByteArray }
  /// Campaign. Adds `amount` to the pool and pays the protocol fee on it.
  TopUp { amount: Int }
  /// Shard. Turns allocations into grants.
  Claim { claims: List<ClaimItem> }
  /// Campaign or shard, after `claim_deadline`. Burns the token and frees
  /// what the UTxO holds for the sponsor.
  Close
}

/// Redeemer of the token policy, which is the `campaign` script's own mint
/// handler.
pub type TokenAction {
  /// Mint the campaign token whose id derives from `seed`, which must be
  /// spent.
  Create { seed: OutputReference }
  /// Mint shard tokens next to a campaign input. The campaign's Publish rules
  /// decide how many and where they go.
  MintShards
  /// Burn only. Every token lives at the campaign address, so a burn only
  /// happens next to a Claim or Close that allows it.
  Burn
}
