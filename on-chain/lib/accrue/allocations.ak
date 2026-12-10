//// A shard's allocation trie: a Merkle Patricia Forestry of unclaimed
//// allocations. The sponsor builds it off-chain and Publish commits its root.
////
//// Key, 37 bytes: credential tag (0x00 key, 0x01 script), the 28-byte
//// credential hash, then the epoch as an 8-byte big-endian unsigned int.
//// Value, 16 bytes: amount then vest_start, each 8-byte big-endian unsigned.
////
//// Fixed-width bytes rather than CBOR, so off-chain code reproduces the leaves
//// with plain byte concatenation and no Plutus-data encoder quirks. The trie
//// hashes keys itself, so the key is not hashed again here.

use accrue/types.{ClaimItem}
use aiken/merkle_patricia_forestry as mpf
use aiken/primitive/bytearray
use cardano/address.{Credential, Script, VerificationKey}
use fixtures.{
  after_alice_and_bob_root, alice_and_bob_claims, all_claimed_root,
  published_root, script_participant_claim,
}
use helpers.{alice}

/// The root after removing the allocation `item` names. Fails unless the
/// trie holds exactly that beneficiary, epoch, amount and vest_start.
pub fn take(root: ByteArray, item: ClaimItem) -> ByteArray {
  mpf.from_root(root)
    |> mpf.delete(
        key(item.beneficiary, item.epoch),
        value(item.amount, item.vest_start),
        item.proof,
      )
    |> mpf.root
}

/// Whether no allocation is left under `root`.
pub fn is_empty(root: ByteArray) -> Bool {
  root == mpf.root(mpf.empty)
}

fn key(beneficiary: Credential, epoch: Int) -> ByteArray {
  let (tag, hash) = when beneficiary is {
    VerificationKey(hash) -> (#"00", hash)
    Script(hash) -> (#"01", hash)
  }
  // from_int_big_endian fails on a negative or oversized epoch, so every
  // accepted key has exactly one encoding.
  bytearray.concat(
    tag,
    bytearray.concat(hash, bytearray.from_int_big_endian(epoch, 8)),
  )
}

fn value(amount: Int, vest_start: Int) -> ByteArray {
  bytearray.concat(
    bytearray.from_int_big_endian(amount, 8),
    bytearray.from_int_big_endian(vest_start, 8),
  )
}

test take_in_order_matches_the_off_chain_root() {
  expect [a, b] = alice_and_bob_claims()
  take(take(published_root, a), b) == after_alice_and_bob_root
}

test take_fails_on_replayed_leaf() fail {
  expect [a, _] = alice_and_bob_claims()
  take(take(published_root, a), a) != #""
}

test take_fails_with_inflated_amount() fail {
  expect [a, _] = alice_and_bob_claims()
  take(published_root, ClaimItem { ..a, amount: a.amount + 1 }) != #""
}

test take_fails_with_earlier_vest_start() fail {
  expect [a, _] = alice_and_bob_claims()
  take(published_root, ClaimItem { ..a, vest_start: a.vest_start - 1 }) != #""
}

test take_fails_for_another_beneficiary() fail {
  expect [_, b] = alice_and_bob_claims()
  take(published_root, ClaimItem { ..b, beneficiary: alice() }) != #""
}

test take_fails_for_another_epoch() fail {
  expect [a, _] = alice_and_bob_claims()
  take(published_root, ClaimItem { ..a, epoch: 2 }) != #""
}

test take_a_script_participant_empties_the_trie() {
  let root = take(after_alice_and_bob_root, script_participant_claim())
  root == all_claimed_root && is_empty(root)
}

test a_published_root_is_not_empty() {
  !is_empty(published_root)
}
