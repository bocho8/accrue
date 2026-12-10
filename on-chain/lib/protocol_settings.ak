use cardano/address.{Address}
use cardano/assets.{AssetName, PolicyId}
use cardano/transaction.{Transaction}
use contracts_library/settings/utils.{get_settings_datum}

// This module only reads the Settings UTxO. The Settings validator ships
// precompiled in `@contracts-library/meshjs`, which the off-chain component
// uses to deploy and update it. The `campaign` validator is bound to one
// deployment through its settings NFT parameters.

/// The protocol-wide settings stored in the Settings UTxO's `current` field.
/// It has a single field so it encodes as `Constr(0, [_])`, the only shape
/// the library's `settings_typed` validator accepts.
pub type ProtocolSettings {
  fee: FeeParams,
}

/// The protocol fee taken on every amount added to a reward pool.
pub type FeeParams {
  /// Basis points of the added amount. 100 is 1%.
  fee_bps: Int,
  fee_address: Address,
}

/// Read the settings from the reference input that holds the settings NFT.
/// Fails if that reference input is missing or malformed. The NFT must come
/// from validator parameters: whoever can mint a look-alike chooses the datum.
pub fn read(
  tx: Transaction,
  settings_policy: PolicyId,
  settings_token_name: AssetName,
) -> ProtocolSettings {
  let datum = get_settings_datum(tx, settings_policy, settings_token_name)
  expect settings: ProtocolSettings = datum.current
  settings
}
