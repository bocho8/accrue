//// Test fixtures: fixed hashes and builders for mock transactions. Nothing
//// here is used by a validator.

use accrue/campaign_token
use accrue/types.{Campaign, CampaignDatum, CampaignState, Shard, ShardState}
use aiken/interval.{Finite, Interval, IntervalBound}
use cardano/address.{Address, Credential, Script, VerificationKey}
use cardano/assets.{
  AssetName, Assets, PolicyId, add, from_asset, from_lovelace, merge,
}
use cardano/transaction.{
  InlineDatum, Input, NoDatum, Output, OutputReference, Transaction, placeholder,
}
use contracts_library/settings/types.{SettingsDatum} as settings_types
use contracts_library/vesting/types.{VestedAsset, VestingDatum} as vesting_types
use protocol_settings.{FeeParams, ProtocolSettings}

pub const campaign_hash =
  #"ca00000000000000000000000000000000000000000000000000000c"

pub const vesting_hash =
  #"7e00000000000000000000000000000000000000000000000000007e"

pub const reward_policy =
  #"4e00000000000000000000000000000000000000000000000000004e"

pub const reward_name = "PRIME"

pub const sponsor_key =
  #"5b00000000000000000000000000000000000000000000000000005b"

pub const alice_key =
  #"a1000000000000000000000000000000000000000000000000000001"

pub const bob_key = #"b0000000000000000000000000000000000000000000000000000002"

pub const fee_key = #"fe0000000000000000000000000000000000000000000000000000fe"

pub const settings_policy =
  #"5e00000000000000000000000000000000000000000000000000005e"

pub const settings_token_name = "settings"

pub const fee_bps = 100

pub fn fee_address() -> Address {
  address.from_verification_key(fee_key)
}

pub fn campaign_address() -> Address {
  address.from_script(campaign_hash)
}

pub fn vesting_address() -> Address {
  address.from_script(vesting_hash)
}

pub fn wallet_address(key: ByteArray) -> Address {
  address.from_verification_key(key)
}

pub fn sponsor() -> Credential {
  VerificationKey(sponsor_key)
}

pub fn alice() -> Credential {
  VerificationKey(alice_key)
}

pub fn bob() -> Credential {
  VerificationKey(bob_key)
}

