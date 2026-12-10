# Accrue

Vested reward campaigns on Cardano: protocols fund reward pools, participants earn allocations, and every allocation pays out under a vesting schedule.

## Language

### Campaigns

**Campaign**:
A funded reward pool with a vesting schedule, a claim deadline and a set of allocations.
_Avoid_: Program, airdrop, distribution

**Sponsor**:
The party that creates and funds a campaign and publishes its allocations.
_Avoid_: Owner, issuer, creator, admin

**Reward pool**:
The reward asset a campaign holds and hasn't paid out yet.
_Avoid_: Treasury, budget, vault

**Protocol fee**:
The share of every amount added to a reward pool that goes to the protocol.
_Avoid_: Commission, tax, cut

**Claim deadline**:
The time after which no more allocations can be claimed and the sponsor may close the campaign.
_Avoid_: Expiry, end date

### Earning

**Participant**:
A wallet credential that can earn allocations in a campaign.
_Avoid_: User, recipient, farmer, holder

**Qualifying action**:
An on-chain action that earns a participant a share of an epoch's rewards.
_Avoid_: Event, trigger, task

**Epoch**:
A campaign's accounting window. Allocations are computed and published once per epoch.
_Avoid_: Round, period, season. Not the same as a Cardano epoch.

**Allocation**:
The amount one participant earned in one epoch, published but not yet claimed.
_Avoid_: Reward, points, entitlement

**Allocation root**:
The on-chain commitment to every unclaimed allocation in a shard.
_Avoid_: Merkle root, snapshot

**Shard**:
A slice of one epoch's allocations, held in its own UTxO so claims can run in parallel.
_Avoid_: Bucket, partition, chunk

### Paying out

**Claim**:
Turning one or more allocations into grants.
_Avoid_: Redeem, harvest. Not the same as a withdrawal.

**Submitter**:
Whoever sends a claim transaction. It can be anyone, because grants always go to the participant.
_Avoid_: Cranker, relayer, keeper, batcher

**Grant**:
An allocation locked under a vesting schedule for one participant.
_Avoid_: Vesting position, lock, stream

**Vested amount**:
The part of a grant the participant may take now.
_Avoid_: Unlocked, released, available

**Withdrawal**:
A participant taking vested amount out of their grant.
_Avoid_: Claim, payout, paid out, take

**Recovery**:
The sponsor taking back what a grant still holds after its recovery time.
_Avoid_: Clawback, cancel, refund
