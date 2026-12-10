use accrue/campaign as rules
use accrue/types.{CampaignDatum, CampaignRedeemer, TokenAction}
use aiken/crypto.{ScriptHash}
use cardano/assets.{AssetName, PolicyId}
use cardano/transaction.{OutputReference, Transaction}

/// One script for every campaign and every shard. Its hash is both their
/// address and the token policy, so the spend handler can tell a genuine
/// campaign (one that paid the fee at Create) or shard (one a Publish made)
/// by the token it holds.
///
/// `vesting_script_hash` is the ContractsLibrary linear vesting script that
/// holds every grant. The settings NFT identifies the Settings UTxO that
/// holds the protocol fee.
validator campaign(
  vesting_script_hash: ScriptHash,
  settings_policy: PolicyId,
  settings_token_name: AssetName,
) {
  mint(action: TokenAction, policy_id: PolicyId, tx: Transaction) {
    rules.mint(settings_policy, settings_token_name, action, policy_id, tx)
  }

  spend(
    datum: Option<CampaignDatum>,
    redeemer: CampaignRedeemer,
    own_ref: OutputReference,
    tx: Transaction,
  ) {
    rules.spend(
      vesting_script_hash,
      settings_policy,
      settings_token_name,
      datum,
      redeemer,
      own_ref,
      tx,
    )
  }

  else(_) {
    fail
  }
}
