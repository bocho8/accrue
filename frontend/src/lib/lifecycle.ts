import type { Epoch, EpochState } from "@/accrue/client"

/**
 * Splits a campaign's withdrawn and recovered totals over its published
 * epochs, in proportion to what each epoch has claimed into grants. Open and
 * unpublished epochs get no entry. After close, unclaimed allocations went
 * back to the sponsor with the pool, so they count as zero.
 */
export function lifecycleByEpoch(epochs: Epoch[], withdrawn: bigint, recovered: bigint, closed = false): EpochState[] {
  const published = epochs.filter((e) => e.status === "published")
  const claimed = published.map((e) => e.shards.reduce((s, x) => s + x.claimed, 0n))
  const totalClaimed = claimed.reduce((s, x) => s + x, 0n)
  const split = (amount: bigint) => {
    if (totalClaimed === 0n) return claimed.map(() => 0n)
    let left = amount
    let lastWithClaims = -1
    claimed.forEach((c, i) => c > 0n && (lastWithClaims = i))
    return claimed.map((c, i) => {
      const part = i === lastWithClaims ? left : (amount * c) / totalClaimed
      left -= part
      return part
    })
  }
  const w = split(withdrawn)
  const r = split(recovered)
  return published.map((e, i) => {
    const v = claimed[i] - w[i] - r[i]
    return {
      epoch: e.epoch,
      unclaimed: closed ? 0n : e.allocated - claimed[i],
      vesting: v > 0n ? v : 0n,
      withdrawn: w[i],
      recovered: r[i],
    }
  })
}
