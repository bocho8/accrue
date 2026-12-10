use accrue/allocations
use accrue/campaign.{mint, spend}
use accrue/campaign_token.{shard_name} as token_names
use accrue/types.{
  Burn, Campaign, CampaignRedeemer, CampaignState, Claim, ClaimItem, Close,
  Create, MintShards, Publish, Shard, ShardState, TopUp,
}
use aiken/collection/list
use aiken/fuzz
use aiken/interval
use cardano/address.{Address, Inline, Script}
use cardano/assets.{add, from_asset, from_lovelace, merge}
use cardano/transaction.{InlineDatum, Input, Output, Transaction, placeholder}
use contracts_library/vesting/types.{VestedAsset, VestingDatum} as vesting_types
use fixtures.{
  after_alice_and_bob_root, alice_and_bob_claims, all_claimed_root, bench_claims,
  bench_root, bench_root_after_1, bench_root_after_10, bench_root_after_20,
  bench_root_after_5, published_root, script_participant_claim,
}
use helpers.{
  alice, allocations_hash, bob, campaign_address, campaign_datum, campaign_hash,
  campaign_input, campaign_output, campaign_token, claim_deadline, fee_output,
  grant_output, min_claim_window, now, out_ref, output, plain_output, reward,
  reward_policy, seed, settings_input_under, settings_policy,
  settings_token_name, shard_datum, shard_input, shard_output, shard_token,
  signed_by_sponsor, spend_tx, state_output, valid_between, vesting_address,
  vesting_hash, wallet_address, wallet_input, with_settings,
}

// ------------------------------------------------------------------ runners

fn run_mint(action, tx: Transaction) -> Bool {
  mint(settings_policy, settings_token_name, action, campaign_hash, tx)
}

fn run_spend(datum, redeemer: CampaignRedeemer, tx: Transaction) -> Bool {
  spend(
    vesting_hash,
    settings_policy,
    settings_token_name,
    Some(datum),
    redeemer,
    out_ref(10),
    tx,
  )
}

fn run_campaign(datum: Campaign, redeemer, tx) -> Bool {
  run_spend(CampaignState(datum), redeemer, tx)
}

fn run_shard(datum: Shard, redeemer, tx) -> Bool {
  run_spend(ShardState(datum), redeemer, tx)
}

// ------------------------------------------------------------------- Create

const pool = 1_000_000

fn create_tx(campaign: Output, fee_paid: Int) -> Transaction {
  Transaction {
    ..placeholder,
    inputs: [wallet_input(0)],
    reference_inputs: [helpers.settings_input()],
    outputs: [campaign, fee_output(fee_paid)],
    mint: campaign_token(1),
    validity_range: valid_between(now, now + 3_600_000),
  }
}

fn honest_create() -> Transaction {
  create_tx(campaign_output(campaign_datum(), pool), 10_000)
}

fn create_with(datum: Campaign) -> Bool {
  run_mint(
    Create { seed: seed() },
    create_tx(campaign_output(datum, pool), 10_000),
  )
}

test create_mints_a_campaign_and_pays_the_fee() {
  run_mint(Create { seed: seed() }, honest_create())
}

test create_fails_without_spending_the_seed() fail {
  run_mint(
    Create { seed: seed() },
    Transaction { ..honest_create(), inputs: [wallet_input(5)] },
  )
}

test create_fails_naming_another_seed() fail {
  run_mint(Create { seed: out_ref(5) }, honest_create())
}

test create_fails_when_the_token_name_is_not_the_seeds() fail {
  // Both UTxOs are spent, but the token is named after the other one.
  let tx = honest_create()
  run_mint(
    Create { seed: out_ref(5) },
    Transaction { ..tx, inputs: [wallet_input(5), ..tx.inputs] },
  )
}

test create_fails_minting_two_tokens() fail {
  run_mint(
    Create { seed: seed() },
    Transaction { ..honest_create(), mint: campaign_token(2) },
  )
}

test create_fails_minting_a_shard_token_too() fail {
  run_mint(
    Create { seed: seed() },
    Transaction {
      ..honest_create(),
      mint: campaign_token(1) |> merge(shard_token(1)),
    },
  )
}

test create_fails_when_the_fee_is_one_unit_short() fail {
  run_mint(
    Create { seed: seed() },
    create_tx(campaign_output(campaign_datum(), pool), 9_999),
  )
}

test create_fails_without_a_fee_output() fail {
  run_mint(
    Create { seed: seed() },
    Transaction {
      ..honest_create(),
      outputs: [campaign_output(campaign_datum(), pool)],
    },
  )
}

// Threat model: fake Settings UTxO.
test create_fails_against_a_fake_settings_utxo() fail {
  // Same datum, but the NFT comes from a policy anyone could mint under, and
  // it claims a 0% fee.
  run_mint(
    Create { seed: seed() },
    Transaction {
      ..honest_create(),
      outputs: [campaign_output(campaign_datum(), pool)],
      reference_inputs: [
        settings_input_under(reward_policy, settings_token_name, 0),
      ],
    },
  )
}

