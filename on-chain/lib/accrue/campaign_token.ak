//// Token names under the `campaign` script's own policy. Each campaign has
//// an id derived from the seed UTxO its Create spends. The campaign token and
//// every shard token of that campaign carry the id after a one-byte tag, so
//// a token name says both what kind of UTxO holds it and which campaign.

use aiken/crypto.{blake2b_224}
use aiken/primitive/bytearray
use cardano/assets.{AssetName}
use cardano/transaction.{OutputReference}

/// blake2b_224 of the seed's transaction id followed by its output index as a
/// 2-byte big-endian int. Plain bytes so off-chain code needs no CBOR.
pub fn id(seed: OutputReference) -> ByteArray {
  blake2b_224(
    bytearray.concat(
      seed.transaction_id,
      bytearray.from_int_big_endian(seed.output_index, 2),
    ),
  )
}

/// The one campaign token: `0x00 ++ id`.
pub fn campaign_name(id: ByteArray) -> AssetName {
  bytearray.push(id, 0)
}

/// The token every shard of the campaign holds: `0x01 ++ id`.
pub fn shard_name(id: ByteArray) -> AssetName {
  bytearray.push(id, 1)
}

/// The campaign id a campaign token names, or None for any other name.
pub fn campaign_of(name: AssetName) -> Option<ByteArray> {
  if bytearray.length(name) == 29 && bytearray.at(name, 0) == 0 {
    Some(bytearray.drop(name, 1))
  } else {
    None
  }
}

fn out_ref(index: Int) -> OutputReference {
  OutputReference {
    transaction_id: #"1111111111111111111111111111111111111111111111111111111111111111",
    output_index: index,
  }
}

test id_matches_known_vector() {
  // python: blake2b(bytes.fromhex("11" * 32) + (3).to_bytes(2, "big"), digest_size=28)
  id(out_ref(3)) == #"33d6de6fe660e20cac71f6a0166ca4007e8b88a2d86780d9c8deb6a8"
}

test id_differs_per_output_index() {
  id(out_ref(0)) != id(out_ref(1))
}

test names_differ_only_in_the_tag() {
  let i = id(out_ref(3))
  and {
    campaign_name(i) == #"0033d6de6fe660e20cac71f6a0166ca4007e8b88a2d86780d9c8deb6a8",
    shard_name(i) == #"0133d6de6fe660e20cac71f6a0166ca4007e8b88a2d86780d9c8deb6a8",
  }
}

test campaign_of_reads_back_the_id() {
  let i = id(out_ref(3))
  and {
    campaign_of(campaign_name(i)) == Some(i),
    campaign_of(shard_name(i)) == None,
    campaign_of(#"00") == None,
  }
}
