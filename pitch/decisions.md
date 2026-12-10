# Pitch decisions

Settled 10 Dec 2026. Apply these at the final deck render.

1. **28.8 incentives score.** Now verified against the primary report, which the organizers shared on Discord: https://gateway.pinata.cloud/ipfs/bafybeibw2hkvqy7bjb3j2rvirhexgf42prquwm4ci4qpcjk2zox7n3axpa (ipfs.io blocks automated fetches). What the report says:
   - Category E1, incentive and points infrastructure, scores 28.8, against 90 for Ethereum and 37.5 for Sui. The report says it "Directly gates PRIME".
   - Gap 2.3 is "Advanced incentive campaign engine". Cardano has "zero of four" capabilities: programmatic campaign configuration, on-chain attribution of rewards to a campaign, verifiable reward accounting, and public campaign reporting. The tools that exist "dispense tokens (airdrops, claims, in-person QR campaigns)".
   - The report's reference implementations are Merkl, Turtle, Royco and Galxe.
   - Overall Cardano scores 51.3, tier-weighted.

   How to pitch it: Accrue is the incentive campaign engine the report says is missing. It covers all four capabilities. The report lists distribution partnerships as a separate absence; those are roadmap.
   - Programmatic configuration is the campaign datum.
   - Attribution: every grant comes from a transaction that spends the campaign's shard token.
   - Verifiable accounting: `allocations_hash` and the roots anchor public allocation files.
   - Public reporting is the `/c/:id` report page.

   The fourth, distribution partnerships, is roadmap. Cite the report directly, not the hackathon brief.
2. **Maintainer cost.** Keep $3,000 a month part time and $6,000 full time.
3. **Treasury-funded programs.** Standard rate stays 1%, paid on top of the reward pool. Treasury programs such as PRIME get these terms, labelled roadmap on the slide: a separate Settings deployment with a published fee policy, 0.5% capped at documented cost recovery, the Settings admin and fee address held by a public multisig, an annual public fee report, and Apache-2.0 code PRIME can fork.
4. **Sponsors.** Say plainly that no sponsor has signed. The ask slide lists PRIME's operating group as the first conversation.
5. **Audit.** The ask slide puts the $5,000 ship award toward an external audit before mainnet, firm not named. No judge's firm gets named as a vendor, to avoid a conflict of interest.
6. **Hosted campaigns.** $400 a month flat, labelled roadmap. A flat price is easier to explain than a second percentage.
