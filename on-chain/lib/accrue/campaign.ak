//// Rules of the `campaign` validator. The validator in
//// `validators/campaign.ak` only forwards its parameters here, so tests can
//// call the rules without going through the blueprint.
////
//// Two kinds of UTxO live at the campaign address. The campaign UTxO holds
//// the unpublished reward pool and the campaign token. Each shard UTxO holds
//// one slice of an epoch's allocations, the reward that pays them, and a
//// shard token. Claims spend shards, so claims on different shards can go in
//// parallel.

use accrue/allocations
use accrue/campaign_token.{campaign_name, campaign_of, shard_name}
use accrue/fee
use accrue/grant
use accrue/types.{
  Burn, Campaign, CampaignDatum, CampaignRedeemer, CampaignState, Claim,
  ClaimItem, Close, Create, MintShards, Publish, Shard, ShardState, TokenAction,
  TopUp,
}
use aiken/collection/dict
use aiken/collection/list
use aiken/crypto.{ScriptHash}
use aiken/interval.{Finite, Interval, is_entirely_after, is_entirely_before}
use aiken/primitive/bytearray
use cardano/address.{Address, Credential, Script}
use cardano/assets.{AssetName, Assets, PolicyId, add, quantity_of}
use cardano/transaction.{
  InlineDatum, Input, Output, OutputReference, Transaction, find_input,
}
use contracts_library/authorization
use protocol_settings

/// The token policy. Create mints one campaign token per seed alongside a
/// well-formed, fee-paying campaign output. MintShards mints shard tokens
/// next to a campaign input, whose Publish rules check every shard output.
/// Burn only burns: tokens never leave the campaign address, and only Claim
/// and Close let them go.
pub fn mint(
  settings_policy: PolicyId,
  settings_token_name: AssetName,
  action: TokenAction,
  policy_id: PolicyId,
  tx: Transaction,
) -> Bool {
  let minted = dict.to_pairs(assets.tokens(tx.mint, policy_id))
  when action is {
    Create { seed } -> {
      let Transaction { inputs, outputs, validity_range, .. } = tx
      let id = campaign_token.id(seed)
      expect [campaign, ..] = outputs
      expect InlineDatum(raw) = campaign.datum
      expect CampaignState(datum): CampaignDatum = raw
      let (reward_policy, reward_name) = datum.reward
      let pool = quantity_of(campaign.value, reward_policy, reward_name)
      let settings = protocol_settings.read(
        tx,
        settings_policy,
        settings_token_name,
      )
      and {
        minted == [Pair(campaign_name(id), 1)],
        list.any(inputs, fn(input) { input.output_reference == seed }),
        // A Create next to a TopUp could count one fee output for both.
        !list.any(inputs, fn(input) { is_campaign(input, policy_id) }),
        campaign.address.payment_credential == Script(policy_id),
        campaign.reference_script == None,
        reward_policy != policy_id,
        pool > 0,
        holds_only(
          campaign.value,
          datum.reward,
          pool,
          policy_id,
          campaign_name(id),
        ),
        datum.vest_cliff >= 0,
        datum.vest_duration > 0,
        datum.recovery_after > 0,
        datum.min_claim_window > 0,
        is_entirely_before(validity_range, datum.claim_deadline),
        fee.is_paid(outputs, settings.fee, datum.reward, pool),
      }
    }
    MintShards -> {
      // Exactly one campaign input, so its Publish is the only rule set that
      // can accept these tokens. Its other redeemers refuse any mint.
      expect [campaign] = list.filter(
        tx.inputs,
        fn(input) { is_campaign(input, policy_id) },
      )
      expect [Pair(held, 1)] = dict.to_pairs(
        assets.tokens(campaign.output.value, policy_id),
      )
      expect Some(id) = campaign_of(held)
      expect [Pair(name, quantity)] = minted
      name == shard_name(id) && quantity > 0
    }
    Burn -> minted != [] && list.all(minted, fn(Pair(_, q)) { q < 0 })
  }
}

