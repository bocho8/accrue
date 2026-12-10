//// Grants: the ContractsLibrary linear vesting UTxOs a Claim creates.

use accrue/types.{Shard}
use aiken/crypto.{ScriptHash}
use aiken/fuzz
use cardano/address.{Address, Credential, Script}
use cardano/assets.{quantity_of}
use cardano/transaction.{InlineDatum, Output}
use contracts_library/vesting/types.{VestedAsset, VestingDatum} as vesting_types
use fixtures.{published_root}
use helpers.{
  alice, bob, output, plain_output, reward, reward_name, reward_policy,
  shard_datum, sponsor, vesting_address, vesting_hash,
}

/// Whether `output` is the grant of `amount` to `beneficiary` for an
/// allocation that started vesting at `vest_start`. The datum must equal the
/// one rebuilt from the shard's fixed fields, so a submitter cannot shorten
/// the schedule or swap the beneficiary or locker.
///
/// The output must hold at least `amount` of the reward. More is fine: with a
/// token reward the submitter adds min-ada, and with an ada reward that
/// min-ada adds to the same lovelace. The beneficiary takes any surplus on
/// their first vesting claim. The shard's own pool check caps what the shard
/// pays, so a surplus can only come from the submitter.
pub fn pays(
  output: Output,
  vesting_hash: ScriptHash,
  shard: Shard,
  beneficiary: Credential,
  amount: Int,
  vest_start: Int,
) -> Bool {
  let (policy, name) = shard.reward
  let datum: Data = schedule_datum(shard, beneficiary, amount, vest_start)
  and {
    output.address == Address {
      payment_credential: Script(vesting_hash),
      stake_credential: None,
    },
    output.datum == InlineDatum(datum),
    quantity_of(output.value, policy, name) >= amount,
  }
}

/// The vesting datum of a grant: the allocation's `vest_start` plus the
/// campaign's cliff, duration and recovery window, as copied into the shard.
pub fn schedule_datum(
  shard: Shard,
  beneficiary: Credential,
  amount: Int,
  vest_start: Int,
) -> VestingDatum {
  let (policy, name) = shard.reward
  let start_time = vest_start + shard.vest_cliff
  let end_time = start_time + shard.vest_duration
  VestingDatum {
    beneficiary,
    locker: shard.sponsor,
    vesting: [VestedAsset { policy, name, total: amount }],
    start_time,
    end_time,
    recovery_time: end_time + shard.recovery_after,
  }
}

// Known-good schedule for vest_start 1_700_000_000_000 with the helper
// campaign: 1 day cliff, 30 day vesting, 90 day recovery window.
fn alice_grant_datum() -> VestingDatum {
  VestingDatum {
    beneficiary: alice(),
    locker: sponsor(),
    vesting: [
      VestedAsset { policy: reward_policy, name: reward_name, total: 500 },
    ],
    start_time: 1_700_086_400_000,
    end_time: 1_702_678_400_000,
    recovery_time: 1_710_454_400_000,
  }
}

fn pays_alice(o: Output) -> Bool {
  pays(
    o,
    vesting_hash,
    shard_datum(published_root),
    alice(),
    500,
    1_700_000_000_000,
  )
}

test pays_grant_with_rebuilt_datum() {
  pays_alice(output(vesting_address(), reward(500), alice_grant_datum()))
}

test rejects_grant_to_another_beneficiary() {
  !pays_alice(
    output(
      vesting_address(),
      reward(500),
      VestingDatum { ..alice_grant_datum(), beneficiary: bob() },
    ),
  )
}

test rejects_grant_outside_vesting_script() {
  !pays_alice(
    output(
      address.from_verification_key(
        #"a1000000000000000000000000000000000000000000000000000001",
      ),
      reward(500),
      alice_grant_datum(),
    ),
  )
}

