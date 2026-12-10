# Sources

Every number in `research.md` and `deck.md` traces to a row here. All URLs were accessed on 2026-12-10.

Primary means the party that owns the fact published it: the protocol's own docs, the governance action, the chain data API, or the hackathon organizer. Secondary means a news site, aggregator, social post or search summary repeating it. Rows marked unverified are numbers we could not trace to a primary source. Do not put those on a slide without the flag.

## Cardano DeFi gap (AlphaGrowth audit)

| # | Claim | Value | Source | Type |
|---|---|---|---|---|
| A1 | Incentives & points category (E1) score 28.8, against Ethereum 90 and Sui 37.5; the report says it "Directly gates PRIME". Gap 2.3 "Advanced incentive campaign engine": zero of four capabilities | 28.8, 90, 37.5 | https://gateway.pinata.cloud/ipfs/bafybeibw2hkvqy7bjb3j2rvirhexgf42prquwm4ci4qpcjk2zox7n3axpa | Primary (the report, shared by the organizers). Replaces the earlier brief-only citation. |
| A2 | Cardano overall tier-weighted score, 25 categories | 51.3/100 | https://x.com/Cardanians_io/status/2102014665614049555 ; https://www.tronweekly.com/cardano-price-prime-audit-defi-gaps/ (21 Sep 2026) ; https://en.coin-turk.com/cardano-gains-7-5yuzde-audit-reveals-defi-weaknesses-as-ada-nears-0-25/ | Secondary |
| A3 | Same framework scores Ethereum 96.3 and Sui 72.3 | 96.3, 72.3 | same as A2 | Secondary |
| A4 | Audit names incentives among Cardano's largest capability gaps; builder platform group strongest at 69.1; smart-contract languages/SDKs 81.3 | qualitative, 69.1, 81.3 | https://songmarketcap.com/cardanonews/alphagrowth-audit-maps-cardano-defi-strengths-and-infrastructure-gaps (page body did not load for us; figures came from a search-engine summary of it) | Secondary, weak |
| A5 | Audit is "a strategic assessment, not a financial or security audit" | quote | same as A4 | Secondary, weak |
| A6 | AlphaGrowth's PRIME page lists no audit scores and links no report | absence | https://alphagrowth.io/cardano-prime | Primary |

## PRIME program

| # | Claim | Value | Source | Type |
|---|---|---|---|---|
| P1 | Total request | ₳120,000,000 ($19.2M at a $0.16/ADA planning rate) | https://gateway.pinata.cloud/ipfs/bafkreia7aqyzjyydj6a6qtpopasbj5z46rlghvjpwlxblspapjtxj6ykge (governance action document, June 2026) ; https://alphagrowth.io/cardano-prime | Primary |
| P2 | Duration | 12 months | same as P1 | Primary |
| P3 | Target | net qualifying TVL growth of $200M+ (about $90M to about $290M) | same as P1 | Primary |
| P4 | LP incentives budget line | $4.32M / ₳27.0M, all Phase 3, gated by the Phase 3 release vote | same as P1 | Primary |
| P5 | Other lines | Ecosystem grants $5.6M / ₳35.0M; marketing $2.4M / ₳15.0M; AlphaGrowth fixed fee $1.76M / ₳11.0M; performance fee reserve up to $4.64M / ₳29.0M; legal $0.16M; independent audit $0.32M | same as P1 | Primary |
| P6 | Phases | Phase 1 audit months 1 to 2; Phase 2 gap analysis months 2 to 4; Phase 3 incentive and capital deployment months 5 to 12; release vote at end of month 4 | same as P1 | Primary |
| P7 | Stated goal is TVL "that persists after incentives taper, not liquidity that leaves when subsidies end" | quote | same as P1 | Primary |
| P8 | Incentive campaigns use "objective, published eligibility criteria"; any qualifying protocol can participate | quote | same as P1 | Primary |
| P9 | Falsification trigger: month-6 qualifying TVL growth below $80M | $80M | same as P1 | Primary |
| P10 | The proposal text does not name a tool or contract for distributing LP incentives or vesting them | absence (we searched the extracted text for "vest", "distribut", "incentiv") | same as P1 | Primary, our reading |
| P11 | Governance action "Withdraw 120,000,000 ada for AlphaGrowth's Cardano PRIME" submitted 9 Jul 2026, enacted 17 Aug 2026 | dates | https://www.cardanocube.com/governance/gov_actions/gov_action122wue2k65qq8gmpz795z2axt8apka6ay6xt3pwg8jxj5yfkujmtsqvlfpu7 | Secondary (explorer of on-chain data) |
| P12 | Vote passed with 73.04% of voting stake in favour | 73.04% | https://cardanoscope.com/reports/2026-08-12-shelley-ecosystem-digest ; https://cryptonews.net/news/defi/33715084/ | Secondary |
| P13 | Phase 3 window in calendar time | about mid-January to mid-August 2027 | Derived by us from P6 and P11. Assumes month 1 starts at enactment. | Derived |
| P14 | "$4.3M for LP incentives" | $4.3M | https://dailycoin.com/cardanos-19m-defi-plan-faces-a-hard-reality-check/ | Secondary, matches P4 |

