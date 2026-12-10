// Linear vesting as ContractsLibrary computes it: nothing before `start`,
// everything at `end`, a straight line in between, rounded down. The UI
// recomputes this every second so the vested amount moves without a reload.

export interface VestingSchedule {
  total: bigint
  claimed: bigint
  start: number
  end: number
  recoveryTime: number
}

export type VestingPhase = "before-start" | "vesting" | "fully-vested" | "recoverable"

export interface VestingState {
  vested: bigint
  /** Vested and not yet taken. */
  claimable: bigint
  /** Still locked by the schedule. */
  locked: bigint
  /** 0 to 1, for the progress bar. */
  fraction: number
  phase: VestingPhase
}

export function vestedAmount(s: VestingSchedule, now: number): bigint {
  if (now <= s.start) return 0n
  if (now >= s.end || s.end <= s.start) return s.total
  return (s.total * BigInt(Math.floor(now - s.start))) / BigInt(s.end - s.start)
}

export function vestingAt(s: VestingSchedule, now: number): VestingState {
  const vested = vestedAmount(s, now)
  const claimable = vested > s.claimed ? vested - s.claimed : 0n
  const phase: VestingPhase =
    now >= s.recoveryTime
      ? "recoverable"
      : now >= s.end
        ? "fully-vested"
        : now > s.start
          ? "vesting"
          : "before-start"
  // Ten thousandths keep the bar smooth without converting a huge bigint to a float.
  const fraction = s.total === 0n ? 0 : Number((vested * 10_000n) / s.total) / 10_000
  return { vested, claimable, locked: s.total - vested, fraction, phase }
}
