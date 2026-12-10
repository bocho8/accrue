import { useMemo } from "react"
import { ChartColumn, Lock } from "lucide-react"
import type { ClaimGrantResult, Grant } from "@/accrue/client"
import { useAccrue } from "@/accrue/context"
import { TxAction } from "@/components/tx-action"
import { buttonVariants } from "@/components/ui/button"
import { Legend } from "@/components/viz/bar"
import { Timeline } from "@/components/viz/timeline"
import { useNow } from "@/hooks/use-now"
import { useTx } from "@/hooks/use-tx"
import { formatAmount } from "@/lib/amount"
import { formatDate, formatShort, formatToken, shorten } from "@/lib/format"
import { cn } from "@/lib/utils"
import { vestingAt } from "@/lib/vesting"
import { href } from "@/router"

/** The key for the wait before recovery: the grace fill ending in the dashed recovery line. */
function RecoverySwatch() {
  return <span aria-hidden className="grace h-3 w-2.5 shrink-0 border-r-2 border-dashed border-foreground/60 bg-foreground/5" />
}

export function GrantRow({ grant: g, fresh = false, onClaimed }: { grant: Grant; fresh?: boolean; onClaimed: () => void }) {
  const client = useAccrue()
  const send = useMemo(() => client.claimGrant.bind(client), [client])
  const tx = useTx<ClaimGrantResult, [string]>(`grant:${g.ref}`, send, { label: `Claim from grant`, onSubmitted: onClaimed })
  const now = useNow()
  const v = vestingAt(g, now)
  const asset = g.rewardAsset
  const amount = (x: bigint) => formatAmount(x, asset.decimals, { maxFractionDigits: 2 })
  const left = g.total - g.claimed
  const span = g.end - g.start
  const claimedAt = span > 0 ? g.start + (Number((g.claimed * 1_000_000n) / (g.total || 1n)) / 1_000_000) * span : g.start
  const vestedAt = Math.min(Math.max(now, g.start), g.end)

  const label =
    `Vesting ${formatDate(g.start)} to ${formatDate(g.end)}` +
    (g.start > g.vestStart ? `, after a cliff from ${formatDate(g.vestStart)}` : "") +
    `. ${formatToken(g.claimed, asset)} claimed, ${formatToken(v.claimable, asset)} vested and unclaimed, ${formatToken(v.locked, asset)} locked.` +
    ` Recovery from ${formatDate(g.recoveryTime)}.`

  return (
    <li
      className={cn(
        "grid gap-4 px-4 py-5 transition-colors duration-700 ease-out motion-reduce:transition-none",
        fresh && "bg-primary/8"
      )}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="grid gap-0.5">
          <p className="text-2xl leading-none font-semibold tabular-nums">
            {amount(g.total)} <span className="text-base font-medium text-muted-foreground">{asset.ticker}</span>
          </p>
          <p className="flex items-center gap-1 text-xs text-muted-foreground">
            <span className="font-mono">{shorten(g.campaignId, 8, 6)}</span>
            <a href={href.report(g.campaignId)} className={cn(buttonVariants({ variant: "ghost", size: "xs" }), "text-muted-foreground")}>
              <ChartColumn aria-hidden />
              Report
            </a>
          </p>
        </div>
        <TxAction
          state={tx.state}
          onClick={() => tx.run(g.ref)}
          icon={left > 0n && v.claimable === 0n ? <Lock aria-hidden /> : undefined}
          disabled={tx.pending || v.claimable === 0n || left === 0n}
        >
          {left === 0n ? "Claimed" : v.claimable === 0n ? "Claim" : `Claim ${formatShort(v.claimable, asset.decimals)}`}
        </TxAction>
      </div>

      <Timeline
        label={label}
        from={g.vestStart}
        to={g.recoveryTime}
        zones={[
          { key: "cliff", from: g.vestStart, to: g.start, tone: "hatch" },
          { key: "claimed", from: g.start, to: claimedAt, tone: "done" },
          { key: "vested", from: claimedAt, to: vestedAt, tone: "waiting" },
          { key: "grace", from: g.end, to: g.recoveryTime, tone: "grace" },
        ]}
        markers={[
          { key: "start", at: g.start, variant: "accent", caption: formatDate(g.start) },
          { key: "end", at: g.end, variant: "accent", caption: formatDate(g.end) },
          { key: "now", at: now, flag: "Now" },
          { key: "recovery", at: g.recoveryTime, variant: "dashed", caption: formatDate(g.recoveryTime) },
        ]}
      />

      <Legend
        items={[
          { key: "claimed", tone: "done", label: "Claimed", value: amount(g.claimed) },
          { key: "vested", tone: "waiting", label: "Vested", value: formatShort(v.claimable, asset.decimals) },
          { key: "locked", tone: "rest", label: "Locked", value: amount(v.locked) },
          { key: "recovery", swatch: <RecoverySwatch />, label: "Until recovery" },
        ]}
      />
    </li>
  )
}
