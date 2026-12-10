# Accrue deck

Draft of 2026-12-10, revised after three judge reviews. Twelve slides. Numbers carry a source ID from `sources.md` in brackets. Speaker notes sit under each slide. Re-render before the 13 Dec 18:00 UTC code freeze. Pre-screening is 14 Dec. The pitch PDF for non-presenting teams is due 15 Dec 18:00 UTC.

## Accrue

Vested reward campaigns on Cardano.

A protocol funds a reward pool once. Participants earn allocations each epoch. Every claim lands in a ContractsLibrary vesting contract that the participant owns.

Solo entry, Cardano DevX Hackathon 2026, challenge 1. [TBD: name, repo URL]

Notes: Twenty seconds. Say the one line, say it is solo, move on. The judges know the challenge.

## Cardano pays for liquidity that leaves

- Incentives & points: 28.8 out of 100. Cardano overall: 51.3 [A1, A2]. Source line on the slide: "AlphaGrowth, via the hackathon brief".
- Cardano DeFi TVL: $248.9M on 5 Nov 2025, $38.9M today [M2, M1].
- Farmed rewards arrive liquid. Minswap's farm docs describe no vesting on MIN rewards [K1].
- Cardano distributors charge the participant about 1 ADA per claim [C16 to C18].
- No Cardano tool we found lets a sponsor commit rewards on-chain, so they can't be withheld once published, and vest them in the same transaction.

Notes: Do not say vesting would have saved the TVL. Say: the money spent on incentives pays out liquid, and the liquidity went. The 28.8 is the organizer's figure from the kickoff. We could not read the AlphaGrowth report itself, so say "the audit the organizers cited". The 51.3 comes from press coverage.

## Who pays

Cardano DeFi protocols that already pay token incentives.

| Protocol | TVL | Program |
|---|---|---|
| Minswap | $10.4M | 333k to 1M MIN a day to LP farms [K1] |
| Liqwid | $3.2M | Up to 120k LQ a month to lenders and borrowers [K3] |
| Indigo | $2.5M | 54.13% of INDY to DAO rewards over 5 years [K4] |
| SundaeSwap | $3.1M | ISO rewards through DripDropz, then Sundae Rewards [K7] |
| WingRiders | $0.6M | LP farms and a boosting vault [K6] |
| Orcfax | n/a | ISPO rewards vested 6 months through TosiDrop [K8] |

PRIME is the channel: ₳27.0M for LP incentives, paid to protocols under published criteria [P4, P8].

On the slide: "No sponsor has signed. First conversation: PRIME Operating Group." and "Reward asset: ADA or any native token."

Notes: The buyer is the person who sets emissions: Minswap's Kitty Farmer Committee [K2], Liqwid's rewards parameters, Indigo's DAO. Orcfax is the proof that teams already want vesting on rewards and pay a per-claim operator for it. PRIME pays in ADA, so ADA as the reward asset matters. [TBD: any sponsor conversation by 15 Dec]

## How a campaign runs

Diagram: one horizontal line of seven steps. Sponsor on the left, participant on the right.

1. Create. Sponsor locks the pool and mints the campaign token. The 1% fee is paid on top, in the same transaction.
2. Earn. Participants take qualifying actions during an epoch.
3. Publish. Sponsor signs one root per epoch, split into shards. Each shard UTxO holds a slice of the epoch's allocations as a Merkle Patricia Forestry root.
4. Claim. Anyone submits a batch. Each claim deletes a leaf with its proof and creates one grant for that participant. [N] claims per transaction, shards claim in parallel; [X] transactions per 10,000 participants (measured on devnet).
5. Vest. Participant withdraws with ContractsLibrary `claimParts`. Our validators are not involved.
6. Top up. Sponsor adds to the pool. 1% again, on top.
7. Close. After the deadline the sponsor takes back the unclaimed pool, and after each grant's recovery time, what the participant left.

Rules under the diagram:

- Claim window: Publish must land at least `min_claim_window` before the claim deadline. A sponsor cannot publish and close straight away.
- Once a shard is published, its funds leave only through claims until the claim deadline. There are no on-chain inserts.

Notes: The point is step 4. A claim cannot pay anyone but the participant, and the validator rebuilds the vesting schedule from campaign fields. That is why the submitter can be anyone, including our batcher. Shards exist because every claim spends a shard UTxO. One root would make 10,000 claims queue behind each other.

## Demo

