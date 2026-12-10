import { describe, expect, it } from "vitest"
import { formatBps, protocolFee } from "./fee"

describe("protocolFee", () => {
  it("takes fee_bps of the amount", () => {
    expect(protocolFee(1_000_000_000n, 100)).toBe(10_000_000n)
  })

  it("rounds up like the validator's ceil", () => {
    expect(protocolFee(1n, 100)).toBe(1n)
    expect(protocolFee(10_001n, 100)).toBe(101n)
  })

  it("is zero for no amount or no fee", () => {
    expect(protocolFee(0n, 100)).toBe(0n)
    expect(protocolFee(5_000n, 0)).toBe(0n)
  })

  it("formats basis points as a percentage", () => {
    expect(formatBps(100)).toBe("1%")
    expect(formatBps(25)).toBe("0.25%")
  })
})