pub fn script_participant() -> Credential {
  Script(#"5c0000000000000000000000000000000000000000000000000000c5")
}

pub fn reward(quantity: Int) -> Assets {
  from_asset(reward_policy, reward_name, quantity)
}

pub fn out_ref(index: Int) -> OutputReference {
  OutputReference {
    transaction_id: #"1111111111111111111111111111111111111111111111111111111111111111",
    output_index: index,
  }
}

pub fn output(address: Address, value: Assets, datum: Data) -> Output {
  Output {
    address,
    value: add(value, "", "", 2_000_000),
    datum: InlineDatum(datum),
    reference_script: None,
  }
}

pub fn plain_output(address: Address, value: Assets) -> Output {
  Output {
    address,
    value: add(value, "", "", 2_000_000),
    datum: NoDatum,
    reference_script: None,
  }
}

pub fn wallet_input(index: Int) -> Input {
  Input {
    output_reference: out_ref(index),
    output: plain_output(wallet_address(sponsor_key), from_lovelace(50_000_000)),
  }
}

/// The Settings UTxO as a reference input, holding the NFT of
/// `under_policy`.
pub fn settings_input_under(
  under_policy: PolicyId,
  name: AssetName,
  bps: Int,
) -> Input {
  let current: Data = ProtocolSettings {
    fee: FeeParams { fee_bps: bps, fee_address: fee_address() },
  }
  Input {
    output_reference: out_ref(99),
    output: Output {
      address: address.from_script(under_policy),
      value: from_lovelace(2_000_000) |> add(under_policy, name, 1),
      datum: InlineDatum(
        SettingsDatum { current, next: None, next_apply: None },
      ),
      reference_script: None,
    },
  }
}

pub fn settings_input() -> Input {
  settings_input_under(settings_policy, settings_token_name, fee_bps)
}

/// A validity range from `lower` to `upper`, both inclusive.
pub fn valid_between(lower: Int, upper: Int) -> Interval {
  Interval {
    lower_bound: IntervalBound { bound_type: Finite(lower), is_inclusive: True },
    upper_bound: IntervalBound { bound_type: Finite(upper), is_inclusive: True },
  }
}

pub const vest_cliff = 86_400_000

pub const vest_duration = 2_592_000_000

pub const recovery_after = 7_776_000_000

pub const claim_deadline = 1_800_000_000_000

/// 30 days.
pub const min_claim_window = 2_592_000_000

pub fn campaign_datum() -> Campaign {
  Campaign {
    sponsor: sponsor(),
    reward: (reward_policy, reward_name),
    vest_cliff,
    vest_duration,
    recovery_after,
    claim_deadline,
    min_claim_window,
  }
}

/// Stands in for blake2b_256 of the epoch-one allocation file.
pub const allocations_hash =
  #"a11a11a11a11a11a11a11a11a11a11a11a11a11a11a11a11a11a11a11a11a11a"

/// Shard 0 of epoch 1 of the helper campaign, at `allocations`.
pub fn shard_datum(allocations: ByteArray) -> Shard {
  Shard {
    campaign: campaign_id(),
    epoch: 1,
    shard: 0,
    allocations,
    allocations_hash,
    sponsor: sponsor(),
    reward: (reward_policy, reward_name),
    vest_cliff,
    vest_duration,
    recovery_after,
    claim_deadline,
  }
}

// ------------------------------------------------------------ campaign txs

/// The seed UTxO the helper campaign's Create spends.
pub fn seed() -> OutputReference {
  out_ref(0)
}

pub fn campaign_id() -> ByteArray {
  campaign_token.id(seed())
}

pub fn campaign_token(quantity: Int) -> Assets {
  from_asset(
    campaign_hash,
    campaign_token.campaign_name(campaign_id()),
    quantity,
  )
}

pub fn shard_token(quantity: Int) -> Assets {
  from_asset(campaign_hash, campaign_token.shard_name(campaign_id()), quantity)
}

/// A campaign or shard UTxO holding `pool` of `asset` and `token`.
pub fn state_output(datum: CampaignDatum, pool: Assets, token: Assets) -> Output {
  output(campaign_address(), merge(pool, token), datum)
}

pub fn campaign_output(datum: Campaign, pool: Int) -> Output {
  state_output(CampaignState(datum), reward(pool), campaign_token(1))
}

pub fn shard_output(datum: Shard, pool: Int) -> Output {
  state_output(ShardState(datum), reward(pool), shard_token(1))
}

/// The campaign UTxO being spent.
pub fn campaign_input(datum: Campaign, pool: Int) -> Input {
  Input { output_reference: out_ref(10), output: campaign_output(datum, pool) }
}

/// The shard UTxO being spent.
pub fn shard_input(datum: Shard, pool: Int) -> Input {
  Input { output_reference: out_ref(10), output: shard_output(datum, pool) }
}

/// A grant built from the spec formula, independent of `accrue/grant`.
pub fn grant_output(
  beneficiary: Credential,
  amount: Int,
  vest_start: Int,
) -> Output {
  let start_time = vest_start + vest_cliff
  let end_time = start_time + vest_duration
  output(
    vesting_address(),
    reward(amount),
    VestingDatum {
      beneficiary,
      locker: sponsor(),
      vesting: [
        VestedAsset { policy: reward_policy, name: reward_name, total: amount },
      ],
      start_time,
      end_time,
      recovery_time: end_time + recovery_after,
    },
  )
}

/// A time well before `claim_deadline`.
pub const now = 1_750_000_000_000

/// A transaction spending `state` plus a wallet input for fees, valid
/// for one hour from `now`.
pub fn spend_tx(state: Input, outputs: List<Output>) -> Transaction {
  Transaction {
    ..placeholder,
    inputs: [state, wallet_input(20)],
    outputs,
    validity_range: valid_between(now, now + 3_600_000),
  }
}

pub fn signed_by_sponsor(tx: Transaction) -> Transaction {
  Transaction { ..tx, extra_signatories: [sponsor_key] }
}

pub fn with_settings(tx: Transaction) -> Transaction {
  Transaction { ..tx, reference_inputs: [settings_input()] }
}

pub fn fee_output(quantity: Int) -> Output {
  plain_output(fee_address(), reward(quantity))
}
