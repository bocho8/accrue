# Accrue deck

Final text of 10 Dec 2026. Twelve slides. Numbers carry a source ID from `sources.md` in brackets. `deck.html` renders this file, `pitch.pdf` is its output. Code freeze 13 Dec 18:00 UTC. The pitch PDF for non-presenting teams is due 15 Dec 18:00 UTC.

## Accrue

Vested reward campaigns on Cardano.

A protocol funds a reward pool once. Participants earn allocations each epoch. Every claim lands in a ContractsLibrary vesting contract that the participant owns.

Live on preprod. 136 Aiken tests. No sponsor has signed yet.

Footer: Solo entry, Cardano DevX Hackathon 2026, challenge 1. Agustin Roizen, github.com/bocho8/accrue.

Notes: Twenty seconds. Say the one line, say it is solo, move on.

## Cardano has no incentive campaign engine

Bars: incentive and points infrastructure score out of 100. Ethereum 90, Sui 37.5, Cardano 28.8. The AlphaGrowth report says this score "directly gates PRIME". Gap 2.3, "Advanced incentive campaign engine": zero of four capabilities on Cardano. Accrue covers all four.

| Missing capability | Accrue |
|---|---|
| Programmatic configuration | Campaign datum |
| On-chain attribution | Shard token spent per grant |
| Verifiable accounting | Roots and allocation files |
| Public reporting | Report page, no wallet |
| Distribution partnerships | Roadmap |

Source line: https://gateway.pinata.cloud/ipfs/bafybeibw2hkvqy7bjb3j2rvirhexgf42prquwm4ci4qpcjk2zox7n3axpa [A1].

Notes: Cite the report, not the hackathon brief. The report names four missing capabilities (configuration, attribution, accounting, reporting) and lists distribution partnerships as a separate absence. Accrue covers the four. Partnerships are roadmap. The report's reference implementations are Merkl, Turtle, Royco and Galxe.

## Who pays: protocols that already pay incentives

| Protocol | TVL | Program |
|---|---|---|
| Minswap | $10.4M | 333k to 1M MIN a day to LP farms [K1, K2] |
| Liqwid | $3.2M | Up to 120k LQ a month [K3] |
| SundaeSwap | $3.1M | ISO rewards through DripDropz, Sundae Rewards [K7] |
| Indigo | $2.5M | 54.13% of INDY to DAO rewards over 5 years [K4] |
| WingRiders | $0.6M | LP farms and a boosting vault [K6] |
| Orcfax | n/a | ISPO rewards vested over 6 months [K8] |

PRIME is the channel: ₳27.0M for LP incentives, paid under published criteria [P4, P8]. Reward asset: ADA or any native token. No sponsor has signed. First conversation: the PRIME Operating Group.

Notes: The buyer is the person who sets emissions: Minswap's Kitty Farmer Committee [K2], Liqwid's rewards parameters, Indigo's DAO. Orcfax shows teams already want vesting on rewards.

## How a campaign runs

Seven steps: create (pool locked, 1% fee on top), earn, publish (one root per shard), claim (anyone submits a batch, each claim deletes a leaf and creates a grant), vest (`claimParts`), top up, close. Lanes: sponsor signs 1, 3, 6, 7. Anyone submits 4. Participant signs 5.

Measured on Yaci devnet, one 220-allocation shard (`devnet/measurements.md`):

- 25 claims fit in one transaction. 30 fails on size: 19,075 of 16,384 bytes.
- Default batch of 20: 1,403,405 lovelace fee (1.40 ADA), 12,963 bytes.
- Per claim at 20: 0.070 ADA (70,170 lovelace). At 25: 0.064 ADA. Memory 46% and CPU 22% of the limit at 20.
- 10,000 participants at 20 per transaction: 500 transactions. Shards claim in parallel.

Notes: Every claim spends a shard UTxO, so one root would queue 10,000 claims. A claim can only pay the participant, so the submitter can be anyone. The 500 is arithmetic from the measured batch size. Fees on a larger shard may differ because proofs are deeper.

