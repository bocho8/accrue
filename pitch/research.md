# Accrue business research

Draft of 2026-12-10. Every number has a row ID that points to `sources.md`. Assumptions are labelled as ours.

## Summary

- Who pays: Cardano DeFi protocols that pay token incentives to LPs, lenders and stability-pool depositors. Minswap, Liqwid, Indigo, SundaeSwap and WingRiders run or ran such programs (K1 to K7). PRIME adds ₳27.0M of LP incentives from about mid-January 2027 (P4, P13).
- How it earns: 1% of every amount funded into a reward pool, enforced on-chain. This is a third of Merkl's 3% headline rate and about five times Streamflow's 0.19% vesting fee (C1, C10).
- The honest part: 1% of the Cardano incentive volume we can see covers infrastructure (about $120 a month) after $146k of funded rewards a year. It does not pay a maintainer unless Accrue carries about $3.7M to $7.3M a year, which is more than PRIME's whole LP line at today's ADA price. A second revenue line, hosted campaigns at a monthly price, has to carry the maintainer. That line is roadmap, not built.

## The gap

| Fact | Value | Row |
|---|---|---|
| Incentives & points category score | 28.8 (organizer's figure; audit report not found) | A1 |
| Cardano overall score, same audit | 51.3/100 vs Ethereum 96.3, Sui 72.3 (secondary) | A2, A3 |
| Cardano DeFi TVL, 5 Nov 2025 | $248.9M | M2 |
| Cardano DeFi TVL, 10 Dec 2026 | $38.9M, down 84% | M1 |
| PRIME's stated aim | TVL "that persists after incentives taper" | P7 |
| Distribution rail named in the PRIME proposal | none | P10 |
| Cardano incentive tools today | per-claim distributors (Sundae Rewards, TosiDrop, DripDropz) and free vesting contracts; none combines campaign allocation, a fee and vesting in one validator that we found | C16 to C19 |

The TVL drop is context, not proof that vesting would have stopped it. Our claim is narrower: farmed rewards on Cardano today pay out liquid (Minswap docs mention no vesting on farmed MIN, K1), PRIME says it wants liquidity that stays, and nothing on Cardano lets a sponsor commit to rewards that unlock over time without running its own contracts.

## Competitors

As of 2026-12-10. "Not listed" means we did not find it on their site, not that it does not exist.

| Name | What it does | Fee model | Cardano | Earns (12 months) | Row |
|---|---|---|---|---|---|
| Merkl | Incentive campaigns on EVM chains: offchain engine computes rewards, users claim from a Merkle root | 3% of distributed rewards, falling to 1.5% above $5M; airdrops 0.5%; managed campaigns +1% | No. First non-EVM chain was Stellar in May 2026 | $1.84M | C1 to C6 |
| Sablier | Vesting streams and airdrops on EVM chains | Flat $0.99 per withdrawal, up to $1.99 per airdrop claim | No. In maintenance mode since July 2026 | $45k | C7 to C9 |
| Streamflow | Vesting, locks, airdrops, staking on Solana | Vesting 0.21 SOL + 0.19%; locks 0.21 SOL + 0.5% | No | $1.62M | C10, C11 |
| Hedgey | Vesting plans and token claims on EVM | Free; vesting labelled legacy | No | $85 | C12, C13 |
| Galxe | Quest campaigns | Free and enterprise tiers; campaign business shut down Dec 2026 | Not listed | n/a | C14 |
| Layer3 | Quest and distribution campaigns | Service fees to protocols; no public rate card | Not listed | n/a | C15 |
| Sundae Rewards | Token distribution service for Cardano projects, atomic claims | Per claim, under 1 ADA | Yes | not public | C16 |
| TosiDrop | Claim portal for ISPO and project rewards; supported 6-month vesting for Orcfax | About 1.14 ADA service fee per claim (secondary) | Yes | not public | C17 |
| DripDropz | Token delivery to delegators | Per-claim service fee (about 1.7 ADA all-in in 2022) | Yes | not public | C18 |
| Open-source vesting (ADAO, jpg.store, ContractsLibrary) | Vesting contracts a team deploys itself | Free | Yes | none | C19, T1 |
| In-house farms (Minswap, Indigo, WingRiders) | Each protocol runs its own emissions contracts | Engineering time | Yes | n/a | K1 to K6 |

What the table says:

1. Vesting alone does not earn. Hedgey made $85 in a year and Sablier $45k, then stopped building. Streamflow earns on Solana, but its revenue mixes locks, staking and airdrops.
2. Campaign engines earn. Merkl took $1.84M in fees in the last 12 months on rewards sized in the tens of millions per month (C4, C5).
3. On Cardano, distribution is priced per claim and paid by the user. The participant pays the operator on every claim. Accrue charges the sponsor once, on-chain, and the pool sits at a validator, not with us.
4. Merkl moving to non-EVM chains is the main competitive risk. If it adds Cardano, it brings 200+ protocol relationships. Our answer is native eUTxO contracts, vesting in the same transaction as the claim, and a lower rate.

Where we lose: a protocol that wants liquid rewards and a polished dashboard today should use its own farm or Sundae Rewards. A team that only needs a vesting contract for its own treasury should use ContractsLibrary vesting directly, for free.

## First customers

Ranked by fit: an active or recent incentive program, rewards paid in a native token, and TVL on DefiLlama.

| Protocol | Category | Cardano TVL | Incentive program | Row |
|---|---|---|---|---|
| Minswap | DEX | $10.4M | MIN farms, 333,333 to 1,000,000 MIN a day, farms rebalanced every two weeks by a committee. At $0.00242 that is $294k to $883k a year | K1, K2, M5, M6 |
| Liqwid | Lending | $3.2M | LQ market rewards, capped at 120k LQ a month (about $72k a year at today's price). Current status unconfirmed | K3, M5, M6 |
| Indigo | CDP | $2.5M | 54.13% of INDY to DAO rewards over 5 years, paid to stability-pool depositors, stakers and LPs | K4, K5, M6 |
| SundaeSwap | DEX | $3.1M (V4) | ISO rewards through DripDropz, then its own Sundae Rewards service | K7, M6 |
| WingRiders | DEX | $0.6M | Farm rewards and a boosting vault for LPs | K6, M6 |
| Orcfax | Oracle | not on DefiLlama | ISPO rewards vested over 6 months through TosiDrop. The closest existing case to what Accrue does | K8 |
| VyFi, CSwap | DEX | $0.36M each | Named as participants in the July 2026 treasury LP-rewards proposal | K9, M6 |
| PRIME (AlphaGrowth and the Operating Group) | Treasury program | n/a | ₳27.0M LP incentives, Phase 3, published eligibility criteria | P4, P8 |

PRIME is a channel more than a customer. It funds incentive campaigns that run on protocols like those above. If PRIME's criteria name a vesting requirement or an approved rail, every protocol it funds becomes a sponsor. Nobody at AlphaGrowth or the Operating Group has said anything to us. That conversation is the first sales step.

## Pricing

Recommendation: keep 1% of every amount funded, charged in the reward asset, enforced by the validator, set in the ContractsLibrary Settings UTxO.

Why 1%:

- It sits between the reference points. Streamflow's vesting fee is 0.19%, Merkl's airdrop fee 0.5%, its encompassing campaigns 1.5%, its standard campaigns 3% to 1.5% (C1, C2, C10). Accrue does what a Merkl campaign does plus vesting, at a third of Merkl's entry rate.
- One rule fits on a slide and a validator checks it. Tiers like Merkl's need off-chain accounting of each sponsor's history, which the validator cannot see.
- It is paid once, by the sponsor, at funding, on top of the reward pool from the sponsor's own budget. It never reduces what participants receive. The participant pays only the Cardano fee to claim. On today's Cardano tools the participant pays the operator on every claim (C16 to C18).
- Settings lets us change it with notice through the propose, delay, apply flow. A tiered or lower rate for a treasury program is a Settings change, not a redeploy.

What 1% does not do: it does not cover a maintainer at Cardano's current volume. See the model below.

Option to test with the first two sponsors: 1% with no minimum, versus 1.5% that includes a hosted allocation run. Whichever they accept tells us what the hosted line is worth.

## Revenue model

### Assumptions (ours)

| Input | Value | Basis |
|---|---|---|
| ADA price | $0.1294 | M4. PRIME's $4.32M line is ₳27.0M, which is $3.49M today |
| Fee | 1% of funded amount | SPEC |
| Conservative volume | $200k a year | Two small sponsors at about $100k each. A Liqwid-size cap is $72k a year (K3) |
| Base volume | $1.0M a year | Five sponsors at about $200k each. Minswap's floor emissions alone are $294k a year (K1) |
| PRIME captures 25% | Base + 25% of PRIME LP line = $1.87M | P4, M4 |
| PRIME captures 100% | Base + 100% of PRIME LP line = $4.49M | Upper bound, not a forecast |
| Year | 12 months from mainnet launch, which we do not have a date for | [TBD] |

Funded volume counts the reward pool at the time it is funded, valued in USD at today's prices. Reward tokens like MIN and LQ fell hard this year, so revenue in USD moves with them.

### Monthly cost to run

| Item | Monthly | Basis |
|---|---|---|
| VPS for indexer and claim batcher | $6.50 | T6, €5.49 converted at our assumed rate |
| Demeter mainnet Blockfrost-compatible port, Pro I | $50 | T5 |
| Demeter second port (Ogmios or UTxO RPC for submission), Pro I | $50 | T5 |
| Demeter preprod port, Flexible | about $5 | T5, our usage estimate |
| Domain, monitoring | $10 | Our assumption |
| Infrastructure total | about $121.50 | |
| One maintainer, part time | $3,000 | Our assumption [TBD: founder's real number] |
| One maintainer, full time | $6,000 | Our assumption [TBD] |

Not included: a security audit before mainnet (no quote yet, [TBD: audit quote]), Cardano fees for batched claims (the submitter pays them; under the hosted line we would), and legal.

### Fee revenue by scenario

| Scenario | Funded per year | 1% fee per year | Per month |
|---|---|---|---|
| Conservative | $200k | $2,000 | $167 |
| Base | $1.0M | $10,000 | $833 |
| PRIME captures 25% | $1.87M | $18,700 | $1,561 |
| PRIME captures 100% | $4.49M | $44,900 | $3,746 |

### Break-even on the fee alone

| Cost base | Per year | Funded volume needed at 1% |
|---|---|---|
| Infrastructure only | $1,458 | $146k |
| Infra + part-time maintainer | $37,458 | $3.75M |
| Infra + full-time maintainer | $73,458 | $7.35M |

Reading it plainly:

- The fee covers infrastructure in every scenario, from the first small sponsor.
- With a part-time maintainer, the fee alone breaks even only if PRIME routes all of its LP incentives through Accrue and five other sponsors do too. We should not plan on that.
- With a full-time maintainer, the fee alone needs more than all visible Cardano incentive volume. For scale, Merkl earns $1.84M a year across dozens of EVM chains whose TVL dwarfs Cardano's $38.9M (C4, M1, M3).

### Second line: hosted campaigns (roadmap)

What it is: we run the qualifying-action source (Oura or Dolos on real DEX and lending events), compute allocations each epoch, publish the root, batch claims and publish the allocation files. The sponsor signs the publish transaction. Merkl sells the same service as a +1% managed tier (C3).

Proposed price: $400 a month per active campaign. Cost to serve is under $20 a month on top of the shared infrastructure. That price sits in the few-hundred-dollar band for a protocol team's tool and stays below what a protocol pays an engineer to run its own farm.

| Scenario | Fee per month | Hosted campaigns to break even, part-time | Full-time |
|---|---|---|---|
| Conservative | $167 | 8 | 15 |
| Base | $833 | 6 | 14 |
| PRIME captures 25% | $1,561 | 4 | 12 |
| PRIME captures 100% | $3,746 | 0 | 6 |

Base case with a part-time maintainer: six hosted campaigns. Cardano has about ten DeFi protocols above $1M TVL (M6), so this is plausible only if several of them each run more than one campaign. We would say that on the call.

### Third line: claim submission (roadmap, small)

A permissionless submitter service that batches claims for sponsors who do not run a backend. A 0.3 ADA charge per claim is below what TosiDrop and DripDropz charge (C17, C18). At 10,000 claims a month that is 3,000 ADA, about $390. It helps, but it does not change break-even.

### When does it cover its costs

- Infrastructure: from the first sponsor at $146k a year of funded rewards, or the first hosted campaign.
- Part-time maintainer: base volume plus six hosted campaigns, or PRIME 25% plus four.
- Full-time maintainer: not in year one on Cardano volume we can see. It needs a second chain of sponsors or a larger Cardano incentive market than today's.

## Scale at 10,000 participants

Each shard is one UTxO, and every claim transaction spends it. Claims on one shard are therefore sequential. Different shards claim in parallel.

Variables: P participants, K shards, N claims per transaction (capped by the execution budget, measured on devnet [TBD]).

- Transactions in total: ceil(P / N).
- Sequential transactions per shard: ceil(P / (K × N)).
- Wall time, assuming one transaction per shard per block at about 20 seconds a block: per-shard transactions × 20 s. Chaining transactions in the mempool can beat this. We have not measured it.

| N | K | Transactions in total | Per shard | Wall time, one per block |
|---|---|---|---|---|
| 10 | 8 | 1,000 | 125 | about 42 minutes |
| 20 | 8 | 500 | 63 | about 21 minutes |

Transaction fees per claim: [TBD: measured on devnet].

Min-ADA: for token rewards each grant needs about 1.2 to 1.5 ADA min-UTxO, fronted by the submitter. At 10,000 participants and about 1.3 ADA that is about 13,000 ADA, about $1,680 at $0.1294 (M4). It is not a cost to participants. The ADA stays in each grant and goes to the participant with the reward. For ADA rewards the grant's own ADA counts toward the minimum, so allocations below about 1 ADA need a floor or a roll-over rule [TBD: rule].

Indexer requirements:

- Finality depth before publishing. The indexer waits a fixed number of blocks after the epoch ends before it computes allocations [TBD: depth]. Cardano's security parameter k = 2,160 blocks, about 12 hours, is the hard bound for rollback safety.
- Deterministic rounding. Integer pro-rata amounts rounded down, a fixed rule for the remainder, a fixed sort order and a fixed shard assignment by key. With those, anyone with the same chain data recomputes the same shard roots.

## Risks

- PRIME may choose a different rail, or pay LPs directly without vesting. We have not spoken to them.
- PRIME pays in ADA from the treasury. The Operating Group may object to 1% of treasury money going to a private fee address. A treasury rate set in Settings is the fallback.
- Reward token prices: fees arrive in MIN, LQ, INDY. Those prices fell this year.
- ContractsLibrary is a pre-release and not audited (T1). Our validators need an audit before mainnet.
- Merkl adding Cardano.
- The AlphaGrowth scores come from the organizer and secondary press. We could not read the report.

## Open questions for the founder

1. Do you have a contact at AlphaGrowth or on the PRIME Operating Group? Can you get the audit PDF to confirm 28.8?
2. What is your real monthly cost for yourself as maintainer, part time and full time?
3. Do you want to offer a lower rate for treasury-funded programs, or keep one rate?
4. Do you have any sponsor conversation, even informal, that we can cite? Without one, the deck says "no customers yet".
5. Which audit firm and budget do you plan for before mainnet?
6. Should the hosted line be priced monthly ($400) or as a percentage like Merkl's managed tier (+1%)?
