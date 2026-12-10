# Campaign protocol

A campaign is a funded reward pool with a vesting schedule, a claim deadline and a set of allocations. The sponsor funds it and publishes allocations one epoch at a time. Each Publish moves reward out of the campaign UTxO into shards, and each shard holds a slice of the epoch's allocations. Participants turn allocations into grants, which are ContractsLibrary linear vesting UTxOs. The protocol takes a fee on every amount added to a reward pool.

Code: `on-chain/validators/campaign.ak` forwards to the rules in `on-chain/lib/accrue/campaign.ak`. Terms follow `GLOSSARY.md`.

## Actors

- Sponsor. Creates and funds a campaign, publishes allocations, tops up, closes the campaign and its shards, and recovers what grants still hold after their recovery time.
- Participant. Holds a credential that earns allocations. Owns the grants made from them.
- Submitter. Anyone who sends a Claim. No signature is needed, because grants can only go to the participant named in the allocation.
- Protocol. Owns the Settings UTxO and receives the protocol fee.

## Assets

- The reward asset. Any native token, or ada (`("", "")`). With an ada reward the pool is the UTxO's whole lovelace balance, min-ada included.
- The campaign id. `blake2b_224(seed.transaction_id ++ u16_be(seed.output_index))`, 28 bytes, where `seed` is the UTxO the Create transaction spends.
- The campaign token. One per campaign, named `0x00 ++ id`. Only the campaign UTxO holds it.
- The shard token. One per shard, named `0x01 ++ id`. Every shard of a campaign holds one, so the name is shared and the quantity is the number of live shards.
- The settings NFT. Marks the one genuine Settings UTxO. Its policy and name are validator parameters.

Both tokens use the `campaign` script hash as their policy.

## Validator

One script, `campaign`, with a `mint` handler (the token policy) and a `spend` handler. Every campaign shares it, so every campaign UTxO and every shard lives at the same address.

The handlers live in one script so the spend handler can tell genuine UTxOs apart. A UTxO sent to the campaign address without Create or Publish never got a token. The spend handler refuses any input that doesn't hold exactly one token of its own policy, so such a UTxO can't be spent at all.

Parameters, in order:

1. `vesting_script_hash: ScriptHash`. The ContractsLibrary linear vesting script. Grants go to its enterprise address.
2. `settings_policy: PolicyId`. Policy of the settings NFT.
3. `settings_token_name: AssetName`. Name of the settings NFT.

### Datum

```aiken
type CampaignDatum {
  CampaignState(Campaign)
  ShardState(Shard)
}

type Campaign {
  sponsor: Credential,
  reward: (PolicyId, AssetName),
  vest_cliff: Int,          // ms added to an allocation's vest_start
  vest_duration: Int,       // ms
  recovery_after: Int,      // ms after the grant's end
  claim_deadline: Int,      // POSIX ms
  min_claim_window: Int,    // ms
}

type Shard {
  campaign: ByteArray,      // the campaign id
  epoch: Int,
  shard: Int,               // index among the epoch's shards, from 0
  allocations: ByteArray,   // allocation root, 32 bytes
  allocations_hash: ByteArray, // blake2b_256 of the epoch's allocation file
  sponsor: Credential,
  reward: (PolicyId, AssetName),
  vest_cliff: Int,
  vest_duration: Int,
  recovery_after: Int,
  claim_deadline: Int,
}
```

A `Campaign` never changes after Create. A `Shard` copies the campaign's fields at Publish, and only `allocations` changes after that. The constructor must match the token the UTxO holds: `CampaignState` with the campaign token, `ShardState` with the shard token of the campaign the datum names.

### Redeemers

```aiken
type CampaignRedeemer {
  Publish { epoch: Int, roots: List<ByteArray>, allocations_hash: ByteArray }  // campaign
  TopUp { amount: Int }                            // campaign
  Claim { claims: List<ClaimItem> }                // shard
  Close                                            // campaign or shard
}

type ClaimItem { beneficiary: Credential, epoch: Int, amount: Int, vest_start: Int, proof: Proof }

type TokenAction {                                 // mint handler
  Create { seed: OutputReference }
  MintShards
  Burn
}
```

### Settings

The Settings UTxO is a ContractsLibrary `settings_typed` deployment, read as a reference input and found by its NFT. Its `current` value is:

```aiken
type ProtocolSettings { fee: FeeParams }
type FeeParams { fee_bps: Int, fee_address: Address }
```

`fee_bps` is 100 at launch, so 1%. Fee changes go through the Settings propose, delay and apply flow, which gives sponsors notice.

