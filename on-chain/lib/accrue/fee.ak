//// The protocol fee on every amount added to a reward pool.

use aiken/collection/list
use aiken/fuzz
use cardano/assets.{AssetName, Assets, PolicyId, from_lovelace, quantity_of}
use cardano/transaction.{Output}
use helpers.{
  alice_key, fee_address, fee_bps, plain_output, reward, reward_name,
  reward_policy, wallet_address,
}
use protocol_settings.{FeeParams}

/// The fee owed on `amount` at `fee_bps`, rounded up so splitting a funding
/// into many small top-ups never pays less than one large one.
pub fn due(amount: Int, fee_bps: Int) -> Int {
  ( amount * fee_bps + 9_999 ) / 10_000
}

test due_is_one_percent_of_round_amounts() {
  due(1_000_000, 100) == 10_000
}

test due_rounds_up_any_fraction() {
  and {
    due(1, 100) == 1,
    due(199, 100) == 2,
    due(200, 100) == 2,
    due(201, 100) == 3,
  }
}

test due_is_zero_for_zero_amount_or_rate() {
  due(0, 100) == 0 && due(5_000, 0) == 0
}

/// The fee is the smallest integer at or above `amount * fee_bps / 10000`.
test prop_due_is_the_ceiling(
  (amount, fee_bps) via fuzz.both(
    fuzz.int_between(0, 1_000_000_000_000_000),
    fuzz.int_between(0, 10_000),
  ),
) {
  let fee = due(amount, fee_bps)
  fee * 10_000 >= amount * fee_bps && ( fee - 1 ) * 10_000 < amount * fee_bps
}

/// Whether `outputs` pay the fee on `amount` of the reward asset to the fee
/// address. Payments may be split across several outputs.
pub fn is_paid(
  outputs: List<Output>,
  fee: FeeParams,
  reward: (PolicyId, AssetName),
  amount: Int,
) -> Bool {
  let (policy, name) = reward
  let paid = list.foldl(
    outputs,
    0,
    fn(output, sum) {
      if output.address == fee.fee_address {
        sum + quantity_of(output.value, policy, name)
      } else {
        sum
      }
    },
  )
  paid >= due(amount, fee.fee_bps)
}

fn fee_output(value: Assets) -> Output {
  plain_output(fee_address(), value)
}

const reward_asset = (reward_policy, reward_name)

fn params() -> FeeParams {
  FeeParams { fee_bps, fee_address: fee_address() }
}

test is_paid_with_exact_fee() {
  is_paid([fee_output(reward(10_000))], params(), reward_asset, 1_000_000)
}

test is_paid_with_fee_split_over_outputs() {
  is_paid(
    [fee_output(reward(4_000)), fee_output(reward(6_000))],
    params(),
    reward_asset,
    1_000_000,
  )
}

test is_not_paid_when_one_unit_short() {
  !is_paid([fee_output(reward(9_999))], params(), reward_asset, 1_000_000)
}

test is_not_paid_to_another_address() {
  !is_paid(
    [plain_output(wallet_address(alice_key), reward(10_000))],
    params(),
    reward_asset,
    1_000_000,
  )
}

test is_not_paid_in_another_asset() {
  !is_paid(
    [fee_output(from_lovelace(10_000_000))],
    params(),
    reward_asset,
    1_000_000,
  )
}