/// The spending rules for both kinds of UTxO at the campaign address.
pub fn spend(
  vesting_hash: ScriptHash,
  settings_policy: PolicyId,
  settings_token_name: AssetName,
  datum: Option<CampaignDatum>,
  redeemer: CampaignRedeemer,
  own_ref: OutputReference,
  tx: Transaction,
) -> Bool {
  expect Some(datum) = datum
  expect Some(own_input) = find_input(tx.inputs, own_ref)
  let own = own_input.output
  expect Script(own_hash) = own.address.payment_credential

  // Only Create and Publish mint tokens of this policy, so holding one proves
  // the UTxO passed their rules. A look-alike UTxO without one can't be
  // spent at all.
  expect [Pair(token_name, 1)] = dict.to_pairs(
    assets.tokens(own.value, own_hash),
  )
  let own_mint = dict.to_pairs(assets.tokens(tx.mint, own_hash))

  when redeemer is {
    Close -> {
      let (sponsor, claim_deadline, genuine) = when datum is {
        CampaignState(c) ->
          (c.sponsor, c.claim_deadline, campaign_of(token_name) != None)
        ShardState(s) ->
          (s.sponsor, s.claim_deadline, token_name == shard_name(s.campaign))
      }
      and {
        genuine,
        is_authorized(sponsor, tx),
        is_entirely_after(tx.validity_range, claim_deadline),
        burns_every_spent(token_name, own_hash, tx.inputs, own_mint),
      }
    }
    _ -> {
      // One campaign or shard per transaction: two would each accept the
      // same grants or the same fee output.
      expect
        list.count(tx.inputs, fn(input) { is_campaign(input, own_hash) }) == 1
      when datum is {
        CampaignState(campaign) -> {
          expect Some(id) = campaign_of(token_name)
          spend_campaign(
            settings_policy,
            settings_token_name,
            campaign,
            id,
            redeemer,
            own,
            own_hash,
            own_mint,
            tx,
          )
        }
        ShardState(shard) -> {
          expect token_name == shard_name(shard.campaign)
          expect Claim { claims } = redeemer
          claim(vesting_hash, shard, claims, own, own_mint, token_name, tx)
        }
      }
    }
  }
}

fn spend_campaign(
  settings_policy: PolicyId,
  settings_token_name: AssetName,
  campaign: Campaign,
  id: ByteArray,
  redeemer: CampaignRedeemer,
  own: Output,
  own_hash: ScriptHash,
  own_mint: Pairs<AssetName, Int>,
  tx: Transaction,
) -> Bool {
  expect [continuing, ..shards] = tx.outputs
  let old_pool = pool_of(own.value, campaign.reward)
  let new_pool = pool_of(continuing.value, campaign.reward)
  let state: Data = CampaignState(campaign)
  expect and {
      continuing.address == own.address,
      continuing.reference_script == None,
      // Nothing in the campaign datum changes after Create.
      continuing.datum == InlineDatum(state),
      same_but_pool(continuing.value, own.value, campaign.reward),
    }
  when redeemer is {
    Publish { epoch, roots, allocations_hash } -> {
      let template = Shard {
        campaign: id,
        epoch,
        shard: 0,
        allocations: #"",
        allocations_hash,
        sponsor: campaign.sponsor,
        reward: campaign.reward,
        vest_cliff: campaign.vest_cliff,
        vest_duration: campaign.vest_duration,
        recovery_after: campaign.recovery_after,
        claim_deadline: campaign.claim_deadline,
      }
      and {
        is_authorized(campaign.sponsor, tx),
        ends_by(
          tx.validity_range,
          campaign.claim_deadline - campaign.min_claim_window,
        ),
        roots != [],
        // Only the length: the file itself is off-chain.
        bytearray.length(allocations_hash) == 32,
        own_mint == [Pair(shard_name(id), list.length(roots))],
        old_pool - new_pool == fund_shards(
          roots,
          shards,
          template,
          own.address,
          own_hash,
          0,
        ),
      }
    }
    TopUp { amount } -> {
      let settings = protocol_settings.read(
        tx,
        settings_policy,
        settings_token_name,
      )
      and {
        amount > 0,
        new_pool == old_pool + amount,
        own_mint == [],
        fee.is_paid(tx.outputs, settings.fee, campaign.reward, amount),
      }
    }
    _ -> False
  }
}

/// Checks that the outputs after the campaign are one shard per root, in
/// order, and returns the reward they hold in total.
fn fund_shards(
  roots: List<ByteArray>,
  outputs: List<Output>,
  template: Shard,
  address: Address,
  own_hash: ScriptHash,
  index: Int,
) -> Int {
  when roots is {
    [] -> 0
    [root, ..roots] -> {
      expect [output, ..outputs] = outputs
      let state: Data = ShardState(
        Shard { ..template, shard: index, allocations: root },
      )
      let funded = pool_of(output.value, template.reward)
      expect and {
          // An empty shard could never be claimed or burned by Claim.
          !allocations.is_empty(root),
          output.address == address,
          output.reference_script == None,
          output.datum == InlineDatum(state),
          funded > 0,
          holds_only(
            output.value,
            template.reward,
            funded,
            own_hash,
            shard_name(template.campaign),
          ),
        }
      funded + fund_shards(
        roots,
        outputs,
        template,
        address,
        own_hash,
        index + 1,
      )
    }
  }
}

