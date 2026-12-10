import { describe, expect, it } from "vitest"
import { vestedAmount, vestingAt, type VestingSchedule } from "./vesting"

const DAY = 86_400_000
const grant: VestingSchedule = {
  total: 1_000_000_000n,
  claimed: 0n,
  start: 10 * DAY,
  end: 110 * DAY,
  recoveryTime: 140 * DAY,
}

describe("vestedAmount", () => {
  it("is zero up to the start", () => {
    expect(vestedAmount(grant, 0)).toBe(0n)
    expect(vestedAmount(grant, grant.start)).toBe(0n)
  })

  it("grows linearly between start and end", () => {
    expect(vestedAmount(grant, 35 * DAY)).toBe(250_000_000n)
    expect(vestedAmount(grant, 60 * DAY)).toBe(500_000_000n)
  })

  it("rounds down, never overstating what can be taken", () => {
    const odd = { ...grant, total: 10n, start: 0, end: 3 }
    expect(vestedAmount(odd, 1)).toBe(3n)
    expect(vestedAmount(odd, 2)).toBe(6n)
  })

  it("is the full total from the end on", () => {
    expect(vestedAmount(grant, grant.end)).toBe(grant.total)
    expect(vestedAmount(grant, 500 * DAY)).toBe(grant.total)
  })
})

describe("vestingAt", () => {
  it("subtracts what was already claimed from what is available", () => {
    const s = vestingAt({ ...grant, claimed: 200_000_000n }, 60 * DAY)
    expect(s.vested).toBe(500_000_000n)
    expect(s.claimable).toBe(300_000_000n)
    expect(s.locked).toBe(500_000_000n)
    expect(s.fraction).toBe(0.5)
    expect(s.phase).toBe("vesting")
  })

  it("never reports a negative available amount", () => {
    expect(vestingAt({ ...grant, claimed: 600_000_000n }, 60 * DAY).claimable).toBe(0n)
  })

  it("moves through each phase", () => {
    expect(vestingAt(grant, 5 * DAY).phase).toBe("before-start")
    expect(vestingAt(grant, 50 * DAY).phase).toBe("vesting")
    expect(vestingAt(grant, 120 * DAY).phase).toBe("fully-vested")
    expect(vestingAt(grant, 140 * DAY).phase).toBe("recoverable")
  })
})
