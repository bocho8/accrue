import { describe, expect, it } from "vitest"
import { canWithdraw, vestedAmount, vestingAt, type VestingSchedule } from "./vesting"

const DAY = 86_400_000
const grant: VestingSchedule = {
  total: 1_000_000_000n,
  withdrawn: 0n,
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
  it("subtracts what was already withdrawn from what is available", () => {
    const s = vestingAt({ ...grant, withdrawn: 200_000_000n }, 60 * DAY)
    expect(s.vested).toBe(500_000_000n)
    expect(s.withdrawable).toBe(300_000_000n)
    expect(s.locked).toBe(500_000_000n)
    expect(s.fraction).toBe(0.5)
    expect(s.phase).toBe("vesting")
  })

  it("never reports a negative available amount", () => {
    expect(vestingAt({ ...grant, withdrawn: 600_000_000n }, 60 * DAY).withdrawable).toBe(0n)
  })

  it("moves through each phase", () => {
    expect(vestingAt(grant, 5 * DAY).phase).toBe("before-start")
    expect(vestingAt(grant, 50 * DAY).phase).toBe("vesting")
    expect(vestingAt(grant, 120 * DAY).phase).toBe("fully-vested")
    expect(vestingAt(grant, 140 * DAY).phase).toBe("recoverable")
  })
})

describe("canWithdraw", () => {
  it("needs at least one shown unit, so the button never reads <0.01", () => {
    expect(canWithdraw(9_999n, 6)).toBe(false)
    expect(canWithdraw(10_000n, 6)).toBe(true)
    expect(canWithdraw(0n, 6)).toBe(false)
  })

  it("uses the smallest unit when the asset has two decimals or fewer", () => {
    expect(canWithdraw(1n, 2)).toBe(true)
    expect(canWithdraw(1n, 0)).toBe(true)
  })
})