Live on preprod. [TBD: preprod campaign address, policy ID, tx links]

1. Sponsor screen: create a campaign. The fee shows before signing, on top of the pool.
2. Two wallets deposit the demo token to the demo address. That is the qualifying action.
3. `just publish-epoch`: indexer reads deposits through Demeter, writes the allocation shards and roots.
4. `just claim-all`: one transaction per shard, [N] claims each. Per claim: [TBD: measured] ex-units, [TBD: measured] ADA in fees.
5. Participant screen: vested and claimable amounts move with the clock. Claim part of a grant.
6. Top up, then close after the deadline.

Min-ADA: for token rewards the submitter fronts about 1.2 to 1.5 ADA min-UTxO per grant. It stays in the grant and goes to the participant.

Notes: Record this as a backup video. If preprod is slow on the day, play the video and show the transactions on an explorer. Keep it under four minutes.

## How it earns

1% of every amount funded, paid on top of the reward pool from the sponsor's own budget. It never reduces what participants receive. The validator checks it against the Settings UTxO.

| Reference | Fee | Row |
|---|---|---|
| Streamflow vesting | 0.21 SOL + 0.19% | C10 |
| Merkl airdrop | 0.5% | C2 |
| Accrue, treasury programs (roadmap) | 0.5%, capped at documented cost recovery | |
| Accrue | 1% on top, paid once by the sponsor | |
| Merkl encompassing | 1.5% | C2 |
| Merkl standard campaign | 3%, down to 1.5% above $5M | C1 |

Settings admin and fee address: multisig, keys listed in the README.

Treasury terms (roadmap): separate Settings deployment with a published fee policy, 0.5% capped at documented cost recovery, admin and fee address held by a public multisig, an annual public fee report, Apache-2.0 code PRIME can fork.

Infrastructure costs about $120 a month (two Demeter Pro I ports at $50, one VPS) [T5, T6].

Notes: Say "on top" out loud. A judge from a treasury program will ask whether participants lose 1%. They don't. Then say the hard part before they ask. Next slide.

## What carries the rest

| Scenario | Funded a year | 1% fee | Hosted campaigns needed, part-time | Full-time |
|---|---|---|---|---|
| Conservative | $200k | $2,000 | 8 | 15 |
| Base | $1.0M | $10,000 | 6 | 14 |
| PRIME captures 25% | $1.87M | $18,700 | 4 | 12 |
| PRIME captures 100% | $4.49M | $44,900 | 0 | 6 |

Break-even on the fee alone: infrastructure after $146k funded a year, a part-time maintainer at $3.75M, a full-time one at $7.35M. PRIME's entire LP line is about $3.49M at today's ADA price [P4, M4].

Roadmap line: hosted campaigns at $400 a month each. We run the event source, the allocation run and claim batching. Merkl sells the same service as a +1% managed tier [C3].

Notes: All volumes are our assumptions, written out in research.md. The base case is five sponsors at $200k a year each. Minswap's floor emissions alone are about $294k a year at today's MIN price [K1, M5]. Maintainer costs: $3,000 a month part time, $6,000 full time. Full-time break-even is not in year one on Cardano. Say it. Hosted campaigns are not built.

## Why now

- PRIME was enacted on 17 Aug 2026 [P11]. Its LP incentives flow in months 5 to 12, about mid-January to mid-August 2027 [P6, P13].
- PRIME says it wants TVL "that persists after incentives taper" [P7]. Its proposal names no rail to pay or vest LP incentives [P10].
- The EVM tools are leaving the field. Galxe ended campaigns on 5 Dec 2026 [C14]. Sablier stopped building in July [C8]. Merkl added its first non-EVM chain in May, and it is not Cardano [C6].

Notes: The window is the PRIME release vote at the end of month 4, about now, and the first Phase 3 campaigns in January. The ask on the last slide follows from this. Do not claim PRIME has chosen us or anyone.

## Competition

| | Cardano | Vesting | Campaign allocation | Who pays |
|---|---|---|---|---|
| Merkl | No | No | Yes | Sponsor, 3% to 1.5% |
| Streamflow | No | Yes | Airdrops | Sponsor and claimant |
| Sablier, Hedgey | No | Yes | Airdrops | Claimant, flat; Hedgey free |
| Sundae Rewards, TosiDrop, DripDropz | Yes | TosiDrop supported it once | Sponsor uploads a list | Claimant, about 1 ADA per claim |
| Own farm contracts | Yes | Not in Minswap's docs | Yes | Engineering time |
| Accrue | Yes | Yes, ContractsLibrary | Yes, on-chain roots | Sponsor, 1% on top |