## Market data

| # | Claim | Value | Source | Type |
|---|---|---|---|---|
| M1 | Cardano DeFi TVL today | $38.9M | https://api.llama.fi/v2/chains (DefiLlama API) | Primary (data provider) |
| M2 | Cardano DeFi TVL on 5 Nov 2025 | $248.9M | https://api.llama.fi/v2/historicalChainTvl/Cardano | Primary (data provider) |
| M3 | Ethereum TVL today; Sui TVL today | $32.46B; $328M | https://api.llama.fi/v2/chains | Primary (data provider) |
| M4 | ADA price | $0.1294 | https://api.coingecko.com/api/v3/simple/price?ids=cardano&vs_currencies=usd | Primary (data provider) |
| M5 | MIN price; LQ price | $0.00242; $0.0504 | https://api.coingecko.com/api/v3/simple/price?ids=minswap,liqwid-finance&vs_currencies=usd | Primary (data provider) |
| M6 | Top Cardano DeFi protocols by TVL (Minswap $10.4M, Dano Finance $4.3M, Liqwid $3.2M, SundaeSwap V4 $3.1M, Indigo $2.5M, Surf Lending $2.5M, FluidTokens $2.3M, Strike $1.4M, Splash $1.2M, WingRiders $0.6M) | values | https://api.llama.fi/protocols | Primary (data provider) |

## Competitors and fee levels