/// Claim on a shard. Removes each leaf in order, then checks that the grants
/// follow in the same order. A shard left empty burns its token and pays the
/// grants from output 0. Otherwise output 0 is the continuing shard.
fn claim(
  vesting_hash: ScriptHash,
  shard: Shard,
  claims: List<ClaimItem>,
  own: Output,
  own_mint: Pairs<AssetName, Int>,
  token_name: AssetName,
  tx: Transaction,
) -> Bool {
  let (root, claimed) = list.foldl(
    claims,
    (shard.allocations, 0),
    fn(item, acc) {
      let (root, claimed) = acc
      (allocations.take(root, item), claimed + item.amount)
    },
  )
  let grants = if allocations.is_empty(root) {
    // What the shard holds beyond its leaves goes wherever the submitter
    // sends it. The sponsor controls that surplus by funding each shard
    // with exactly its leaf total.
    expect own_mint == [Pair(token_name, -1)]
    tx.outputs
  } else {
    expect [continuing, ..grants] = tx.outputs
    let state: Data = ShardState(Shard { ..shard, allocations: root })
    expect and {
        own_mint == [],
        continuing.address == own.address,
        continuing.reference_script == None,
        continuing.datum == InlineDatum(state),
        same_but_pool(continuing.value, own.value, shard.reward),
        pool_of(continuing.value, shard.reward) >= pool_of(
          own.value,
          shard.reward,
        ) - claimed,
      }
    grants
  }
  and {
    claims != [],
    is_entirely_before(tx.validity_range, shard.claim_deadline),
    pays_grants(claims, grants, shard, vesting_hash),
  }
}

fn pays_grants(
  claims: List<ClaimItem>,
  outputs: List<Output>,
  shard: Shard,
  vesting_hash: ScriptHash,
) -> Bool {
  when claims is {
    [] -> True
    [item, ..claims] -> {
      expect [output, ..outputs] = outputs
      and {
        grant.pays(
          output,
          vesting_hash,
          shard,
          item.beneficiary,
          item.amount,
          item.vest_start,
        ),
        pays_grants(claims, outputs, shard, vesting_hash),
      }
    }
  }
}

/// Close may spend several UTxOs at once. Each one checks that the tokens
/// all spent UTxOs hold under its name burn, and that nothing mints.
fn burns_every_spent(
  token_name: AssetName,
  own_hash: ScriptHash,
  inputs: List<Input>,
  own_mint: Pairs<AssetName, Int>,
) -> Bool {
  let spent = list.foldl(
    inputs,
    0,
    fn(input, sum) {
      sum + quantity_of(input.output.value, own_hash, token_name)
    },
  )
  and {
    list.has(own_mint, Pair(token_name, -spent)),
    list.all(own_mint, fn(Pair(_, q)) { q < 0 }),
  }
}

fn is_authorized(sponsor: Credential, tx: Transaction) -> Bool {
  authorization.is_authorized(sponsor, tx.extra_signatories, tx.withdrawals)
}

/// Whether the transaction cannot be valid after `time`. An open upper bound
/// fails: it would let a Publish land at any time.
fn ends_by(range: Interval, time: Int) -> Bool {
  when range.upper_bound.bound_type is {
    Finite(upper) -> upper <= time
    _ -> False
  }
}

fn is_campaign(input: Input, campaign_hash: ByteArray) -> Bool {
  input.output.address.payment_credential == Script(campaign_hash)
}

fn pool_of(value: Assets, reward: (PolicyId, AssetName)) -> Int {
  let (policy, name) = reward
  quantity_of(value, policy, name)
}

/// Whether `value` holds `pool` of the reward, the one token, and ada. Works
/// for an ada reward too: the pool is then all the lovelace.
fn holds_only(
  value: Assets,
  reward: (PolicyId, AssetName),
  pool: Int,
  policy: PolicyId,
  token: AssetName,
) -> Bool {
  let (reward_policy, reward_name) = reward
  assets.without_lovelace(add(value, reward_policy, reward_name, -pool)) == assets.from_asset(
    policy,
    token,
    1,
  )
}

/// Whether two values differ in the reward only: same ada (unless ada is the
/// reward), same token, nothing added.
fn same_but_pool(
  new: Assets,
  old: Assets,
  reward: (PolicyId, AssetName),
) -> Bool {
  let (policy, name) = reward
  add(new, policy, name, -quantity_of(new, policy, name)) == add(
    old,
    policy,
    name,
    -quantity_of(old, policy, name),
  )
}