test rejects_grant_at_vesting_script_with_a_stake_credential() {
  let staked = Address {
    payment_credential: Script(vesting_hash),
    stake_credential: Some(address.Inline(Script(vesting_hash))),
  }
  !pays_alice(output(staked, reward(500), alice_grant_datum()))
}

test rejects_grant_holding_less_than_the_amount() {
  !pays_alice(output(vesting_address(), reward(499), alice_grant_datum()))
}

test pays_grant_with_surplus_from_the_submitter() {
  pays_alice(output(vesting_address(), reward(501), alice_grant_datum()))
}

test pays_ada_grant_holding_at_least_the_amount() {
  let shard = Shard { ..shard_datum(published_root), reward: ("", "") }
  let datum = schedule_datum(shard, alice(), 5_000_000, 1_700_000_000_000)
  let pays_ada = fn(lovelace) {
    pays(
      Output {
        address: vesting_address(),
        value: assets.from_lovelace(lovelace),
        datum: InlineDatum(datum),
        reference_script: None,
      },
      vesting_hash,
      shard,
      alice(),
      5_000_000,
      1_700_000_000_000,
    )
  }
  pays_ada(5_000_000) && pays_ada(6_000_000) && !pays_ada(4_999_999)
}

test rejects_grant_without_inline_datum() {
  !pays_alice(plain_output(vesting_address(), reward(500)))
}

test rejects_grant_with_another_locker() {
  !pays_alice(
    output(
      vesting_address(),
      reward(500),
      VestingDatum { ..alice_grant_datum(), locker: alice() },
    ),
  )
}

fn any_schedule() -> Fuzzer<(Int, Int, Int, Int)> {
  fuzz.map4(
    fuzz.int_between(0, 1_000_000_000_000),
    fuzz.int_between(1, 1_000_000_000_000),
    fuzz.int_between(1, 1_000_000_000_000),
    fuzz.int_between(0, 2_000_000_000_000),
    fn(a, b, c, d) { (a, b, c, d) },
  )
}

fn any_shift() -> Fuzzer<(Int, Int, Int)> {
  fuzz.map3(
    fuzz.int_between(0, 2_000_000_000_000),
    fuzz.int_between(0, 2),
    fuzz.either(
      fuzz.int_between(-1_000_000_000, -1),
      fuzz.int_between(1, 1_000_000_000),
    ),
    fn(a, b, c) { (a, b, c) },
  )
}

/// Any schedule the campaign allows yields a datum the vesting script can
/// both claim and recover: start < end < recovery.
test prop_schedule_is_well_formed(
  (cliff, duration, recovery, vest_start) via any_schedule(),
) {
  let campaign = Shard {
    ..shard_datum(published_root),
    vest_cliff: cliff,
    vest_duration: duration,
    recovery_after: recovery,
  }
  let datum = schedule_datum(campaign, alice(), 10, vest_start)
  and {
    datum.start_time == vest_start + cliff,
    datum.start_time < datum.end_time,
    datum.end_time < datum.recovery_time,
    datum.end_time - datum.start_time == duration,
    datum.recovery_time - datum.end_time == recovery,
  }
}

/// Moving any schedule boundary by any nonzero amount is rejected, which is
/// what stops a submitter from shortening a grant's vesting.
test prop_shifted_schedule_is_rejected(
  (vest_start, field, shift) via any_shift(),
) {
  let campaign = shard_datum(published_root)
  let honest = schedule_datum(campaign, alice(), 500, vest_start)
  let forged = if field == 0 {
    VestingDatum { ..honest, start_time: honest.start_time + shift }
  } else if field == 1 {
    VestingDatum { ..honest, end_time: honest.end_time + shift }
  } else {
    VestingDatum { ..honest, recovery_time: honest.recovery_time + shift }
  }
  let pays_with = fn(datum: VestingDatum) {
    pays(
      output(vesting_address(), reward(500), datum),
      vesting_hash,
      campaign,
      alice(),
      500,
      vest_start,
    )
  }
  pays_with(honest) && !pays_with(forged)
}