| # | Claim | Value | Source | Type |
|---|---|---|---|---|
| C1 | Merkl standard campaign fee, degressive | 3% first $1M; 2.25% $1M to $2.5M; 1.75% $2.5M to $5M; 1.5% above $5M | https://docs.merkl.xyz/distribute-with-merkl/fee-model | Primary |
| C2 | Merkl airdrop fee; encompassing campaign fee | 0.5%; 1.5% | same as C1 | Primary |
| C3 | Merkl managed campaigns add 1% on top of the standard fee | 1% | https://studio.merkl.xyz/services/managed-campaigns | Primary (seen through a search summary; page not fetched) |
| C4 | Merkl fees earned, last 12 months | $1.84M | https://api.llama.fi/summary/fees/merkl?dataType=dailyFees | Primary (data provider). DefiLlama's all-time total is only $1.94M, so its tracking likely started recently. |
| C5 | Merkl rewards distributed in June 2026; campaigns launched | $14.8M; 1,574 | https://merkl.xyz/blog/monthly-recap-june-2026-coinbase-usdc-lending-deel-stablecoin-wallet-and-more | Primary |
| C6 | Merkl added its first non-EVM chain (Stellar) in May 2026. Cardano not mentioned | fact | https://merkl.xyz/blog/monthly-recap-may-2026-non-evm-chains-trezor-vaults-and-more | Primary |
| C7 | Sablier withdraw fee; airdrop claim fee | $0.99 flat; up to $1.99 | https://docs.sablier.com/concepts/fees | Primary |
| C8 | Sablier Labs entered maintenance mode on 13 Jul 2026, no new chains or products | fact | https://blog.sablier.com/sablier-labs-is-entering-maintenance-mode | Primary |
| C9 | Sablier fees, last 12 months | $45.3k | https://api.llama.fi/summary/fees/sablier?dataType=dailyFees | Primary (data provider) |
| C10 | Streamflow vesting contract fee; token lock fee | 0.21 SOL + 0.19%; 0.21 SOL + 0.5% | https://docs.streamflow.finance/en/articles/9675153-costs-of-using-streamflow | Primary |
| C11 | Streamflow fees, last 12 months (Solana only) | $1.62M | https://api.llama.fi/summary/fees/streamflow?dataType=dailyFees | Primary (data provider) |
| C12 | Hedgey vesting plans free to create and manage; docs label it legacy | free | https://hedgey.gitbook.io/hedgey-community-docs/hedgey/vesting-plans ; https://www.alchemy.com/dapps/hedgey | Secondary (gitbook redirected; seen through search summary) |
| C13 | Hedgey fees, last 12 months | $85 | https://api.llama.fi/summary/fees/hedgey?dataType=dailyFees | Primary (data provider) |
| C14 | Galxe ends Quest, ID and Passport; last campaign day 5 Dec 2026; claims close 15 Dec 2026 | dates | https://crypto.news/galxe-shuts-down-quest-id-passport-gravity/ | Secondary |
| C15 | Layer3 charges protocols service fees for platform access, campaign management, analytics and fraud detection. No public rate card found | qualitative | https://www.prestolabs.io/research/everyones-chasing-airdrops-layer3-is-selling-the-tools (Oct 2025) | Secondary |
| C16 | Sundae Rewards: token distribution service for Cardano projects, per-claim fees "less than 1 ADA", says Indigo and Liqwid trust its security | quote | https://sundae.fi/assets/pdf/Sundae_Rewards_-_v1.0.pdf | Primary (undated brochure) |
| C17 | TosiDrop charged a 1.14 ADA service fee per claim for Orcfax ISPO rewards, which vested over 6 months with monthly claims | 1.14 ADA | https://medium.com/@orcfax/tosidrop-claim-instructions-orcfax-ispo-rewards-106dda599a6c | Secondary (page returned 403; seen through search summary) |
| C18 | DripDropz: token delivery platform for Cardano; one 2022 SUNDAE claim cost about 1.7 ADA including fees | 1.7 ADA | https://sundae.fi/blog/iso-rewards-claiming-date-information-via-dripdropz/ | Secondary (seen through search summary) |
| C19 | Open-source Cardano vesting dApps exist (ADAO, jpg.store vesting contract) | fact | https://github.com/ADAOcommunity/cardano-vesting-dApp ; https://github.com/jpg-store/vesting-contract | Primary |

## Cardano protocols that run or ran incentive programs

