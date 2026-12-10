import type { Grant } from "@/accrue/client"
import { TxAction } from "@/components/tx-action"
import { Legend } from "@/components/viz/bar"
import { Timeline } from "@/components/viz/timeline"
import type { TxState } from "@/hooks/use-tx"
import { useNow } from "@/hooks/use-now"
import { formatAmount } from "@/lib/amount"
import { formatDate, formatToken, shorten } from "@/lib/format"
import { vestingAt } from "@/lib/vesting"
import type { ClaimGrantResult } from "@/accrue/client"

export function GrantRow({
  grant: g,
  state,
  disabled,
  onClaim,
}: {
  grant: Grant
  state: TxState<ClaimGrantResult>
  disabled: boolean
  onClaim: () => void
}) {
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
    `. ${formatToken(g.claimed, asset)} claimed, ${formatToken(v.claimable, asset)} available, ${formatToken(v.locked, asset)} locked.` +
    ` Recovery from ${formatDate(g.recoveryTime)}.`

  return (
    <li className="grid gap-4 px-4 py-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="grid gap-0.5">
          <p className="text-2xl leading-none font-semibold tabular-nums">
            {amount(g.total)} <span className="text-base font-medium text-muted-foreground">{asset.ticker}</span>
          </p>
          <p className="font-mono text-xs text-muted-foreground">{shorten(g.campaignId, 8, 6)}</p>
        </div>
        <TxAction state={state} onClick={onClaim} disabled={disabled || v.claimable === 0n || left === 0n}>
          {left === 0n ? "Claimed" : `Claim ${amount(v.claimable)}`}
        </TxAction>
      </div>

      <Timeline
        label={label}
        from={g.vestStart}
        to={g.recoveryTime}
        zones={[
          { key: "cliff", from: g.vestStart, to: g.start, tone: "hatch" },
          { key: "claimed", from: g.start, to: claimedAt, tone: "done" },
          { key: "available", from: claimedAt, to: vestedAt, tone: "waiting" },
        ]}
        markers={[
          { key: "start", at: g.start, variant: "accent", caption: formatDate(g.start) },
          { key: "end", at: g.end, variant: "accent", caption: formatDate(g.end) },
          { key: "now", at: now, flag: "Now" },
          { key: "recovery", at: g.recoveryTime, variant: "dashed" },
        ]}
      />

      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <Legend
          items={[
            { key: "claimed", tone: "done", label: "Claimed", value: amount(g.claimed) },
            { key: "available", tone: "waiting", label: "Available", value: amount(v.claimable) },
            { key: "locked", tone: "rest", label: "Locked", value: amount(v.locked) },
          ]}
        />
        <p className="text-xs text-muted-foreground tabular-nums">
          <span className="mr-1.5 inline-block w-3 border-t-2 border-dashed border-foreground/50 align-middle" aria-hidden />
          Recovery {formatDate(g.recoveryTime)}
        </p>
      </div>
    </li>
  )
}