test create_fails_with_zero_vest_duration() {
  !create_with(Campaign { ..campaign_datum(), vest_duration: 0 })
}

test create_fails_with_zero_recovery_window() {
  !create_with(Campaign { ..campaign_datum(), recovery_after: 0 })
}

test create_fails_with_zero_claim_window() {
  !create_with(Campaign { ..campaign_datum(), min_claim_window: 0 })
}

test create_fails_with_negative_cliff() {
  !create_with(Campaign { ..campaign_datum(), vest_cliff: -1 })
}

test create_fails_with_a_deadline_inside_the_validity_range() {
  !create_with(Campaign { ..campaign_datum(), claim_deadline: now + 1_000 })
}

fn ada_campaign() -> Campaign {
  Campaign { ..campaign_datum(), reward: ("", "") }
}

/// A fee output of exactly `lovelace`, with no min-ada added on top.
fn ada_fee(lovelace: Int) -> Output {
  Output {
    address: helpers.fee_address(),
    value: from_lovelace(lovelace),
    datum: transaction.NoDatum,
    reference_script: None,
  }
}

test create_with_ada_as_reward() {
  // The whole lovelace balance is the pool, min-ada included, so the fee is
  // due on all of it. state_output adds 2 ada.
  let campaign = state_output(
    CampaignState(ada_campaign()),
    from_lovelace(98_000_000),
    campaign_token(1),
  )
  let tx = create_tx(campaign, 0)
  let with_fee = fn(fee) {
    Transaction { ..tx, outputs: [campaign, ada_fee(fee)] }
  }
  run_mint(Create { seed: seed() }, with_fee(1_000_000)) && !run_mint(
    Create { seed: seed() },
    with_fee(999_999),
  )
}