Vesting alone does not earn: Hedgey made $85 in fees in 12 months, Sablier $45k [C13, C9]. Campaign engines do: Merkl $1.84M [C4].

Notes: Where we lose: a protocol that wants liquid rewards and a finished dashboard today should keep its own farm or use Sundae Rewards. The real threat is Merkl adding Cardano. Our answer is native eUTxO contracts, vesting in the claim transaction, and a lower rate.

## Security

- Vesting is ContractsLibrary linear vesting, unchanged. Its Lean 4 proofs run against the compiled validator: completeness, soundness and rejection of over-release, datum tampering and double satisfaction [T2].
- Our validators rebuild each grant's vesting datum from campaign fields and require exact equality. A claim cannot shorten a schedule or redirect a grant.
- Threat model, one test per row: replayed claim, redirected claim, shortened schedule, pool drain, two campaigns in one transaction, skipped fee, fake Settings, early close, publish inside the claim window, oversized batch (batch capped at N, measured).
- Grief by small batches: claims are permissionless, so a griefer only delivers grants to participants faster and pays the fees. Shards limit contention.
- Trusted by design: the sponsor's allocation list. The indexer output and roots are public so anyone can recompute them. Once published, a shard's funds leave only through claims until the deadline.
- [TBD: test count, devnet e2e result]

On the slide, keep: "The Lean proofs cover ContractsLibrary vesting, not our validators."

Notes: Be precise about the proofs. They cover the library's vesting validator on a fixed standard instance, not our campaign validators. ContractsLibrary is a pre-release and not audited yet [T1]. Our validators need an external audit before mainnet. Do not name a firm.

## Tools used

- cardano-init: first commit, Aiken + Mesh + Yaci devnet, `just build` and `just test` [T7].
- ContractsLibrary vesting: every grant is a library vesting UTxO. On-chain, `on-chain/lib/accrue/grant.ak` rebuilds the `VestingDatum` and checks equality. Off-chain `vestingDatumToData`, `claimParts`, `cancelParts`, `vestedQuantity`: [TBD: path].
- ContractsLibrary Settings: `fee_bps` and `fee_address`, read as a reference input in `on-chain/lib/protocol_settings.ak` (`get_settings_datum`). Deployed and updated through `launchParts`, `proposeParts`, `applyParts` in `off-chain/src/settings.ts`. Fee changes go through propose, delay, apply, so sponsors get notice.
- ContractsLibrary authorization: sponsor checks in `on-chain/lib/accrue/campaign.ak`.
- Demeter: the Blockfrost-compatible API for the indexer and the frontend on preprod [T5].
- Merkle Patricia Forestry for the shard roots, in `on-chain/lib/accrue/allocations.ak` [T7].
- Not in the build: Event-triggered assets. It is a CIP-113 bond backed by ADA vaults with time-based coupons [T4]. A CIP-113 core deployment on preprod costs about a day and a half solo. Upstream issue, to be filed: payees that read a datum, so coupons can pay straight into vesting. [TBD: issue URL]

Notes: This slide is for Robertino. Say which library functions we call, where, and why we left Event-triggered assets out. The upstream issue turns the gap into a contribution.

## Roadmap and ask

Roadmap:

1. Dolos MiniBF first (Blockfrost-compatible, the indexer swap is a URL change), then Oura for time-weighted LP positions with rollback-safe finality.
2. Tx3 claim definition, so wallets and other tools can build claim transactions.
3. Reward streams through Event-triggered assets once payees can read a datum.
4. Mainnet after an external audit, timed for PRIME Phase 3 in January 2027.

Ask:

- The $5,000 mainnet support toward an external audit [H3]. Gap: [TBD: audit quote] minus $5,000, from [TBD: source].
- An introduction to the PRIME Operating Group and AlphaGrowth.
- Review of the treasury fee policy with Intersect.
- Two protocols willing to run a preprod campaign in January.

Notes: Close on the ask. One sentence each. Prizes are likely paid in ADA or a Cardano stablecoin, so the $5,000 may arrive as ADA; the audit gap moves with the ADA price. For Santiago: Dolos MiniBF replaces Demeter with a URL change, Oura adds LP positions, and Tx3 is the claim definition. For Bora: the Foundation has PRIME context. End there.
