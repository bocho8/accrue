import { formatAmount, type FormatOptions } from "@/lib/amount"
import type { RewardAsset } from "@/accrue/client"

const dateTime = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "UTC",
})

const dateOnly = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
})

/** Campaign times are on-chain POSIX times, so show UTC and say so. */
export function formatDateTime(ms: number): string {
  return `${dateTime.format(ms)} UTC`
}

export function formatDate(ms: number): string {
  return dateOnly.format(ms)
}

const DAY = 86_400_000

export function formatDuration(ms: number): string {
  const days = ms / DAY
  if (days >= 1) {
    const n = Number.isInteger(days) ? days : Number(days.toFixed(1))
    return `${n} ${n === 1 ? "day" : "days"}`
  }
  const hours = Math.round(ms / 3_600_000)
  return `${hours} ${hours === 1 ? "hour" : "hours"}`
}

export function formatToken(quantity: bigint, asset: RewardAsset, options?: FormatOptions): string {
  return `${formatAmount(quantity, asset.decimals, options)} ${asset.ticker}`
}

/** addr_test1qz…8f3k, so long Bech32 strings fit a row. */
export function shorten(value: string, head = 10, tail = 6): string {
  return value.length <= head + tail + 1 ? value : `${value.slice(0, head)}…${value.slice(-tail)}`
}

export function plural(n: number, one: string, many: string): string {
  return `${n.toLocaleString("en-US")} ${n === 1 ? one : many}`
}

export { DAY }
