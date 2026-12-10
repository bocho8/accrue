/**
 * Protocol fee on an amount added to a reward pool. Rounds up, matching the
 * validator's `ceil(amount * fee_bps / 10000)`, so a quote is never below
 * what the chain demands.
 */
export function protocolFee(amount: bigint, feeBps: number): bigint {
  if (amount <= 0n || feeBps <= 0) return 0n
  const scaled = amount * BigInt(feeBps)
  return (scaled + 9_999n) / 10_000n
}

/** 100 becomes "1%", 25 becomes "0.25%". */
export function formatBps(feeBps: number): string {
  return `${(feeBps / 100).toLocaleString("en-US", { maximumFractionDigits: 2 })}%`
}
