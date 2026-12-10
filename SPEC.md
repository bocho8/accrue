# Accrue: vested reward campaigns on Cardano

Working name. Cardano DevX Hackathon 2026, challenge 1 (vested reward campaigns). Solo entry.

## Pitch in four lines

- **Who pays.** Cardano protocols that pay out liquidity and usage incentives. PRIME alone budgets about $4.3M for LP incentives over 12 months (secondary sources, verify against AlphaGrowth's report before the pitch).
- **What they get.** Rewards that vest, so farmers can't dump them the day they arrive. Allocations are committed on-chain once, and the sponsor can't withhold them after that.
- **How it earns.** A protocol fee of 1% on every reward pool funded, enforced by the validator.
- **Why now.** The AlphaGrowth report scores Cardano's incentive and points infrastructure 28.8, against 90 for Ethereum and 37.5 for Sui, and says it "directly gates PRIME". Its gap 2.3, "Advanced incentive campaign engine", finds zero of four capabilities on Cardano. Accrue covers all four. Distribution partnerships, which the report lists as a separate absence, are roadmap:

  | Capability (AlphaGrowth E1) | Accrue |
  |---|---|
  | Programmatic campaign configuration | The campaign datum: pool, schedule, deadline, claim window |
  | On-chain attribution of rewards to a campaign | Every grant comes from a transaction that spends the campaign's shard token |
  | Verifiable reward accounting | Shard roots plus `allocations_hash` anchor the public allocation files, so anyone can recompute them |
  | Public campaign reporting | The `/c/:id` report page, which needs no wallet |
  | Distribution partnerships | Roadmap |

## Hard constraints from the rules

| Rule | How this spec meets it |
|---|---|
| Public repo created after 10 Dec 12:00 UTC, first commit from cardano-init | `cardano-init --name accrue --contracts-library --devnet yaci` is commit 1. SPEC.md and GLOSSARY.md go in commit 2. |
| Uses ContractsLibrary | Linear vesting holds every grant. Settings holds protocol parameters. |
| `just build` and `just test` pass, devnet e2e included | The e2e test runs the full campaign lifecycle on Yaci. |
| Tests for our own validators | Aiken unit and property tests for every redeemer, including the attacks in the threat model. |
| Validators on preprod, addresses and policy IDs in README | `just deploy-preprod` prints them. Copy them into README by hand before the freeze. |
| Frontend on preprod with one command, accepts a provider key you supply (Blockfrost or Koios) | `just frontend`. `.env.example` lists `VITE_PROVIDER` (`blockfrost`, `koios` or `demeter`) and `VITE_PROVIDER_KEY`. Blockfrost takes a project ID, Koios takes an optional bearer token, and Demeter takes its key against its Blockfrost-compatible URL. |
| Kickoff form by 10 Dec 23:59 UTC | Submit right after commit 1. |
| Freeze 13 Dec 18:00 UTC | The judged commit has the pitch PDF in `pitch/`. Pre-screening is 14 Dec. A team not asked to present may still upload the PDF until 15 Dec 18:00 UTC, the only change accepted after the freeze. |
| No instructions aimed at automated reviewers | Delete the generated `AGENTS.md` and `CLAUDE.md` before the freeze, or keep them strictly about building the repo. |

## Decision scores

Scored 1 to 5 against the five judging criteria plus solo feasibility. The highest sum wins unless a note says otherwise.

| # | Decision | Selected | Tech | Innov | Compl | Sec | Tools | Solo | Sum | Runner-up (sum) |
|---|---|---|---|---|---|---|---|---|---|---|
| 1 | Customer | Protocols paying LP and usage incentives | 4 | 4 | 4 | 4 | 4 | 4 | 24 | DAO contributor pay (20) |
| 2 | Revenue | 1% fee at funding, on-chain | 4 | 3 | 5 | 5 | 3 | 5 | 25 | Per-claim fee (19) |
| 3 | Eligibility | Allocations committed as a Merkle Patricia Forestry root | 5 | 4 | 3 | 4 | 4 | 3 | 23 | Sponsor signs each allocation (22), the fallback |
| 4 | Vesting | ContractsLibrary linear vesting, unchanged | 4 | 3 | 5 | 5 | 5 | 5 | 27 | Custom clawback vesting (14) |
| 5 | Event-triggered assets | Out of the build. README explains why, plus an upstream issue | 3 | 3 | 5 | 4 | 3 | 5 | 23 | Bond-backed reward streams (19: 4,4,1,3,5,2) |
| 6 | Event source for the demo | Deposits to a demo address, read through Demeter | 3 | 3 | 5 | 4 | 4 | 5 | 24 | Oura or Dolos on real DEX data (20: 4,4,2,4,5,1) |
| 7 | Claim model | Permissionless batched claims | 5 | 4 | 4 | 4 | 3 | 3 | 23 | Each participant claims alone (19: 3,2,4,4,3,3) |
| 8 | Protocol parameters | ContractsLibrary Settings UTxO, read as reference input | 4 | 3 | 4 | 4 | 5 | 4 | 24 | Hardcoded validator parameters (20: 3,2,5,3,2,5) |
| 9 | Frontend | Vite + React + Mesh wallet | 3 | 2 | 5 | 3 | 4 | 5 | 22 | Next.js (18) |
| 10 | Tx3 claim definition | Stretch only, 13 Dec morning if `just test` is green | 4 | 3 | 2 | 3 | 4 | 2 | 18 | Skip (16) |

Notes on the close calls:

- **Decision 3.** The Merkle root only beats a signed list if it ships. Fallback rule: if claims against the root aren't green on devnet by 11 Dec 22:00 UTC, switch to sponsor-signed allocations. The rest of the spec stays the same.
- **Decision 5.** Event-triggered assets is a time-based bond that holds ada only and needs our own CIP-113 core deployment on preprod. That costs about a day and a half solo. The upstream issue asks for datum-reading payees, so coupon payouts could flow straight into vesting. That turns the gap into a contribution.
- **Decision 7.** Every claim spends the campaign UTxO, so participants claiming one at a time would contend for it. A claim pays only into a vesting UTxO the participant owns, so anyone can submit it safely. The sponsor's backend or a participant batches several claims per transaction.

## Actors

- **Sponsor.** Creates, funds and tops up a campaign, publishes allocation roots, and recovers what's left after the deadline.
- **Participant.** Earns allocations and claims vested rewards from their grants.
- **Submitter.** Anyone who submits a batch of claims. Usually the sponsor's backend.
- **Protocol.** Us. Receives the fee and owns the Settings UTxO.

## Lifecycle

1. **Create.** The sponsor mints the campaign token (one-shot, from a seed UTxO) and locks the reward pool at the campaign validator. In the same transaction, 1% of the pool goes to the fee address in Settings.
2. **Earn.** Participants take qualifying actions during an epoch. In the demo, a participant earns by depositing the demo token to the demo address.
3. **Publish.** After each epoch the indexer computes allocations, pro-rata by deposit, and splits them over K shards. The sponsor signs a transaction that moves each shard's reward out of the pool into a new shard UTxO carrying that shard's allocation root. It must be valid no later than `claim_deadline - min_claim_window`.
4. **Claim.** A submitter spends one shard with up to N claims. Each claim deletes one leaf from the shard's trie and creates one ContractsLibrary vesting UTxO for that participant. Claims on different shards run in parallel. A shard whose last leaf is claimed burns its token.
5. **Vest.** The participant claims unlocked rewards from their grant with ContractsLibrary `claimParts`. This doesn't touch our validators.
6. **Top up.** The sponsor adds to the pool. The 1% fee applies to the added amount.
7. **Close.** After `claim_deadline`, the sponsor withdraws the unpublished pool and whatever each shard still holds. After each grant's `recovery_time`, the sponsor recovers unclaimed vesting funds with ContractsLibrary `cancelParts`.

## On-chain design

### Our validator (Aiken, Plutus V3)

**`campaign` (mint and spend).** One script for every campaign. Its parameters are `vesting_script_hash`, `settings_policy`, `settings_token_name`. Its hash is both the address of every campaign and shard UTxO and the policy of their tokens. The spend handler only accepts an input holding exactly one token of its own policy, so a UTxO that skipped Create or Publish can't be spent. The campaign token is named `0x00 ++ id` and the shard token `0x01 ++ id`, where `id = blake2b_224(seed tx id ++ u16_be(seed index))`.

The reward asset may be any native token or ada.

```aiken
type CampaignDatum { CampaignState(Campaign) | ShardState(Shard) }

type Campaign {
  sponsor: Credential,
  reward: (PolicyId, AssetName),  // ("", "") for ada
  vest_cliff: Int,                // ms, added to the leaf's vest start
  vest_duration: Int,             // ms
  recovery_after: Int,            // ms after vest end
  claim_deadline: Int,            // POSIX ms
  min_claim_window: Int,          // ms, > 0
}

type Shard {
  campaign: ByteArray,            // campaign id
  epoch: Int,
  shard: Int,
  allocations: MpfRoot,           // trie of this shard's unclaimed allocations
  sponsor, reward, vest_cliff, vest_duration, recovery_after, claim_deadline,  // copied from the campaign
}

// trie key: credential tag (1 byte) ++ credential hash (28) ++ u64_be(epoch)
// trie value: u64_be(amount) ++ u64_be(vest_start)

type CampaignRedeemer {
  Publish { epoch: Int, roots: List<ByteArray> }  // campaign
  TopUp { amount: Int }                           // campaign
  Claim { claims: List<ClaimItem> }               // shard
  Close                                           // campaign or shard
}

type ClaimItem { beneficiary: Credential, epoch: Int, amount: Int, vest_start: Int, proof: Proof }

type TokenAction { Create { seed: OutputReference } | MintShards | Burn }
```

### Rules per redeemer

All redeemers except Close:

- Exactly one input from the campaign address, which blocks double satisfaction across campaigns and shards.
- The continuing output keeps its token. Only the fields the redeemer allows to change may change.

**Publish (campaign):**

- The sponsor authorises the transaction.
- Valid only up to `claim_deadline - min_claim_window`.
- Outputs 1 to K are shards, one per root, each with one freshly minted shard token, a non-empty root, the campaign's fields, and a positive reward balance.
- The pool drops by exactly what the shards hold. No insert proofs: the root is the sponsor's commitment.

**Claim (shard):**

- For each item, the leaf deletes from the shard's trie with its proof, in order.
- If the trie is now empty, the shard token burns and the grants start at output 0. Otherwise output 0 is the shard with the new root, its reward down by at most the sum of amounts, and the grants follow.
- Grant `i` goes to the ContractsLibrary vesting script address and holds at least `amount` of the reward asset. For a token reward it also holds the submitter's min-ada, which the beneficiary sweeps on their first vesting claim.
- Its inline datum is exactly `VestingDatum { beneficiary, locker: sponsor, vesting: [reward, amount], start_time: vest_start + vest_cliff, end_time: start + vest_duration, recovery_time: end + recovery_after }`.
- The transaction must be valid before `claim_deadline`.
- No signature is required.

**TopUp (campaign):**

- Pool grows by `amount`.
- The fee address from Settings receives at least `ceil(amount * fee_bps / 10000)` of the reward asset.

**Close (campaign or shard):**

- The sponsor authorises the transaction, which must be valid after `claim_deadline`.
- Every spent token of the closed kind burns. One transaction may close the campaign and all its shards.

Create rules live in the mint handler. They are the same fee check as TopUp, plus a well-formed datum: positive durations and claim window, and a deadline in the future.

### Settings

One ContractsLibrary Settings UTxO, read as a reference input and identified by its NFT, which is a validator parameter. Its fields are `fee_bps` (100) and `fee_address`. Fee changes go through Settings' propose, delay, apply flow. That gives sponsors notice of fee changes.

### ContractsLibrary use

- Vesting: `vestingScriptAddress`, `vestingDatumToData`, `claimParts`, `cancelParts`, `vestedQuantity`.
- Settings: deployment and reference-input reads.
- Bump the generated Aiken dependency from contracts-library-aiken v0.1.0 to v0.2.0 to match `@contracts-library/meshjs` 0.2.0.

## Threat model

| Attack | Defence | Test |
|---|---|---|
| Claim the same leaf twice | Claim deletes the leaf, and the root changes | Unit test: replay a proof against the new root fails |
| Redirect a claim to another address | The output datum must equal the leaf's beneficiary, and the address must be the vesting script | Unit test |
| Shorten the vesting schedule | The validator rebuilds the datum from shard fields and checks for exact equality | Property test over random schedules |
| Drain the pool alongside a claim | A shard may only drop by the sum of claimed amounts | Unit test |
| Spend two campaigns or two shards in one transaction | Exactly one campaign-address input | Unit tests |
| Fake shard without shard token | The spend handler needs one token of its own policy, minted only by Publish | Unit test |
| Sponsor drains a published shard before the deadline | A shard accepts only Claim before `claim_deadline` | Unit tests |
| Publish too close to the deadline | Publish must be valid only up to `claim_deadline - min_claim_window` | Unit test |
| Claim after the deadline | Claim must be valid before `claim_deadline` | Unit test |
| ADA reward claim mixes reward and min-ada | Grants hold at least `amount` lovelace, the shard drops by at most the sum | Unit tests |
| Skip or underpay the fee | Funding checks the fee against Settings | Unit and property tests on rounding |
| Fake Settings UTxO | Settings is identified by its NFT, a validator parameter | Unit test |
| Sponsor publishes a bad allocation or underfunds a shard | Trusted by design: the sponsor owns the funds. The indexer output and roots are published for anyone to recompute | Documented, not enforced |
| Sponsor closes early | Close requires validity after `claim_deadline` | Unit test |
| Claim batch too large | N is capped by the execution budget and transaction size | Aiken bench tests print the cost of 1, 5, 10 and 20 claims, README states N |

## Off-chain

- **`off-chain/`.** TypeScript on Mesh v2, from cardano-init. Builders: `createCampaign`, `publishEpoch`, `claimBatch`, `topUp`, `closeCampaign`. Trie handling uses `@aiken-lang/merkle-patricia-forestry`.
- **Indexer.** A `QualifyingActionSource` interface with one implementation: deposits to the demo address inside the epoch window, read from Demeter's Blockfrost-compatible API. Output is `allocations/<campaign>/<epoch>.json` with keys, values and the root. Anyone can recompute it.
- **Recipes.** `just deploy-preprod`, `just publish-epoch <campaign> <epoch>`, `just claim-all <campaign>`, `just frontend`.

## Frontend (`frontend/`, Vite + React + Mesh wallet)

- **Sponsor screen.** Create campaign (asset, pool size, schedule, deadline, with the fee shown before signing). Publish epoch. Run claims. Close.
- **Participant screen.** Connect wallet, see allocations per campaign, claim (submit as part of a batch), see each grant's vested and claimable amounts, and claim from a grant.
- Runs on preprod with `DEMETER_API_KEY` from `.env`.

## Tests

- **Aiken.** Unit tests for every redeemer and every row in the threat model. Property tests for fee rounding and schedule derivation.
- **Devnet e2e (`just test`).** Settings init, create, two epochs of deposits, publish, batched claim, partial vesting claim, top-up, close, recovery.
- **Off-chain.** Indexer pro-rata maths and trie root parity with the on-chain encoding.

## Schedule (UTC)

| When | Milestone |
|---|---|
| 10 Dec 12:00 to 14:00 | cardano-init, public repo, kickoff form, SPEC and GLOSSARY committed |
| 10 Dec evening | `campaign_token` and `campaign` Create and TopUp with fee, plus tests |
| 11 Dec | Publish and Claim with the trie, plus threat-model tests. Merkle fallback checkpoint at 22:00 |
| 12 Dec | Off-chain builders, indexer, devnet e2e green, preprod deploy |
| 13 Dec 08:00 to 15:00 | Frontend, README with addresses, upstream issue filed. Tx3 only if everything is green |
| 13 Dec 15:00 to 18:00 | Pitch PDF in `pitch/`, final commit, submission form |
| 14 Dec | Pitch preparation and demo recording |

## Out of scope

- Event-triggered assets in the build. It appears on the roadmap slide.
- Clawback of unvested rewards.
- On-chain checks of qualifying actions.
- Real DEX event sources (Oura or Dolos). The roadmap slide covers these, and the `QualifyingActionSource` interface already allows them.
- Mainnet.

## Open items

- Project name.
- Verify the PRIME budget numbers against the primary source.
- Measure the claim batch size N on devnet.