test create_fails_with_an_extra_asset_in_the_campaign() fail {
  run_mint(
    Create { seed: seed() },
    create_tx(
      state_output(
        CampaignState(campaign_datum()),
        reward(pool) |> add(#"01", "junk", 1),
        campaign_token(1),
      ),
      10_000,
    ),
  )
}

test create_fails_with_an_empty_pool() fail {
  run_mint(
    Create { seed: seed() },
    create_tx(campaign_output(campaign_datum(), 0), 0),
  )
}

test create_fails_with_a_shard_datum() fail {
  run_mint(
    Create { seed: seed() },
    create_tx(
      state_output(
        ShardState(shard_datum(published_root)),
        reward(pool),
        campaign_token(1),
      ),
      10_000,
    ),
  )
}

test create_fails_outside_the_campaign_address() fail {
  run_mint(
    Create { seed: seed() },
    create_tx(
      output(
        wallet_address(helpers.sponsor_key),
        reward(pool) |> merge(campaign_token(1)),
        CampaignState(campaign_datum()),
      ),
      10_000,
    ),
  )
}

test create_fails_alongside_a_campaign_input() fail {
  // A Create next to a TopUp would let one fee output count for both.
  let tx = honest_create()
  run_mint(
    Create { seed: seed() },
    Transaction {
      ..tx,
      inputs: [campaign_input(campaign_datum(), pool), ..tx.inputs],
    },
  )
}

test burn_allows_burning() {
  run_mint(
    Burn,
    Transaction {
      ..placeholder,
      mint: campaign_token(-1) |> merge(shard_token(-2)),
    },
  )
}

test burn_does_not_mint() fail {
  run_mint(
    Burn,
    Transaction {
      ..placeholder,
      mint: campaign_token(-1) |> merge(shard_token(1)),
    },
  )
}

// ------------------------------------------------------------------ Publish

/// Two shards: one with alice, bob and the script participant (1_000), one
/// that only bob and alice's claims left (another epoch-one slice).
fn publish_roots() -> List<ByteArray> {
  [published_root, after_alice_and_bob_root]
}

fn shard_n(index: Int, root: ByteArray) -> Shard {
  Shard { ..shard_datum(root), shard: index }
}

fn publish_outputs(left: Int) -> List<Output> {
  [
    campaign_output(campaign_datum(), left),
    shard_output(shard_n(0, published_root), 1_000),
    shard_output(shard_n(1, after_alice_and_bob_root), 200),
  ]
}

fn publish_tx(outputs: List<Output>) -> Transaction {
  Transaction {
    ..spend_tx(campaign_input(campaign_datum(), pool), outputs),
    mint: shard_token(2),
  }
}

fn honest_publish() -> Transaction {
  publish_tx(publish_outputs(pool - 1_200)) |> signed_by_sponsor
}

fn run_publish(tx: Transaction) -> Bool {
  run_campaign(
    campaign_datum(),
    Publish { epoch: 1, roots: publish_roots(), allocations_hash },
    tx,
  )
}

test publish_splits_the_pool_into_shards_when_the_sponsor_signs() {
  run_publish(honest_publish()) && run_mint(MintShards, honest_publish())
}

test publish_fails_with_an_allocations_hash_of_the_wrong_length() fail {
  run_campaign(
    campaign_datum(),
    Publish { epoch: 1, roots: publish_roots(), allocations_hash: #"a11a" },
    honest_publish(),
  )
}

test publish_fails_when_a_shard_carries_another_allocations_hash() fail {
  run_publish(
    publish_tx(
      [
        campaign_output(campaign_datum(), pool - 1_200),
        shard_output(
          Shard {
            ..shard_n(0, published_root),
            allocations_hash: #"0000000000000000000000000000000000000000000000000000000000000000",
          },
          1_000,
        ),
        shard_output(shard_n(1, after_alice_and_bob_root), 200),
      ],
    )
      |> signed_by_sponsor,
  )
}

test publish_fails_without_the_sponsor() fail {
  run_publish(publish_tx(publish_outputs(pool - 1_200)))
}

test publish_with_a_script_sponsor_needs_its_withdrawal() {
  let sponsor_script = Script(
    #"5d00000000000000000000000000000000000000000000000000005d",
  )
  let campaign = Campaign { ..campaign_datum(), sponsor: sponsor_script }
  let shard = fn(i, root) {
    Shard { ..shard_n(i, root), sponsor: sponsor_script }
  }
  let tx = Transaction {
    ..spend_tx(
      campaign_input(campaign, pool),
      [
        campaign_output(campaign, pool - 1_200),
        shard_output(shard(0, published_root), 1_000),
        shard_output(shard(1, after_alice_and_bob_root), 200),
      ],
    ),
    mint: shard_token(2),
  }
  let redeemer = Publish { epoch: 1, roots: publish_roots(), allocations_hash }
  !run_campaign(campaign, redeemer, tx) && run_campaign(
    campaign,
    redeemer,
    Transaction { ..tx, withdrawals: [Pair(sponsor_script, 0)] },
  )
}

fn publish_valid_until(upper: Int) -> Bool {
  run_publish(
    Transaction {
      ..honest_publish(),
      validity_range: valid_between(upper - 3_600_000, upper),
    },
  )
}

test publish_ending_exactly_one_claim_window_before_the_deadline() {
  publish_valid_until(claim_deadline - min_claim_window)
}

// Threat model: publish too close to the deadline. A sponsor who publishes
// and then closes straight after would leave no time to claim.
test publish_too_close_to_the_deadline_fails() fail {
  publish_valid_until(claim_deadline - min_claim_window + 1)
}

test publish_without_an_upper_validity_bound_fails() fail {
  run_publish(
    Transaction { ..honest_publish(), validity_range: interval.after(now) },
  )
}

test publish_fails_when_the_campaign_keeps_what_the_shards_hold() fail {
  // The shards hold 1_200 but the campaign only gave 1_199.
  run_publish(publish_tx(publish_outputs(pool - 1_199)) |> signed_by_sponsor)
}

test publish_fails_when_the_campaign_gives_more_than_the_shards_hold() fail {
  run_publish(publish_tx(publish_outputs(pool - 1_201)) |> signed_by_sponsor)
}

test publish_fails_with_a_shorter_schedule_in_a_shard() fail {
  run_publish(
    publish_tx(
      [
        campaign_output(campaign_datum(), pool - 1_200),
        shard_output(
          Shard { ..shard_n(0, published_root), vest_duration: 1 },
          1_000,
        ),
        shard_output(shard_n(1, after_alice_and_bob_root), 200),
      ],
    )
      |> signed_by_sponsor,
  )
}

test publish_fails_with_shards_out_of_order() fail {
  run_publish(
    publish_tx(
      [
        campaign_output(campaign_datum(), pool - 1_200),
        shard_output(shard_n(1, after_alice_and_bob_root), 200),
        shard_output(shard_n(0, published_root), 1_000),
      ],
    )
      |> signed_by_sponsor,
  )
}

test publish_fails_when_the_campaign_datum_changes() fail {
  run_publish(
    publish_tx(
      [
        campaign_output(
          Campaign { ..campaign_datum(), claim_deadline: claim_deadline + 1 },
          pool - 1_200,
        ),
        shard_output(shard_n(0, published_root), 1_000),
        shard_output(shard_n(1, after_alice_and_bob_root), 200),
      ],
    )
      |> signed_by_sponsor,
  )
}

test publish_fails_minting_a_spare_shard_token() fail {
  run_publish(Transaction { ..honest_publish(), mint: shard_token(3) })
}

test publish_fails_with_a_shard_outside_the_campaign_address() fail {
  run_publish(
    publish_tx(
      [
        campaign_output(campaign_datum(), pool - 1_200),
        output(
          wallet_address(helpers.sponsor_key),
          reward(1_000) |> merge(shard_token(1)),
          ShardState(shard_n(0, published_root)),
        ),
        shard_output(shard_n(1, after_alice_and_bob_root), 200),
      ],
    )
      |> signed_by_sponsor,
  )
}

test publish_fails_with_an_empty_shard() fail {
  run_campaign(
    campaign_datum(),
    Publish { epoch: 1, roots: [all_claimed_root], allocations_hash },
    Transaction {
      ..spend_tx(
        campaign_input(campaign_datum(), pool),
        [
          campaign_output(campaign_datum(), pool - 1),
          shard_output(shard_n(0, all_claimed_root), 1),
        ],
      ),
      mint: shard_token(1),
    }
      |> signed_by_sponsor,
  )
}

test publish_fails_with_no_shards() fail {
  run_campaign(
    campaign_datum(),
    Publish { epoch: 1, roots: [], allocations_hash },
    spend_tx(
      campaign_input(campaign_datum(), pool),
      [campaign_output(campaign_datum(), pool)],
    )
      |> signed_by_sponsor,
  )
}

test mint_shards_fails_without_a_campaign_input() fail {
  run_mint(
    MintShards,
    Transaction { ..honest_publish(), inputs: [wallet_input(20)] },
  )
}

test mint_shards_fails_for_another_campaigns_shard_token() fail {
  run_mint(
    MintShards,
    Transaction {
      ..honest_publish(),
      mint: from_asset(campaign_hash, shard_name(#"00"), 2),
    },
  )
}

test mint_shards_fails_next_to_a_shard_input() fail {
  // A shard holds a shard token, not a campaign token.
  run_mint(
    MintShards,
    Transaction {
      ..honest_publish(),
      inputs: [shard_input(shard_datum(published_root), 1_000)],
    },
  )
}

// -------------------------------------------------------------------- Claim

const shard_pool = 1_000

fn alice_claim() -> ClaimItem {
  expect [a, _] = alice_and_bob_claims()
  a
}

fn grant_for(item: ClaimItem) -> Output {
  grant_output(item.beneficiary, item.amount, item.vest_start)
}

/// A claim batch against a shard at `root` holding `shard_pool`, leaving
/// `new_pool` in the continuing shard at `new_root`.
fn claim_tx(
  root: ByteArray,
  new_root: ByteArray,
  new_pool: Int,
  grants: List<Output>,
) -> Transaction {
  spend_tx(
    shard_input(shard_datum(root), shard_pool),
    [shard_output(shard_datum(new_root), new_pool), ..grants],
  )
}

fn root_after_alice() -> ByteArray {
  allocations.take(published_root, alice_claim())
}

fn alice_tx() -> Transaction {
  claim_tx(
    published_root,
    root_after_alice(),
    shard_pool - 500,
    [grant_for(alice_claim())],
  )
}

fn claim_alice(tx: Transaction) -> Bool {
  run_shard(shard_datum(published_root), Claim { claims: [alice_claim()] }, tx)
}

test claim_one_allocation_without_any_signature() {
  claim_alice(alice_tx())
}

test claim_a_batch_of_two_in_order() {
  run_shard(
    shard_datum(published_root),
    Claim { claims: alice_and_bob_claims() },
    claim_tx(
      published_root,
      after_alice_and_bob_root,
      shard_pool - 800,
      [
        grant_output(alice(), 500, 1_700_000_000_000),
        grant_output(bob(), 300, 1_700_000_000_000),
      ],
    ),
  )
}

test claim_a_batch_fails_with_grants_out_of_order() fail {
  run_shard(
    shard_datum(published_root),
    Claim { claims: alice_and_bob_claims() },
    claim_tx(
      published_root,
      after_alice_and_bob_root,
      shard_pool - 800,
      [
        grant_output(bob(), 300, 1_700_000_000_000),
        grant_output(alice(), 500, 1_700_000_000_000),
      ],
    ),
  )
}

// Threat model: claim the same leaf twice.
test claim_replayed_against_the_new_root_fails() fail {
  // Alice's leaf is gone from the root, so her old proof no longer matches.
  let root = root_after_alice()
  run_shard(
    shard_datum(root),
    Claim { claims: [alice_claim()] },
    claim_tx(root, root, shard_pool - 500, [grant_for(alice_claim())]),
  )
}

test claim_the_same_leaf_twice_in_one_batch_fails() fail {
  run_shard(
    shard_datum(published_root),
    Claim { claims: [alice_claim(), alice_claim()] },
    claim_tx(
      published_root,
      root_after_alice(),
      shard_pool - 1_000,
      [grant_for(alice_claim()), grant_for(alice_claim())],
    ),
  )
}

// Threat model: redirect a claim to another address.
test claim_redirected_to_another_beneficiary_fails() fail {
  claim_alice(
    claim_tx(
      published_root,
      root_after_alice(),
      shard_pool - 500,
      [grant_output(bob(), 500, 1_700_000_000_000)],
    ),
  )
}

test claim_paid_to_a_wallet_instead_of_vesting_fails() fail {
  claim_alice(
    claim_tx(
      published_root,
      root_after_alice(),
      shard_pool - 500,
      [plain_output(wallet_address(helpers.alice_key), reward(500))],
    ),
  )
}

// Threat model: shorten the vesting schedule. The property version is in
// accrue/grant.
test claim_with_a_shortened_schedule_fails() fail {
  let honest = grant_for(alice_claim())
  expect InlineDatum(raw) = honest.datum
  expect datum: VestingDatum = raw
  let short = VestingDatum { ..datum, end_time: datum.start_time + 1 }
  claim_alice(
    claim_tx(
      published_root,
      root_after_alice(),
      shard_pool - 500,
      [Output { ..honest, datum: InlineDatum(short) }],
    ),
  )
}

// Threat model: drain the pool alongside a claim.
test claim_that_drains_more_than_the_claimed_sum_fails() fail {
  claim_alice(
    claim_tx(
      published_root,
      root_after_alice(),
      shard_pool - 501,
      [grant_for(alice_claim())],
    ),
  )
}

test claim_may_leave_more_in_the_shard_than_needed() {
  claim_alice(
    claim_tx(
      published_root,
      root_after_alice(),
      shard_pool,
      [grant_for(alice_claim())],
    ),
  )
}

test claim_that_keeps_the_old_root_fails() fail {
  claim_alice(
    claim_tx(
      published_root,
      published_root,
      shard_pool - 500,
      [grant_for(alice_claim())],
    ),
  )
}

test claim_that_changes_the_allocations_hash_fails() fail {
  let tx = alice_tx()
  expect [_, ..grants] = tx.outputs
  claim_alice(
    Transaction {
      ..tx,
      outputs: [
        shard_output(
          Shard { ..shard_datum(root_after_alice()), allocations_hash: #"" },
          shard_pool - 500,
        ),
        ..grants
      ],
    },
  )
}

test claim_that_changes_the_shard_index_fails() fail {
  let tx = alice_tx()
  expect [_, ..grants] = tx.outputs
  claim_alice(
    Transaction {
      ..tx,
      outputs: [
        shard_output(
          Shard { ..shard_datum(root_after_alice()), shard: 7 },
          shard_pool - 500,
        ),
        ..grants
      ],
    },
  )
}

test claim_that_takes_the_shard_token_fails() fail {
  let tx = alice_tx()
  expect [_, ..grants] = tx.outputs
  claim_alice(
    Transaction {
      ..tx,
      outputs: [
        output(
          campaign_address(),
          reward(shard_pool - 500),
          ShardState(shard_datum(root_after_alice())),
        ),
        ..grants
      ],
    },
  )
}

test claim_that_takes_ada_from_the_shard_fails() fail {
  let tx = alice_tx()
  expect [continuing, ..grants] = tx.outputs
  claim_alice(
    Transaction {
      ..tx,
      outputs: [
        Output { ..continuing, value: add(continuing.value, "", "", -1) },
        ..grants
      ],
    },
  )
}

test claim_that_moves_the_shard_to_a_wallet_fails() fail {
  let tx = alice_tx()
  expect [continuing, ..grants] = tx.outputs
  claim_alice(
    Transaction {
      ..tx,
      outputs: [
        Output { ..continuing, address: wallet_address(helpers.alice_key) },
        ..grants
      ],
    },
  )
}

test claim_that_changes_the_shard_stake_credential_fails() fail {
  let tx = alice_tx()
  expect [continuing, ..grants] = tx.outputs
  claim_alice(
    Transaction {
      ..tx,
      outputs: [
        Output {
          ..continuing,
          address: Address {
            payment_credential: Script(campaign_hash),
            stake_credential: Some(Inline(alice())),
          },
        },
        ..grants
      ],
    },
  )
}

test claim_with_no_items_fails() fail {
  run_shard(
    shard_datum(published_root),
    Claim { claims: [] },
    claim_tx(published_root, published_root, shard_pool, []),
  )
}

// Threat model: claim after the deadline.
test claim_after_the_deadline_fails() fail {
  claim_alice(
    Transaction {
      ..alice_tx(),
      validity_range: valid_between(claim_deadline - 10, claim_deadline + 10),
    },
  )
}

test claim_without_an_upper_validity_bound_fails() fail {
  claim_alice(Transaction { ..alice_tx(), validity_range: interval.after(now) })
}

// Threat model: two shards in one transaction. The second shard is
// identical, so both would accept the same grant.
test claim_from_two_shards_in_one_transaction_fails() fail {
  let tx = alice_tx()
  let other = Input {
    ..shard_input(shard_datum(published_root), shard_pool),
    output_reference: out_ref(11),
  }
  claim_alice(Transaction { ..tx, inputs: [other, ..tx.inputs] })
}

// Threat model: spend two campaigns in one transaction.
test claim_next_to_a_campaign_input_fails() fail {
  let tx = alice_tx()
  let other = Input {
    ..campaign_input(campaign_datum(), pool),
    output_reference: out_ref(11),
  }
  claim_alice(Transaction { ..tx, inputs: [other, ..tx.inputs] })
}

// Threat model: fake shard without shard token. Funds sent to the campaign
// address with a shard datum never went through Publish.
test claim_from_a_fake_shard_without_a_shard_token_fails() fail {
  let datum = ShardState(shard_datum(published_root))
  let fake = Input {
    output_reference: out_ref(10),
    output: output(campaign_address(), reward(shard_pool), datum),
  }
  claim_alice(
    spend_tx(
      fake,
      [
        output(
          campaign_address(),
          reward(shard_pool - 500),
          ShardState(shard_datum(root_after_alice())),
        ),
        grant_for(alice_claim()),
      ],
    ),
  )
}

test claim_from_a_shard_holding_another_campaigns_token_fails() fail {
  // The datum names a campaign whose shard token this UTxO does not hold.
  let datum = Shard { ..shard_datum(published_root), campaign: #"00" }
  run_shard(
    datum,
    Claim { claims: [alice_claim()] },
    spend_tx(
      shard_input(datum, shard_pool),
      [
        shard_output(
          Shard { ..datum, allocations: root_after_alice() },
          shard_pool - 500,
        ),
        grant_for(alice_claim()),
      ],
    ),
  )
}

test claim_on_the_campaign_utxo_fails() fail {
  run_campaign(
    campaign_datum(),
    Claim { claims: [alice_claim()] },
    spend_tx(
      campaign_input(campaign_datum(), pool),
      [campaign_output(campaign_datum(), pool - 500), grant_for(alice_claim())],
    ),
  )
}

test claim_a_script_participant() {
  let item = script_participant_claim()
  run_shard(
    shard_datum(after_alice_and_bob_root),
    Claim { claims: [item] },
    Transaction {
      ..spend_tx(
        shard_input(shard_datum(after_alice_and_bob_root), 200),
        [grant_for(item)],
      ),
      mint: shard_token(-1),
    },
  )
}

fn last_claim_tx(mint) -> Transaction {
  let item = script_participant_claim()
  Transaction {
    ..spend_tx(
      shard_input(shard_datum(after_alice_and_bob_root), 200),
      [grant_for(item)],
    ),
    mint,
  }
}

test claim_of_the_last_leaf_burns_the_shard_token() {
  let tx = last_claim_tx(shard_token(-1))
  run_shard(
    shard_datum(after_alice_and_bob_root),
    Claim { claims: [script_participant_claim()] },
    tx,
  ) && run_mint(Burn, tx)
}

test claim_of_the_last_leaf_without_burning_fails() fail {
  run_shard(
    shard_datum(after_alice_and_bob_root),
    Claim { claims: [script_participant_claim()] },
    last_claim_tx(assets.zero),
  )
}

test claim_of_the_last_leaf_keeping_an_empty_shard_fails() fail {
  let item = script_participant_claim()
  run_shard(
    shard_datum(after_alice_and_bob_root),
    Claim { claims: [item] },
    spend_tx(
      shard_input(shard_datum(after_alice_and_bob_root), 200),
      [shard_output(shard_datum(all_claimed_root), 0), grant_for(item)],
    ),
  )
}

// Threat model: ADA reward claim. The reward and the min-ada are the same
// lovelace, so the grant must hold at least the amount and the shard may
// drop by at most the amount.
fn ada_shard(root: ByteArray) -> Shard {
  Shard { ..shard_datum(root), reward: ("", "") }
}

fn ada_grant(lovelace: Int) -> Output {
  let start_time = 1_700_000_000_000 + helpers.vest_cliff
  let end_time = start_time + helpers.vest_duration
  Output {
    address: vesting_address(),
    value: from_lovelace(lovelace),
    datum: InlineDatum(
      VestingDatum {
        beneficiary: alice(),
        locker: helpers.sponsor(),
        vesting: [VestedAsset { policy: "", name: "", total: 500 }],
        start_time,
        end_time,
        recovery_time: end_time + helpers.recovery_after,
      },
    ),
    reference_script: None,
  }
}

fn ada_claim(shard_left: Int, grant: Int) -> Bool {
  let held = 10_000_000
  run_shard(
    ada_shard(published_root),
    Claim { claims: [alice_claim()] },
    spend_tx(
      Input {
        output_reference: out_ref(10),
        output: state_output(
          ShardState(ada_shard(published_root)),
          from_lovelace(held),
          shard_token(1),
        ),
      },
      [
        state_output(
          ShardState(ada_shard(root_after_alice())),
          from_lovelace(held - shard_left),
          shard_token(1),
        ),
        ada_grant(grant),
      ],
    ),
  )
}

test claim_an_ada_reward() {
  // state_output adds 2 ada to both sides, so the shard drops by 500.
  ada_claim(500, 500) && ada_claim(0, 2_000_000)
}

test claim_an_ada_reward_fails_when_the_shard_drops_more() fail {
  ada_claim(501, 2_000_000)
}

test claim_an_ada_reward_fails_when_the_grant_holds_less() fail {
  ada_claim(500, 499)
}

// Threat model: sponsor drains a published shard before the deadline. The
// shard accepts only Claim before the deadline, and Claim has no
// sponsor-only path.
test sponsor_closing_a_shard_before_the_deadline_fails() fail {
  run_shard(
    shard_datum(published_root),
    Close,
    Transaction {
      ..spend_tx(
        shard_input(shard_datum(published_root), shard_pool),
        [plain_output(wallet_address(helpers.sponsor_key), reward(shard_pool))],
      ),
      mint: shard_token(-1),
    }
      |> signed_by_sponsor,
  )
}

test sponsor_publishing_from_a_shard_fails() fail {
  run_shard(
    shard_datum(published_root),
    Publish { epoch: 2, roots: [published_root], allocations_hash },
    spend_tx(
      shard_input(shard_datum(published_root), shard_pool),
      [
        shard_output(shard_datum(published_root), 0),
        shard_output(shard_n(1, published_root), shard_pool),
      ],
    )
      |> signed_by_sponsor,
  )
}

test sponsor_topping_up_a_shard_fails() fail {
  run_shard(
    shard_datum(published_root),
    TopUp { amount: 100 },
    spend_tx(
      shard_input(shard_datum(published_root), shard_pool),
      [
        shard_output(shard_datum(published_root), shard_pool + 100),
        fee_output(1),
      ],
    )
      |> signed_by_sponsor
      |> with_settings,
  )
}

// Claim batches against a 1000-allocation shard. Their execution units set
// the batch size N.

/// Builds the batch transaction and, when `validate`, runs the spend handler
/// on it. The difference between the two units is the handler's own cost.
fn claim_batch(n: Int, new_root: ByteArray, validate: Bool) -> Bool {
  let claims = list.take(bench_claims(), n)
  let total = list.foldl(claims, 0, fn(item, sum) { sum + item.amount })
  let tx = spend_tx(
    shard_input(shard_datum(bench_root), 1_000_000),
    [
      shard_output(shard_datum(new_root), 1_000_000 - total),
      ..list.map(claims, grant_for)
    ],
  )
  if validate {
    run_shard(shard_datum(bench_root), Claim { claims }, tx)
  } else {
    tx != placeholder
  }
}

test bench_claim_batch_of_1() {
  claim_batch(1, bench_root_after_1, True)
}

test bench_claim_batch_of_5() {
  claim_batch(5, bench_root_after_5, True)
}

test bench_claim_batch_of_10() {
  claim_batch(10, bench_root_after_10, True)
}

test bench_claim_batch_of_20() {
  claim_batch(20, bench_root_after_20, True)
}

test bench_baseline_of_1() {
  claim_batch(1, bench_root_after_1, False)
}

test bench_baseline_of_5() {
  claim_batch(5, bench_root_after_5, False)
}

test bench_baseline_of_10() {
  claim_batch(10, bench_root_after_10, False)
}

test bench_baseline_of_20() {
  claim_batch(20, bench_root_after_20, False)
}

// -------------------------------------------------------------------- TopUp

fn top_up_tx(added: Int, fee_paid: Int) -> Transaction {
  spend_tx(
    campaign_input(campaign_datum(), pool),
    [campaign_output(campaign_datum(), pool + added), fee_output(fee_paid)],
  )
    |> with_settings
}

test top_up_grows_the_pool_and_pays_the_fee() {
  run_campaign(
    campaign_datum(),
    TopUp { amount: 50_000 },
    top_up_tx(50_000, 500),
  )
}

// Threat model: skip or underpay the fee.
test top_up_fails_when_the_fee_is_one_unit_short() fail {
  run_campaign(
    campaign_datum(),
    TopUp { amount: 50_000 },
    top_up_tx(50_000, 499),
  )
}

test top_up_rounds_the_fee_up() {
  and {
    !run_campaign(campaign_datum(), TopUp { amount: 101 }, top_up_tx(101, 1)),
    run_campaign(campaign_datum(), TopUp { amount: 101 }, top_up_tx(101, 2)),
  }
}

test top_up_fails_without_settings() fail {
  run_campaign(
    campaign_datum(),
    TopUp { amount: 50_000 },
    Transaction { ..top_up_tx(50_000, 500), reference_inputs: [] },
  )
}

test top_up_fails_against_a_fake_settings_utxo() fail {
  run_campaign(
    campaign_datum(),
    TopUp { amount: 50_000 },
    Transaction {
      ..top_up_tx(50_000, 0),
      reference_inputs: [
        settings_input_under(reward_policy, settings_token_name, 0),
      ],
    },
  )
}

test top_up_fails_when_the_pool_grows_less_than_the_amount() fail {
  run_campaign(
    campaign_datum(),
    TopUp { amount: 50_000 },
    top_up_tx(49_999, 500),
  )
}

test top_up_fails_with_zero_amount() fail {
  run_campaign(campaign_datum(), TopUp { amount: 0 }, top_up_tx(0, 0))
}

test top_up_fails_when_the_datum_changes() fail {
  let tx = top_up_tx(50_000, 500)
  expect [_, fee_out] = tx.outputs
  run_campaign(
    campaign_datum(),
    TopUp { amount: 50_000 },
    Transaction {
      ..tx,
      outputs: [
        campaign_output(
          Campaign { ..campaign_datum(), vest_cliff: 0 },
          pool + 50_000,
        ),
        fee_out,
      ],
    },
  )
}

test top_up_fails_while_minting_shard_tokens() fail {
  // Without this, MintShards next to a TopUp would put shard tokens anywhere.
  run_campaign(
    campaign_datum(),
    TopUp { amount: 50_000 },
    Transaction { ..top_up_tx(50_000, 500), mint: shard_token(1) },
  )
}

test top_up_an_ada_reward() {
  let tx = fn(fee) {
    spend_tx(
      Input {
        output_reference: out_ref(10),
        output: state_output(
          CampaignState(ada_campaign()),
          from_lovelace(pool),
          campaign_token(1),
        ),
      },
      [
        state_output(
          CampaignState(ada_campaign()),
          from_lovelace(pool + 500_000_000),
          campaign_token(1),
        ),
        ada_fee(fee),
      ],
    )
      |> with_settings
  }
  let redeemer = TopUp { amount: 500_000_000 }
  run_campaign(ada_campaign(), redeemer, tx(5_000_000)) && !run_campaign(
    ada_campaign(),
    redeemer,
    tx(4_999_999),
  )
}

fn any_top_up() -> Fuzzer<Int> {
  fuzz.int_between(1, 1_000_000_000_000)
}

/// TopUp accepts the rounded-up fee and nothing less, for any amount.
test prop_top_up_needs_exactly_the_rounded_up_fee(amount via any_top_up()) {
  let due = ( amount * helpers.fee_bps + 9_999 ) / 10_000
  let datum = campaign_datum()
  and {
    run_campaign(datum, TopUp { amount }, top_up_tx(amount, due)),
    due == 0 || !run_campaign(
      datum,
      TopUp { amount },
      top_up_tx(amount, due - 1),
    ),
  }
}

// -------------------------------------------------------------------- Close

fn after_deadline() -> interval.Interval {
  valid_between(claim_deadline + 1, claim_deadline + 3_600_000)
}

fn close_tx(inputs: List<Input>, mint, range) -> Transaction {
  Transaction {
    ..placeholder,
    inputs,
    outputs: [plain_output(wallet_address(helpers.sponsor_key), reward(pool))],
    mint,
    validity_range: range,
  }
    |> signed_by_sponsor
}

fn close_campaign(tx: Transaction) -> Bool {
  run_campaign(campaign_datum(), Close, tx)
}

fn campaign_close_tx(mint, range) -> Transaction {
  close_tx([campaign_input(campaign_datum(), pool)], mint, range)
}

test close_after_the_deadline_burns_the_token() {
  let tx = campaign_close_tx(campaign_token(-1), after_deadline())
  close_campaign(tx) && run_mint(Burn, tx)
}

// Threat model: sponsor closes early.
test close_before_the_deadline_fails() fail {
  close_campaign(
    campaign_close_tx(
      campaign_token(-1),
      valid_between(claim_deadline - 10, claim_deadline + 3_600_000),
    ),
  )
}

test close_without_the_sponsor_fails() fail {
  close_campaign(
    Transaction {
      ..campaign_close_tx(campaign_token(-1), after_deadline()),
      extra_signatories: [],
    },
  )
}

test close_without_burning_the_token_fails() fail {
  close_campaign(campaign_close_tx(assets.zero, after_deadline()))
}

fn shard_at(index: Int) -> Input {
  Input {
    ..shard_input(shard_datum(published_root), shard_pool),
    output_reference: out_ref(index),
  }
}

test close_a_shard_after_the_deadline() {
  run_shard(
    shard_datum(published_root),
    Close,
    close_tx([shard_at(10)], shard_token(-1), after_deadline()),
  )
}

test close_two_shards_and_the_campaign_in_one_transaction() {
  let tx = close_tx(
    [
      shard_at(10),
      shard_at(11),
      Input {
        ..campaign_input(campaign_datum(), pool),
        output_reference: out_ref(12),
      },
    ],
    shard_token(-2) |> merge(campaign_token(-1)),
    after_deadline(),
  )
  run_shard(shard_datum(published_root), Close, tx) && run_mint(Burn, tx)
}

test close_two_shards_burning_only_one_token_fails() fail {
  run_shard(
    shard_datum(published_root),
    Close,
    close_tx([shard_at(10), shard_at(11)], shard_token(-1), after_deadline()),
  )
}

test close_a_campaign_while_minting_fails() fail {
  close_campaign(
    campaign_close_tx(
      campaign_token(-1) |> merge(shard_token(1)),
      after_deadline(),
    ),
  )
}
