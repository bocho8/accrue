# Accrue

Vested reward campaigns on Cardano. A project funds a reward pool, people earn allocations by using the project, and every reward pays out through a ContractsLibrary vesting contract, a little every day.

Built for the Cardano DevX Hackathon 2026, challenge 1, "Vested reward campaigns".

## Team

Team Accrue.

| Member | GitHub |
|---|---|
| Agustin Roizen | [bocho8](https://github.com/bocho8) |

## How it works

1. A sponsor creates a campaign: a reward token (or ada), a pool, a vesting schedule, a claim deadline and a number of shards per epoch. A 1% protocol fee goes on top of the pool, set by a ContractsLibrary Settings UTxO read as a reference input.
2. Each epoch the sponsor publishes one Merkle Patricia Forestry root per shard. Each shard is its own UTxO, so claims in different shards never contend. The root commits to every participant's allocation, and `allocations_hash` pins the allocation file anyone can download and check.
3. Anyone can submit a claim batch for any participant. A claim proves the allocation against the shard root, deletes it from the trie and locks the amount in a ContractsLibrary linear vesting UTxO owned by the participant. Up to 25 claims fit in one transaction; the default batch is 20.
4. The participant withdraws the vested amount over time. After `recovery_after` the sponsor can recover grants nobody withdrew. The campaign closes only after `min_claim_window` has passed, so participants always get a claim period.

The public report at `#/c/<campaign id>` shows the pool, every epoch's claimed and unclaimed amounts, and lets anyone recompute the roots in the browser.

Design and threat model: [SPEC.md](SPEC.md). Validator spec: [spec/campaign.md](spec/campaign.md). Terms: [GLOSSARY.md](GLOSSARY.md).

## ContractsLibrary building blocks

| Block | Use |
|---|---|
| Vesting (linear) | Every claim pays into a vesting UTxO for the participant. The campaign script checks the vesting datum and value. |
| Settings | Protocol fee basis points and fee address, read as a reference input. |
| Event-triggered assets | Evaluated, not used. It is a time-based bond that holds ada only and needs our own CIP-113 deployment. Coupon payouts that could flow into vesting are the subject of an upstream issue. |

## Preprod deployment

All values come from [off-chain/deployments/preprod.json](off-chain/deployments/preprod.json).

| Item | Value |
|---|---|
| Campaign script hash (minting policy and spend) | `bcc9f2bf1528d59b89faaa5a0c0ea94c85c23e83187cdaad8a294762` |
| Campaign address | `addr_test1wz7vnu4lz55dtxufl2495rqw49xgts37svv8ek4d3g55wcs5mpva7` |
| Campaign reference script | `36511bd26ca44cd2ca2a0da5ff290d5ae580eb4512ada72924f1e845095a171a#0` |
| Vesting script hash | `22de5b9b3db7c2e9f7cef943d5c8a6e667193114328c9676276a8bb1` |
| Vesting address | `addr_test1wq3dukum8kmu960hemu584wg5mnxwxf3zsege9nkya4ghvg0mmkaq` |
| Settings NFT policy | `c67c6b772da041bbd112f8a2cf62bc878f29e4ef50e28a5893e34987` (token `settings`) |
| Settings address | `addr_test1wrr8c6mh9ksyrw73ztu29nmzhjrc720yaagw9zjcj035npc5nqef2` |
| Demo reward token | `7397b80b23f2913ae4b3d44846896b23c47ce7735202259cf7904067` . `ACCRUE` |
| Demo campaign id | `9a0bdc8b773a575d8c6dfd6d1c75b7606428506b4c54d70d852ee584` |

The demo campaign ran the full lifecycle on preprod:

| Step | Transaction |
|---|---|
| Create campaign | [237b46b8…](https://preprod.cardanoscan.io/transaction/237b46b8ce03cb35ef413af6d688029f3a0b8db7419508a13451afc0855ef5ce) |
| Qualifying deposits, 4 wallets | [c1206173…](https://preprod.cardanoscan.io/transaction/c120617317d338bee6f0f9511a24045a099e4589c10b41b0953f7a377f2e0047), [d2abfd36…](https://preprod.cardanoscan.io/transaction/d2abfd365fb90b8a7ae31e438742ea050bda2e686c93430fb8fa0d6494be3e95), [c40f5b64…](https://preprod.cardanoscan.io/transaction/c40f5b64c901d47d137fe1cf933721232b9f488df7541c36774183feda9003e0), [a91b02dc…](https://preprod.cardanoscan.io/transaction/a91b02dc1bff175c1d9128138315781740caa4e3b8c804bf80bfd9e1ac60e67d) |
| Publish epoch 1, 2 shards | [cf8ec993…](https://preprod.cardanoscan.io/transaction/cf8ec9935e0bd36d3edf1314a3d89c7266f70df1c1b562ce754a408a1878be6a) |
| Claim shard 0 | [34f7404c…](https://preprod.cardanoscan.io/transaction/34f7404ced0b095534494219fa9697346f2f902550be5fd646a9e6d106e41fb0) |
| Claim shard 1 | [5eb51b91…](https://preprod.cardanoscan.io/transaction/5eb51b913507b4306fd208097c2f682f76947e13656e39601d98b0f9a7805153) |
| Grant withdrawal | [ce7ae772…](https://preprod.cardanoscan.io/transaction/ce7ae77288c3d22c0224e702f9cde193c584e5b334489e5d462c7b0a6c2ccfbc) |

## Run it

Requirements: [just](https://github.com/casey/just), [Aiken](https://aiken-lang.org) v1.1.24, Node.js 22 or later, and [Yaci DevKit](https://devkit.yaci.xyz) for the devnet test.

```bash
just build        # Aiken blueprint, then the off-chain library
just test         # validator tests, off-chain unit tests, devnet lifecycle e2e
just frontend     # the web app on preprod at http://localhost:5173
```

The frontend reads `frontend/.env`. Copy `frontend/.env.example` to start. It uses Koios by default, which needs no key. To use your own provider key, set `VITE_PROVIDER` to `koios`, `blockfrost` or `demeter` and put the key in `VITE_PROVIDER_KEY`. `VITE_ACCRUE_CLIENT=mock` runs the app on demo data with no chain access.

The public Koios host does not send CORS headers to other origins, so the dev server proxies `/koios/preprod` to it. A hosted build needs its own proxy, set in `VITE_KOIOS_URL`.

### Operate a campaign from the command line

The off-chain component reads `off-chain/.env.local` (see `off-chain/.env.example`): a `MNEMONIC` for the sponsor wallet and an optional provider key.

```bash
just -f off-chain/Justfile deploy-preprod          # Settings, reference script, demo token, demo campaign
just -f off-chain/Justfile demo-preprod            # deposits, publish epoch 1, claim-all, one withdrawal
just publish-epoch <campaign id> <epoch>           # build the trie, write the allocation file, publish the roots
just claim-all <campaign id>                       # batch every open claim, 20 per transaction
just -f off-chain/Justfile show                    # print the deployment table
```

## Layout

```
accrue/
├── on-chain/     Aiken validator: one campaign script with mint and spend handlers
├── off-chain/    MeshJS transaction builders, allocation tries, Koios and Yaci indexers, CLI
├── devnet/       Yaci DevKit lifecycle e2e and claim-batch measurements
├── frontend/     Vite, React, shadcn/ui and ui-sdk: sponsor, participant and public report screens
├── blueprint/    CIP-57 blueprint written by the on-chain build
├── spec/         Validator specification
└── pitch/        Pitch deck and sources
```

## Built here and reused

Everything was written during the hackathon, starting 10 Dec 2026, except the items in the reused list.

Built during the hackathon:
- The campaign validator in `on-chain/` and its tests: mint and spend handlers, shards, claim checks, fee, close and recovery rules.
- The off-chain library and CLI in `off-chain/`: transaction builders, allocation tries and files, Koios and Yaci indexers, the preprod deployment and demo.
- The devnet lifecycle test and claim-batch measurements in `devnet/`.
- The frontend in `frontend/`.
- SPEC.md, GLOSSARY.md, spec/campaign.md and the pitch.

Reused, unchanged:
- The project scaffold from `cardano-init --contracts-library --devnet yaci` (the first commit), including the devnet scripts.
- ContractsLibrary linear vesting and Settings: `input-output-hk/contracts-library-aiken` on-chain and `@contracts-library/meshjs` off-chain. Pre-release and not audited.
- `aiken-lang/merkle-patricia-forestry`, on-chain and its JavaScript package off-chain.
- `aiken-lang/stdlib`, `aiken-lang/fuzz`, MeshJS, shadcn/ui and ui-sdk.

## License

Apache-2.0. See [LICENSE](LICENSE).