## Live on preprod

| Step | Transaction |
|---|---|
| Create campaign | 237b46b8… |
| 4 qualifying deposits | c1206173…, d2abfd36…, c40f5b64…, a91b02dc… |
| Publish epoch 1, 2 shards | cf8ec993… |
| Claim, shard 0 | 34f7404c… |
| Claim, shard 1 | 5eb51b91… |
| Grant withdrawal | ce7ae772… |

Each links to `https://preprod.cardanoscan.io/transaction/<hash>`. Full hashes: `off-chain/deployments/preprod.json`.

- Campaign script `bcc9f2bf…4762`, address `addr_test1wz7vnu4l…mpva7`
- Settings NFT policy `c67c6b77…4987`
- Demo campaign id `9a0bdc8b…e584`, reward token ACCRUE `7397b80b…4067`

Each claim transaction paid two grants for a 0.40 ADA fee (398,233 and 398,728 lovelace, read from preprod). Each grant holds 1.72 ADA min-ADA (1,715,380 lovelace), fronted by the submitter, which goes to the participant.

Notes: If preprod is slow, play the backup video and open the transactions on the explorer.

## How it earns: 1% on top of every amount funded

| Reference | Fee |
|---|---|
| Streamflow vesting | 0.21 SOL + 0.19% [C10] |
| Merkl airdrop | 0.5% [C2] |
| Accrue, treasury programs (roadmap) | 0.5% |
| Accrue | 1% on top, paid once |
| Merkl encompassing | 1.5% [C2] |
| Merkl standard campaign | 3%, down to 1.5% above $5M [C1] |

The sponsor pays the fee on top of the pool, from its own budget. Participants never lose 1%. The validator checks the fee against the ContractsLibrary Settings reference input. Admin and fee address: multisig. Infrastructure: about $120 a month [T5, T6].

Treasury programs such as PRIME, roadmap: separate Settings deployment with a published fee policy, 0.5% capped at documented cost recovery, public multisig for admin and fee address, annual public fee report, Apache-2.0 code PRIME can fork.

Notes: Say "on top" out loud. A treasury judge will ask whether participants lose 1%. They do not.

## What carries the rest

| Scenario | Funded a year | 1% fee | Hosted campaigns, part-time | Full-time |
|---|---|---|---|---|
| Conservative | $200k | $2,000 | 8 | 15 |
| Base | $1.0M | $10,000 | 6 | 14 |
| PRIME captures 25% | $1.87M | $18,700 | 4 | 12 |
| PRIME captures 100% | $4.49M | $44,900 | 0 | 6 |

Break-even on the fee alone: infrastructure after $146k funded a year, a part-time maintainer ($3,000 a month) at $3.75M, a full-time one ($6,000 a month) at $7.35M. PRIME's whole LP line is about $3.49M at today's ADA price [P4, M4].

Roadmap line: hosted campaigns at $400 a month each. We run the event source, the allocation run and claim batching. Merkl sells the same service as a +1% managed tier [C3].

Notes: All volumes are our assumptions, written out in `research.md`. Full-time break-even is not in year one on Cardano volume we can see. Say it. Hosted campaigns are not built.

## Why now

- PRIME was enacted on 17 Aug 2026. Its LP incentives flow in months 5 to 12, about mid-January to mid-August 2027 [P11, P6, P13].
- It wants TVL "that persists after incentives taper" [P7]. Its proposal names no rail to pay or vest LP incentives [P10].
- Cardano DeFi TVL fell from $248.9M on 5 Nov 2025 to $38.9M [M2, M1]. Minswap's docs describe no vesting on farmed MIN [K1].
- Galxe ended campaigns on 5 Dec 2026. Sablier stopped building in July [C14, C8]. Merkl's first non-EVM chain was Stellar [C6].

Notes: Do not say vesting would have saved the TVL. Do not claim PRIME has chosen us or anyone.

## Competition

