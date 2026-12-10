// Token amounts live on chain as integers in the smallest unit. Floats lose
// precision past 2^53, which a 45 billion ADA supply in lovelace already
// exceeds, so everything here stays in bigint.

const grouping = new Intl.NumberFormat("en-US", { useGrouping: true })

export interface FormatOptions {
  /** Cap on fraction digits. Extra digits are cut, never rounded up. */
  maxFractionDigits?: number
  /** Pad the fraction to this many digits, for columns that should line up. */
  minFractionDigits?: number
}

export function formatAmount(
  quantity: bigint,
  decimals: number,
  options: FormatOptions = {}
): string {
  const negative = quantity < 0n
  const abs = negative ? -quantity : quantity
  const base = 10n ** BigInt(decimals)
  const whole = abs / base
  let fraction = decimals > 0 ? (abs % base).toString().padStart(decimals, "0") : ""

  const max = Math.min(options.maxFractionDigits ?? decimals, decimals)
  const min = Math.min(options.minFractionDigits ?? 0, max)
  fraction = fraction.slice(0, max).replace(/0+$/, "")
  if (fraction.length < min) fraction = fraction.padEnd(min, "0")

  const text = grouping.format(whole) + (fraction ? `.${fraction}` : "")
  return negative ? `-${text}` : text
}

export type ParseResult =
  | { ok: true; value: bigint }
  | { ok: false; error: string }

/**
 * Parses user input such as "1,250.5" into the smallest unit. Commas are only
 * accepted as thousands separators in groups of three, so "12,34" is an error
 * instead of silently becoming 1234.
 */
export function parseAmount(input: string, decimals: number): ParseResult {
  const text = input.trim()
  if (text === "") return { ok: false, error: "Enter an amount." }
  if (!/^[\d,]*\.?\d*$/.test(text) || text === "." || /^[,.]*$/.test(text)) {
    return { ok: false, error: "Use digits and at most one decimal point." }
  }
  const [grouped = "", fraction = ""] = text.split(".")
  if (grouped.includes(",") && !/^\d{1,3}(,\d{3})+$/.test(grouped)) {
    return { ok: false, error: "Commas go between groups of three digits, as in 1,250.5." }
  }
  const whole = grouped.replace(/,/g, "")
  if (fraction.length > decimals) {
    return {
      ok: false,
      error:
        decimals === 0
          ? "This token has no decimals."
          : `This token allows ${decimals} decimal places.`,
    }
  }
  const value = BigInt(whole || "0") * 10n ** BigInt(decimals) + BigInt(fraction.padEnd(decimals, "0") || "0")
  if (value === 0n) return { ok: false, error: "Enter an amount above zero." }
  return { ok: true, value }
}
