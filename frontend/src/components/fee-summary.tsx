import { useEffect, useState } from "react"
import type { FeeQuote, RewardAsset } from "@/accrue/client"
import { useAccrue } from "@/accrue/context"
import { formatBps } from "@/lib/fee"
import { formatAmount } from "@/lib/amount"
import { formatToken } from "@/lib/format"
import { Legend, StackedBar, share } from "@/components/viz/bar"
import { cn } from "@/lib/utils"

/**
 * Quotes the protocol fee for `amount` as it changes. Keeps the last quote
 * while a new one loads, so the figures don't blank out between keystrokes.
 */
export function useFeeQuote(amount: bigint | null) {
  const client = useAccrue()
  const [quote, setQuote] = useState<FeeQuote | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (amount === null) {
      setQuote(null)
      setLoading(false)
      return
    }
    let live = true
    setLoading(true)
    const timer = setTimeout(() => {
      client.quoteFee(amount).then(
        (q) => {
          if (!live) return
          setQuote(q)
          setError(null)
          setLoading(false)
        },
        (e: unknown) => {
          if (!live) return
          setError(e instanceof Error ? e.message : "Couldn't read the protocol fee.")
          setLoading(false)
        }
      )
    }, 200)
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [client, amount])

  // A quote for an older amount must not be shown as the current one.
  const current = quote && amount !== null && quote.amount === amount ? quote : null
  return { quote: current, stale: loading || (quote !== null && current === null), error }
}

interface FeeSummaryProps {
  asset: RewardAsset
  quote: FeeQuote | null
  stale?: boolean
  error?: string | null
  amountLabel?: string
}

/**
 * What leaves the sponsor's wallet, drawn as one bar split into the amount
 * that goes into the reward pool and the protocol fee on top.
 */
export function FeeSummary({ asset, quote, stale, error, amountLabel = "Reward pool" }: FeeSummaryProps) {
  const amount = (x: bigint) => formatAmount(x, asset.decimals)
  // At 1% the true slice is a hairline, so give it a minimum width to stay visible.
  const feeShare = quote ? Math.max(share(quote.fee, quote.total), quote.fee > 0n ? 0.02 : 0) : 0
  const label = quote
    ? `${formatToken(quote.amount, asset)} to the reward pool plus ${formatToken(quote.fee, asset)} protocol fee (${formatBps(quote.feeBps)}), ${formatToken(quote.total, asset)} in total.`
    : "Enter an amount to see the protocol fee."

  // Before there is an amount the summary is a faint preview of its own shape:
  // the bar and the swatches, with no numbers to misread as a quote of zero.
  const empty = !quote
  return (
    <div className={cn("grid gap-3 transition-opacity duration-150", stale && "opacity-60")} aria-busy={stale || undefined}>
      <div className="grid gap-3">
        <StackedBar
          className={cn("h-4", empty && "opacity-40")}
          label={label}
          segments={
            quote
              ? [
                  { key: "pool", value: 1 - feeShare, tone: "done" },
                  { key: "fee", value: feeShare, tone: "fee" },
                ]
              : []
          }
        />
        <Legend
          hideValues={empty}
          className={cn(empty && "[&_dt>[aria-hidden]]:opacity-40")}
          items={[
            { key: "pool", tone: "done", label: amountLabel, value: quote ? amount(quote.amount) : "0" },
            {
              key: "fee",
              tone: "fee",
              label: quote ? `Protocol fee ${formatBps(quote.feeBps)}` : "Protocol fee",
              value: quote ? amount(quote.fee) : "0",
            },
          ]}
        />
      </div>
      <div className="flex items-baseline justify-between gap-4 border-t pt-3">
        <span className="text-sm text-muted-foreground">Total</span>
        <span className={cn("min-w-0 text-right text-2xl font-semibold tabular-nums [overflow-wrap:anywhere]", empty && "text-muted-foreground")} data-testid="fee-total">
          {quote ? formatToken(quote.total, asset) : `0 ${asset.ticker}`}
        </span>
      </div>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}