| | Cardano | Vesting | Campaign allocation | Who pays |
|---|---|---|---|---|
| Merkl | No | No | Yes | Sponsor, 3% to 1.5% |
| Streamflow | No | Yes | Airdrops | Sponsor and claimant |
| Sablier, Hedgey | No | Yes | Airdrops | Claimant, flat; Hedgey free |
| Sundae Rewards, TosiDrop, DripDropz | Yes | TosiDrop, once | Sponsor supplies the list | Claimant, about 1 ADA a claim |
| Own farm contracts | Yes | Not in Minswap's docs | Yes | Engineering time |
| Accrue | Yes | Yes | Yes, on-chain roots | Sponsor, 1% on top |

Vesting alone does not earn: Hedgey took $85 in fees in 12 months, Sablier $45k. Campaign engines do: Merkl took $1.84M [C4, C9, C13].

Notes: Where we lose: a protocol that wants liquid rewards and a finished dashboard today should keep its farm or use Sundae Rewards. The real threat is Merkl adding Cardano. Our answer is native eUTxO contracts, vesting in the claim transaction, and a lower rate.

## Security

Tests, counted 10 Dec 2026: 136 Aiken (132 unit, 4 property), 42 off-chain, 64 frontend.

- Each row of the threat model has a test: replayed claim, redirected claim, shortened schedule, pool drain, two campaigns in one transaction, skipped fee, fake Settings, early close, publish inside the claim window, claim after the deadline.
- The validator rebuilds each grant's vesting datum from campaign fields and requires exact equality.
- Oversized batches fail on size, so N is capped at 25 by measurement, not by rule.
- Griefing with small batches only delivers grants faster, and the griefer pays the fee.
- Trusted by design: the sponsor's allocation list. Indexer output and roots are public, so anyone can recompute them.

ContractsLibrary vesting has Lean 4 proofs against its compiled validator [T2]. They do not cover our validators. The library is pre-release and unaudited [T1]. Ours need an external audit before mainnet.

Notes: Be precise about the proofs. Do not name an audit firm.

## Tools used

| Tool | Use | Where |
|---|---|---|
| cardano-init | First commit: Aiken, Mesh, Yaci devnet, `just build`, `just test` | |
| Aiken | Campaign validator, Plutus V3 | `on-chain/validators/campaign.ak` |
| ContractsLibrary vesting | Every grant. On-chain: rebuild `VestingDatum`, check equality. Off-chain: `claimParts`, `vestedQuantity` | `on-chain/lib/accrue/grant.ak`, `off-chain/src/grants.ts` |
| ContractsLibrary Settings | `fee_bps` and `fee_address` as a reference input. Fee changes go through propose, delay, apply | `on-chain/lib/protocol_settings.ak`, `off-chain/src/settings.ts` |
| MeshJS | Transaction builders and the frontend wallet | `off-chain/src/campaign.ts` |
| Merkle Patricia Forestry | Shard roots. Claims delete leaves with proofs | `on-chain/lib/accrue/allocations.ak` |
| Event-triggered assets | Evaluated, not used. It is a time-based bond that holds ada only and needs our own CIP-113 deployment, about a day and a half solo | |

Notes: Say which library functions we call, where, and why Event-triggered assets stayed out. Upstream issue about datum-reading payees is not filed yet.

## Roadmap and ask

Roadmap:

1. Dolos MiniBF, then Oura for time-weighted LP positions.
2. Tx3 claim definition, so wallets can build claims.
3. Reward streams through Event-triggered assets, once payees can read a datum.
4. Hosted campaigns at $400 a month.
5. Mainnet after an external audit, timed for PRIME Phase 3 in January 2027.

Ask:

- The $5,000 mainnet award toward an external audit [H3].
- An introduction to the PRIME Operating Group and AlphaGrowth.
- Review of the treasury fee policy with Intersect.
- Two protocols to run a preprod campaign in January.

Notes: Close on the ask. One sentence each. The $5,000 may arrive as ADA, so the audit gap moves with the price. No audit quote exists yet.