| # | Claim | Value | Source | Type |
|---|---|---|---|---|
| K1 | Minswap pays MIN to LP-token stakers; daily emissions between 333,333 and 1,000,000 MIN; working group adjusts every two weeks; docs mention no vesting on farmed rewards | values | https://docs.minswap.org/min-token/yield-farming | Primary |
| K2 | Minswap allocates MIN to farms with a point system weighting 30-day volume 9x over TVL; Kitty Farmer Committee sets parameters | 9x | https://docs.minswap.org/min-token/yield-farming/usdmin-point-system | Primary |
| K3 | Liqwid LQ market rewards capped at 120k LQ per month (100k lenders, 20k borrowers), Feb 2024; a later proposal suggested setting incentives to zero, outcome not confirmed | 120k LQ | https://gov.liqwid.finance/t/proposal-to-improve-liqwid-protocol-lq-rewards-parameters/1490 | Primary (governance forum) |
| K4 | Indigo allocates 54.13% of INDY to DAO rewards, distributed over 5 years | 54.13% | https://docs.indigoprotocol.io/readme/tokenomics | Primary |
| K5 | Indigo pays INDY to stability pool depositors, INDY stakers and LPs | qualitative | https://iq.wiki/wiki/indigo-protocol.md | Secondary |
| K6 | WingRiders LPs earn farm rewards, boosting vault and First Riders tokens | qualitative | https://www.wingriders.com/ | Primary (seen through search summary; page body did not load) |
| K7 | SundaeSwap distributed ISO rewards, first through DripDropz, later via Sundae Rewards | qualitative | https://sundae.fi/blog/iso-rewards-claiming-date-information-via-dripdropz/ ; C16 | Primary / secondary |
| K8 | Orcfax ISPO rewards vested over 6 months with monthly claims through TosiDrop | 6 months | C17 | Secondary |
| K9 | Forum proposal (11 Jul 2026) for 9,125,000 ADA of treasury-funded stablecoin/ADA LP rewards over six months across Minswap, SundaeSwap, WingRiders, VyFi and CSwap; argues token-based incentives "can also create short-term participation where liquidity leaves once rewards decrease" | 9.125M ADA | https://forum.cardano.org/t/proposal-incentivizing-stablecoin-ada-liquidity-growth-through-ada-rewards/155633 | Primary (proposal, not adopted as far as we know) |

## Build tools

| # | Claim | Source | Type |
|---|---|---|---|
| T1 | ContractsLibrary ships on-chain and off-chain pairs, a spec, and Lean 4 proofs; releases are previews until audited | https://github.com/input-output-hk/contracts-library | Primary |
| T2 | Linear vesting proofs run against the compiled validator: completeness, soundness and robustness theorems, including over-release, datum tampering and double satisfaction, on a fixed standard instance | https://github.com/input-output-hk/contracts-library/blob/main/formal/Formal/Vesting/Linear/README.md | Primary |
| T3 | Linear vesting has no cliff; locker recovers only after `recovery_time`, which must be after `end_time` | https://github.com/input-output-hk/contracts-library/blob/main/docs/vesting/spec.md | Primary |
| T4 | Event-triggered assets is a CIP-113 tokenized bond backed by ADA vaults, coupons on a time schedule | https://github.com/input-output-hk/contracts-library/blob/main/docs/event-triggered-assets/spec.md | Primary |
| T5 | Demeter pricing: Flexible $0 minimum, Pro I $50/month per port, Pro II $150/month per port; Blockfrost-compatible API $0.30 / $0.26 / $0.23 per 100k requests | https://demeter.run/pricing | Primary |
| T6 | Hetzner shared cloud servers from €5.49/month excl. VAT | https://www.hetzner.com/cloud/ | Primary |
| T7 | cardano-init, Oura, Dolos, Tx3, Merkle Patricia Forestry repositories | https://github.com/input-output-hk/cardano-init ; https://github.com/txpipe/oura ; https://github.com/txpipe/dolos ; https://github.com/tx3-lang/tx3 ; https://github.com/aiken-lang/merkle-patricia-forestry | Primary |

## Hackathon

| # | Claim | Source | Type |
|---|---|---|---|
| H1 | Challenge 1 is vested reward campaigns, built from ContractsLibrary Vesting and Event-triggered assets; pitch must show who pays, how it earns, a measured gap | https://alwaystrue.io/hackathon/kickoff | Primary |
| H2 | Judging criteria: technical execution, innovation, completion, security, tools; only new functionality is judged | https://alwaystrue.io/terms-hackathon | Primary |
| H3 | Prizes include $5,000 to ship one team's product on mainnet and Demeter plans | https://alwaystrue.io/hackathon/kickoff | Primary |
| H4 | Instructions aimed at automated reviewers lead to disqualification | https://alwaystrue.io/terms-hackathon | Primary |

## Not found

- The AlphaGrowth audit report itself. Ask AlphaGrowth or the organizer for the PDF before the pitch, and confirm 28.8 and the category name.
- Layer3 and Galxe rate cards.
- Current status of Liqwid LQ rewards in 2026.
- Any public fee schedule for TosiDrop or DripDropz from the operators themselves.