The fee on an amount is `ceil(amount * fee_bps / 10000)`. Rounding up means splitting a funding into small top-ups never pays less. The fee is paid in the reward asset to `fee_address`, and may be split across several outputs.

### Allocation trie

Each shard's root commits to its unclaimed allocations as a Merkle Patricia Forestry (`aiken-lang/merkle-patricia-forestry` v2.1.0). The sponsor builds the trie off-chain. Publish stores the root and checks no proofs. Leaves use fixed-width bytes, not CBOR, so off-chain code builds them by concatenation:

- Key, 37 bytes: a credential tag (`0x00` for a key, `0x01` for a script), the 28-byte credential hash, then the epoch as an 8-byte big-endian unsigned integer.
- Value, 16 bytes: the amount, then `vest_start`, each an 8-byte big-endian unsigned integer.

The trie hashes keys and values itself. The empty root is 32 zero bytes.

The off-chain code splits an epoch's leaves over K shards by the trie path: a leaf goes to shard `floor(blake2b_256(key)[0] * K / 256)`, for K up to 256. The validator doesn't check this. It only matters for finding the shard that holds a leaf.

## Transactions

### Create

Mint redeemer `Create { seed }`.

- The transaction spends `seed` and mints exactly one token of this policy, the campaign token of `id(seed)`.
- No input comes from the campaign address. Otherwise one fee output could count for a Create and a TopUp at once.
- The first output is at the campaign script's payment credential with an inline `CampaignState`, no reference script, and a value of the pool, the campaign token, and ada. Nothing else.
- The pool is positive and the reward asset isn't the campaign policy.
- `vest_cliff >= 0`, `vest_duration > 0`, `recovery_after > 0`, `min_claim_window > 0`, and the validity range ends before `claim_deadline`.
- The fee address receives the fee on the pool.

### Publish

Campaign redeemer `Publish { epoch, roots, allocations_hash }`, mint redeemer `MintShards`.

- The sponsor authorises the transaction. A key sponsor signs. A script sponsor runs as a zero withdrawal.
- The validity range has a finite upper bound at or before `claim_deadline - min_claim_window`.
- `allocations_hash` is 32 bytes.
- `roots` isn't empty. Output 0 is the continuing campaign. Outputs 1 to K are the shards, one per root, in order.
- Shard `i` sits at the campaign address, stake credential included, with no reference script and the inline datum `ShardState(Shard { campaign: id, epoch, shard: i, allocations: roots[i], allocations_hash, ..the campaign's fields })`. Its root isn't empty. It holds a positive amount of the reward, one shard token, and ada. Nothing else.
- The transaction mints exactly K shard tokens of this campaign and nothing else under the policy.
- The campaign pool drops by exactly the sum of what the shards hold. With an ada reward that sum includes the shards' min-ada.
- The sponsor should fund each shard with exactly its leaf total. The validator can't check it, because the leaves aren't on-chain.

`MintShards` only checks that exactly one campaign input is spent and that the minted tokens are that campaign's shard tokens. The campaign's spend rules do the rest. Its TopUp and Close paths refuse any positive mint.

### Claim

Shard redeemer `Claim { claims }`.

- The list isn't empty and the validity range ends before `claim_deadline`.
- Each item deletes its leaf from the shard's trie, in order. The validator rebuilds the key and value from the item, so it can't claim anything the sponsor didn't publish. Each proof is against the root left by the previous item.
- If the final root is empty, the shard token burns (`Burn` on the mint handler) and the grants start at output 0. Whatever the shard held beyond the claimed amounts goes wherever the submitter sends it.
- Otherwise output 0 is the continuing shard: same address, no reference script, the same datum with the final root, the same value apart from the reward, and a reward balance that dropped by at most the sum of claimed amounts. Nothing mints or burns under the policy. The grants start at output 1.
- Grant `i` pays item `i`. It sits at the vesting script's enterprise address, holds at least `amount` of the reward, and has this inline datum, byte for byte:

  ```
  VestingDatum {
    beneficiary,
    locker: sponsor,
    vesting: [VestedAsset { policy, name, total: amount }],
    start_time: vest_start + vest_cliff,
    end_time: start_time + vest_duration,
    recovery_time: end_time + recovery_after,
  }
  ```

- No signature is needed.

A grant may hold more than `amount`. With a token reward the submitter adds min-ada to each grant. With an ada reward the min-ada and the reward are the same lovelace. Either way the surplus came from the submitter, since the shard's own check caps what the shard pays. The beneficiary takes the surplus with their first `claimParts`.

### TopUp

Campaign redeemer `TopUp { amount }`.

