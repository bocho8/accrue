# Accrue deck

Twelve slides. `deck.html` is the source of the slides and `pitch.pdf` is its render. The slides carry a picture and a few words each. The detail lives in the notes below, for saying out loud. Source IDs in brackets point to `sources.md`.

## 1. Accrue

Reward campaigns that vest, on Cardano. Sponsor funds a pool, people earn by using it, rewards vest every day. Live on preprod, 136 validator tests, one person built it.

Notes: Twenty seconds. Say the one line, say it is solo, move on.

## 2. Cardano is missing a campaign engine

Bars: incentive infrastructure score, Ethereum 90, Sui 37.5, Cardano 28.8. "Directly gates PRIME." 0/4 to 4/4: campaign configuration, on-chain attribution, verifiable accounting, public reporting. Distribution partners on the roadmap. [A1]

Notes: Cite the AlphaGrowth report, not the hackathon brief. Gap 2.3 names four missing capabilities and lists distribution partnerships as a separate absence. Accrue answers each of the four: the campaign datum, the shard token every grant spends, the roots plus the allocation files, and the report page that needs no wallet. The report's reference implementations are Merkl, Turtle, Royco and Galxe.

## 3. Protocols already pay for incentives

Table: Minswap, Liqwid, SundaeSwap, Indigo, WingRiders, Orcfax, with TVL and what each pays today. ₳27.0M of PRIME LP incentives, paid from mid-January 2027. No sponsor has signed yet. [M6, K1 to K8, P4, P8]

Notes: The buyer is whoever sets emissions: Minswap's Kitty Farmer Committee [K2], Liqwid's rewards parameters, Indigo's DAO. Orcfax shows teams already want vesting on rewards. The first conversation is the PRIME Operating Group. The reward can be ADA or any native token.

## 4. How a campaign runs

Seven steps: create, earn, publish, claim, vest, top up, close. 25 claims fit in one transaction, 0.07 ADA fee per claim, 500 transactions for 10,000 people.

Notes: The sponsor signs create, publish, top up and close. Anyone can submit claims, because a claim can only pay the participant. The participant signs withdrawals. Each epoch splits into shards, each its own UTxO, so claims run in parallel instead of queueing on one root. A batch of 20 costs 1.40 ADA and uses 46% of the memory limit and 22% of the CPU limit. 30 claims fail on size, 19,075 of 16,384 bytes. The 500 is arithmetic from the measured batch on one 220-allocation shard. Deeper proofs on bigger shards cost more.

## 5. Live on preprod

Every step of the demo campaign as a transaction link: create, four deposits, publish epoch 1 in 2 shards, two claims, one withdrawal.

Notes: Open one link on the explorer. Each claim paid two grants for a 0.40 ADA fee. Each grant holds 1.72 ADA min-ADA, which the submitter fronts and the participant gets. Then open the report page at `#/c/9a0bdc8b…` and press Verify all: the browser rehashes the allocation file and matches the roots on chain.

## 6. 1% on top. Participants keep 100%.

Bars of the fee on funded amounts: Merkl campaign 3%, Merkl encompassing 1.5%, Accrue 1%, Merkl airdrop 0.5%, Accrue for treasuries 0.5% on the roadmap. The rate lives in a ContractsLibrary Settings UTxO, changed by multisig. [C1, C2]

Notes: Say "on top" out loud. A treasury judge will ask whether participants lose 1%. They don't. The validator checks the fee against the Settings reference input. Treasury terms, on the roadmap: a separate Settings deployment, 0.5% capped at cost recovery, a public multisig, an annual fee report, Apache-2.0 code PRIME can fork. Infrastructure costs about $120 a month [T5, T6].

## 7. One PRIME-sized program nearly pays a maintainer

Bars of yearly funding needed to break even on the 1% fee: infrastructure $146k, part-time maintainer $3.75M, full-time $7.35M. PRIME LP incentives: $3.49M. Hosted campaigns at $400 a month cover the rest, on the roadmap. [P4, M4]

Notes: The volumes are our assumptions, written out in `research.md`. Maintainer cost is $3,000 a month part time and $6,000 full time. A full-time maintainer is not covered in year one on Cardano volume we can see. Say it. Hosted campaigns are not built. Merkl sells the same service as a +1% managed tier [C3].

## 8. Why now

Timeline: DeFi TVL $248.9M in Nov 2025, PRIME enacted Aug 2026, TVL $38.9M and Galxe leaves in Dec 2026, PRIME LP rewards start Jan 2027. PRIME wants TVL "that persists after incentives taper" and names no way to pay or vest them. [M1, M2, P6, P7, P10, P11, P13, C14]

Notes: Don't say vesting would have saved the TVL. Don't claim PRIME has chosen us or anyone. Sablier stopped building in July [C8]. Merkl's first non-EVM chain was Stellar [C6].

## 9. Nobody else does all three on Cardano

Matrix of on Cardano, vesting and campaigns for Merkl, Streamflow, Sablier and Hedgey, Sundae Rewards and TosiDrop, a protocol's own farm, and Accrue. Fees in 12 months: Merkl $1.84M, Hedgey $85. [C1 to C19]

Notes: Where we lose: a protocol that wants liquid rewards and a finished dashboard today should keep its farm or use Sundae Rewards. The real threat is Merkl adding Cardano. Our answer is native eUTxO contracts, vesting in the claim transaction, and a lower rate.

## 10. Every known attack has a test

136 validator tests, 10 of 10 threats tested, full lifecycle e2e on devnet. The ten: replayed claim, redirected claim, shortened vesting, pool drain, two campaigns in one transaction, skipped fee, fake Settings, early close, publish inside the claim window, claim after the deadline. External audit before mainnet.

Notes: The validator rebuilds each grant's vesting datum from campaign fields and requires exact equality. Griefing with small batches only delivers grants sooner, and the griefer pays the fee. The sponsor's allocation list is trusted by design, and anyone can recompute it from the public files. ContractsLibrary vesting has Lean 4 proofs against its compiled validator [T2]. They don't cover our validator. The library is pre-release and unaudited [T1]. Don't name an audit firm.

## 11. Built on the designated tools

cardano-init, ContractsLibrary Vesting and Settings, Aiken, MeshJS, Merkle Patricia Forestry. Event-triggered assets: not used, because its payouts can't carry a vesting datum. Upstream issue drafted.

Notes: On-chain, `grant.ak` rebuilds the `VestingDatum`. Off-chain, `grants.ts` calls `claimParts` and `vestedQuantity`. Settings holds `fee_bps` and `fee_address`, and fee changes go through propose, delay, apply. Event-triggered assets also holds ada only and needs our own CIP-113 deployment, about a day and a half solo. The issue text is in `upstream-issue.md`.

## 12. Next, and what we ask

Next: audit, then mainnet for PRIME in January 2027. Read LP positions with Oura. Claims wallets can build, with Tx3. Hosted campaigns. Ask: $5,000 toward the audit [H3], an intro to the PRIME Operating Group, two protocols for a January campaign.

Notes: Close on the ask, one sentence each. The $5,000 may arrive as ADA, so its value moves with the price. No audit quote exists yet. Also worth asking for: an AlphaGrowth intro and an Intersect review of the treasury fee policy.
