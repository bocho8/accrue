# Upstream issue draft: contracts-library

File at https://github.com/input-output-hk/contracts-library/issues/new

## Title

Event-triggered assets: let coupon and principal payouts go to a script payee with a datum

## Body

We built Accrue, a vested reward campaign protocol, for the Cardano DevX Hackathon 2026, challenge 1. Every reward pays out through the ContractsLibrary linear vesting validator. We also looked at Event-triggered assets for bond-backed reward streams, and we did not use it, for two reasons.

1. `Redeem` pays a list of `Payout { address, amount }` and checks no datum, and the issuer trigger commits only a payment credential. A coupon cannot land in a vesting UTxO, because the vesting validator needs a datum that names the beneficiary and the schedule. Paying the coupon to the holder and asking them to lock it again breaks the guarantee that rewards vest.
2. It holds ada only, and using it on preprod means deploying our own CIP-113 core. Solo, inside a hackathon, that cost more than the feature was worth.

Request: let the issuer set a payee as a script address plus an inline datum template, or a datum the validator reads from the bond's own datum. Then a coupon can pay straight into a vesting UTxO, and protocols like ours can compose the two building blocks without a wrapper script.

A smaller first step that would help: a published preprod deployment of the CIP-113 core and the Event-triggered assets scripts, with their hashes in the README, the way Settings ships precompiled in `@contracts-library/meshjs`.

Our use of Vesting and Settings is in https://github.com/bocho8/accrue (see `on-chain/lib/accrue/grant.ak` and `on-chain/lib/accrue/fee.ak`).