- `amount` is positive and the pool grows by exactly `amount`.
- The datum doesn't change and nothing mints under the policy.
- The fee address receives the fee on `amount`, at the rate in Settings when the top-up happens.
- Anyone can top up.

### Close

Redeemer `Close` on the campaign or on a shard, mint redeemer `Burn`.

- The sponsor authorises the transaction.
- The validity range starts after `claim_deadline`.
- Every token the transaction spends under the spent UTxO's token name burns, and nothing mints under the policy. So one transaction can close the campaign and any number of its shards.
- What the UTxOs held goes wherever the sponsor sends it.

### Rules for every spend except Close

- Exactly one input comes from the campaign address. That rules out two shards in one Claim, and a shard and a campaign together. Either pair could otherwise accept the same grants or the same fee output.
- The spent input holds exactly one token of the policy, and it matches the datum.
- The continuing output goes back to the same address, stake credential included. Its value equals the input's in everything except the reward. Ada (unless ada is the reward), the token and the absence of other assets stay the same.

## Verifiable accounting

Every shard of an epoch carries `allocations_hash`, the blake2b_256 of the allocation file the indexer published for that epoch (`allocations/<campaign>/<epoch>.json`). The validator checks only that it is 32 bytes at Publish, and Claim can't change it. Anyone can fetch the file, check its hash against a shard, rebuild each shard's trie from it and compare the roots, and compare each shard's funding with its leaf total.

Attribution is on-chain too. Every grant comes from a transaction that spends a shard holding the shard token `0x01 ++ id`, and only a Publish of the campaign with that id can mint it. So each grant traces back to one campaign, one epoch and one allocation file.

## After a claim

Grants are plain ContractsLibrary vesting UTxOs. The participant takes the vested amount with `claimParts`. After `recovery_time` the sponsor recovers what's left with `cancelParts`. Neither touches `campaign`.

## Invariants

- A leaf can be claimed once. Claiming deletes it, and its proof no longer matches the new root.
- A grant pays the participant in the leaf, on the campaign's schedule. Address, datum and a minimum amount must all match what the validator rebuilds.
- Before `claim_deadline`, a shard's reward leaves only through grants, and only up to the claimed amounts.
- Every campaign that can be spent paid the fee at Create, and every top-up paid it too. Every shard that can be spent came from a Publish of a genuine campaign.
- Only the sponsor can publish or close, and Close only works after the deadline.

## Trust assumptions

- What a participant is guaranteed. Once an allocation is in a published shard, the reward that pays it sits in that shard and only a Claim can move it until `claim_deadline`. Publish must be valid no later than `claim_deadline - min_claim_window`, so the participant, or any submitter, has at least `min_claim_window` to claim it. The grant then vests on the campaign's schedule, which no one can shorten.
- What a participant is not guaranteed. The sponsor decides the allocations and how much each shard holds. A shard funded below its leaf total pays the first claims and leaves the last ones unpayable. The indexer output and the roots are published so anyone can recompute them and check the shard totals.
- The sponsor's own risk. A shard funded above its leaf total gives the surplus to whoever submits the last claim. Fund each shard with exactly its leaf total.
- The protocol is trusted to keep Settings sane. A negative `fee_bps` would make the fee zero.
- The off-chain code must pass the genuine vesting script hash and settings NFT as parameters. A different parameter set gives a different script, address and policy.
- Allocations left unclaimed after the deadline return to the sponsor when it closes their shard. Funds sent to the campaign address without Create or Publish are locked for good.

## Off-chain requirements

- Use a reference script for `campaign`. It is about 9.2 KB.
- Spend one campaign or one shard per transaction, except for Close.
- Order outputs as the rules say. Publish: the campaign, then the shards in `roots` order. Claim: the continuing shard unless the shard empties, then the grants in claim order.
- Add the Settings UTxO as a reference input for Create and TopUp.
- Validity ranges. Create and Claim need an upper bound before `claim_deadline`. Publish needs an upper bound at or before `claim_deadline - min_claim_window`. Close needs a lower bound after `claim_deadline`.
- Mint redeemers. Create: `Create { seed }`. Publish: `MintShards`. A Claim that empties its shard, and every Close: `Burn`.
- Deploy Settings with `current = ProtocolSettings { fee: FeeParams { fee_bps: 100, fee_address } }`, which encodes as `Constr 0 [Constr 0 [100, address]]`.
- Batch size. One Claim of N items in one shard costs about 0.2 G CPU and 0.3 M memory per item in the handler, measured against a 1000-leaf trie. Twenty items use about 2.1 G CPU and 6.2 M memory, inside the 10 G and 14 M per-transaction limits. Transaction size (16 KB) is the tighter limit, because each item carries a proof and a grant output.
