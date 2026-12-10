import { describe, expect, it } from "vitest"
import { formatAmount, parseAmount } from "./amount"

describe("formatAmount", () => {
  it("places the decimal point by the token's decimals and groups thousands", () => {
    expect(formatAmount(1_234_567_890n, 6)).toBe("1,234.56789")
    expect(formatAmount(125_000_000_000n, 6)).toBe("125,000")
  })

  it("handles tokens without decimals", () => {
    expect(formatAmount(42_000n, 0)).toBe("42,000")
  })

  it("keeps small amounts below one whole token", () => {
    expect(formatAmount(5n, 6)).toBe("0.000005")
    expect(formatAmount(0n, 6)).toBe("0")
  })

  it("cuts extra fraction digits instead of rounding up", () => {
    expect(formatAmount(1_999_999n, 6, { maxFractionDigits: 2 })).toBe("1.99")
  })

  it("pads the fraction when asked, for aligned columns", () => {
    expect(formatAmount(1_500_000n, 6, { minFractionDigits: 2 })).toBe("1.50")
  })

  it("stays exact past the float limit", () => {
    expect(formatAmount(45_000_000_000_000_001n, 6)).toBe("45,000,000,000.000001")
  })
})

describe("parseAmount", () => {
  it("parses grouped decimal input into the smallest unit", () => {
    expect(parseAmount("1,250.5", 6)).toEqual({ ok: true, value: 1_250_500_000n })
    expect(parseAmount(".25", 2)).toEqual({ ok: true, value: 25n })
  })

  it("rejects more decimals than the token has", () => {
    expect(parseAmount("1.234", 2).ok).toBe(false)
    expect(parseAmount("1.5", 0).ok).toBe(false)
  })

  it("rejects empty, zero and non-numeric input", () => {
    expect(parseAmount("", 6).ok).toBe(false)
    expect(parseAmount("0", 6).ok).toBe(false)
    expect(parseAmount("-5", 6).ok).toBe(false)
    expect(parseAmount("1e6", 6).ok).toBe(false)
  })

  it("accepts commas only between groups of three digits", () => {
    expect(parseAmount("12,34", 6).ok).toBe(false)
    expect(parseAmount("1,2345", 6).ok).toBe(false)
    expect(parseAmount(",123", 6).ok).toBe(false)
    expect(parseAmount("1,000,", 6).ok).toBe(false)
    expect(parseAmount("1,234.5,6", 6).ok).toBe(false)
    expect(parseAmount("1,234,567", 0)).toEqual({ ok: true, value: 1_234_567n })
    expect(parseAmount("12345", 0)).toEqual({ ok: true, value: 12_345n })
  })

  it("explains a misplaced comma", () => {
    expect(parseAmount("12,34", 2)).toEqual({ ok: false, error: "Commas go between groups of three digits, as in 1,250.5." })
  })

  it("round-trips with formatAmount", () => {
    const parsed = parseAmount("98,765.4321", 6)
    expect(parsed.ok && formatAmount(parsed.value, 6)).toBe("98,765.4321")
  })
})
