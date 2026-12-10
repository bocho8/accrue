import type { ReactNode } from "react"
import { Check, Users } from "lucide-react"
import type { Campaign, Epoch, Shard } from "@/accrue/client"
import { Legend, StackedBar, share } from "@/components/viz/bar"
import { Timeline } from "@/components/viz/timeline"
import { formatAmount } from "@/lib/amount"
import { formatCount, formatDate, formatDuration, formatToken, plural } from "@/lib/format"
import { cn } from "@/lib/utils"

/**
 * Everything ever funded, split into claimed, published but unclaimed, and not
 * yet allocated. The full view brackets the two segments the reward pool still
 * holds, so the headline number and the bar read as the same thing.
 */
export function PoolBar({ campaign: c, compact = false, decorative = false }: { campaign: Campaign; compact?: boolean; decorative?: boolean }) {
  const asset = c.rewardAsset
  const remaining = c.pool > c.unclaimed ? c.pool - c.unclaimed : 0n
  const total = c.claimed + c.pool
  const amount = (x: bigint) => formatAmount(x, asset.decimals, { maxFractionDigits: 2 })
  const label = `Reward pool: ${formatToken(c.claimed, asset)} claimed, ${formatToken(c.unclaimed, asset)} allocated and unclaimed, ${formatToken(remaining, asset)} not yet allocated.`
  const claimedShare = share(c.claimed, total)
  const bar = (
    <StackedBar
      label={label}
      decorative={decorative}
      className={compact ? "h-2" : "h-4"}
      segments={[
        { key: "claimed", value: claimedShare, tone: "done" },
        { key: "unclaimed", value: share(c.unclaimed, total), tone: "waiting" },
        { key: "remaining", value: share(remaining, total), tone: "rest" },
      ]}
    />
  )
  if (compact) return bar
  return (
    <div className="grid gap-3">
      <div className="grid gap-1">
        {total > 0n && c.pool > 0n && (
          <div aria-hidden className="relative h-5">
            <div className="absolute inset-y-0 right-0 grid content-start" style={{ left: `${claimedShare * 100}%` }}>
              <span className={cn("text-xs leading-none font-medium whitespace-nowrap", claimedShare > 0.75 ? "justify-self-end" : "justify-self-center")}>
                Reward pool
              </span>
              <span className="mt-1 h-1.5 rounded-t-sm border-x-2 border-t-2 border-foreground/40" />
            </div>
          </div>
        )}
        {bar}
      </div>
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <Legend
          items={[
            { key: "claimed", tone: "done", label: "Claimed", value: amount(c.claimed) },
            { key: "unclaimed", tone: "waiting", label: `Unclaimed (${formatCount(c.unclaimedCount)})`, value: amount(c.unclaimed) },
            { key: "remaining", tone: "rest", label: "Unallocated", value: amount(remaining) },
          ]}
        />
        <p className="text-xs leading-tight text-muted-foreground tabular-nums">
          Funded <span className="text-lg font-semibold text-foreground">{amount(c.funded)}</span>
        </p>
      </div>
    </div>
  )
}

/** The moment after which no epoch can be published: the claim deadline minus the claim window. */
export function publishCutoff(c: Pick<Campaign, "claimDeadline" | "minClaimWindowMs">): number {
  return c.claimDeadline - c.minClaimWindowMs
}

/**
 * Campaign life from creation to the claim deadline, with now pinned on it
 * and the claim window, in which nothing can be published, hatched before
 * the deadline.
 */
export function DeadlineTimeline({ campaign: c, now }: { campaign: Campaign; now: number }) {
  const end = Math.max(c.claimDeadline, now)
  const passed = now >= c.claimDeadline
  const cutoff = publishCutoff(c)
  return (
    <div className="grid gap-3">
      <Timeline
        label={`Created ${formatDate(c.createdAt)}. Publishing closes ${formatDate(cutoff)}, ${formatDuration(c.minClaimWindowMs)} before the claim deadline. Claim deadline ${formatDate(c.claimDeadline)}, ${passed ? "passed" : "still ahead"}.`}
        from={c.createdAt}
        to={end}
        zones={[
          { key: "elapsed", from: c.createdAt, to: Math.min(now, c.claimDeadline), tone: "elapsed" },
          { key: "window", from: cutoff, to: c.claimDeadline, tone: "hatch" },
        ]}
        markers={[
          { key: "created", at: c.createdAt, variant: "accent", caption: formatDate(c.createdAt) },
          { key: "deadline", at: c.claimDeadline, variant: "dashed", flag: "Deadline", caption: formatDate(c.claimDeadline) },
          ...(passed ? [] : [{ key: "now", at: now, flag: "Now" }]),
        ]}
      />
      <Legend
        items={[
          { key: "elapsed", tone: "elapsed", label: "Elapsed" },
          { key: "window", tone: "hatch", label: `No publishing, last ${formatDuration(c.minClaimWindowMs)}` },
        ]}
      />
    </div>
  )
}

/** Above this many shards the pills get too thin to read, so one bar shows the share claimed. */
const MAX_SHARD_PILLS = 12

/** An epoch's shards as small bars, each filled as far as its allocations are claimed. */
function ShardBars({ shards }: { shards: Shard[] }) {
  const full = shards.filter((s) => s.allocated > 0n && s.claimed >= s.allocated).length
  if (shards.length > MAX_SHARD_PILLS) {
    const allocated = shards.reduce((s, x) => s + x.allocated, 0n)
    const claimed = shards.reduce((s, x) => s + x.claimed, 0n)
    const f = share(claimed, allocated)
    return (
      <span className="grid w-14 gap-0.5" title={`${shards.length} shards, ${Math.round(f * 100)}% claimed`}>
        <span className="sr-only">
          {plural(shards.length, "shard", "shards")}, {Math.round(f * 100)}% claimed
        </span>
        <span aria-hidden className="relative h-1.5 overflow-hidden rounded-full bg-primary/60 ring-1 ring-foreground/20">
          <span className="absolute inset-y-0 left-0 bg-primary" style={{ width: `${f * 100}%` }} />
        </span>
        <span aria-hidden className="text-[10px] leading-none text-muted-foreground tabular-nums">
          {formatCount(shards.length)}
        </span>
      </span>
    )
  }
  return (
    <span className="flex w-14 gap-0.5" title={`${shards.length} shards, ${full} fully claimed`}>
      <span className="sr-only">
        {plural(shards.length, "shard", "shards")}, {formatCount(full)} fully claimed
      </span>
      {shards.map((s) => (
        <span key={s.index} aria-hidden className="relative h-1.5 flex-1 overflow-hidden rounded-full bg-primary/60 ring-1 ring-foreground/20">
          <span className="absolute inset-y-0 left-0 bg-primary" style={{ width: `${share(s.claimed, s.allocated) * 100}%` }} />
        </span>
      ))}
    </span>
  )
}

/**
 * Epochs as steps: filled when published, ringed when ready to publish,
 * dashed while still earning. Published steps show their shards. `action`
 * renders under each step.
 */
export function EpochSteps({ campaign: c, action }: { campaign: Campaign; action: (e: Epoch) => ReactNode }) {
  return (
    <ol className="grid auto-cols-[minmax(4.75rem,1fr)] grid-flow-col gap-0 overflow-x-auto pt-1 pb-2">
      {c.epochs.map((e, i) => {
        const last = i === c.epochs.length - 1
        const state = e.status === "published" ? "published" : e.status === "ready" ? "ready to publish" : "earning"
        return (
          <li key={e.epoch} className="relative grid content-start justify-items-center gap-2 px-1 text-center">
            {!last && (
              <span
                aria-hidden
                className={cn(
                  "absolute top-4 left-1/2 h-0.5 w-full",
                  e.status === "published" ? "bg-primary" : "border-t-2 border-dashed border-foreground/20 bg-transparent"
                )}
              />
            )}
            <span
              className={cn(
                "relative grid size-8 place-items-center rounded-full bg-background text-xs font-semibold tabular-nums",
                e.status === "published" && "bg-primary text-primary-foreground",
                e.status === "ready" && "border-2 border-primary",
                e.status === "open" && "border-2 border-dashed border-foreground/30 text-muted-foreground"
              )}
            >
              {e.status === "published" ? <Check aria-hidden className="size-4" /> : e.epoch}
              <span className="sr-only">
                Epoch {e.epoch}, {state}
                {e.status !== "open" && `, ${formatToken(e.allocated, c.rewardAsset)} to ${plural(e.participants, "participant", "participants")}`}
              </span>
            </span>
            <span className="grid justify-items-center gap-1">
              <span aria-hidden className="grid gap-0.5">
                <span className="text-xs text-muted-foreground">Epoch {e.epoch}</span>
                <span className="text-sm font-semibold tabular-nums">
                  {e.status === "open" ? "…" : formatAmount(e.allocated, c.rewardAsset.decimals, { maxFractionDigits: 0 })}
                </span>
                {e.status !== "open" && (
                  <span className="inline-flex items-center justify-center gap-1 text-xs text-muted-foreground tabular-nums">
                    <Users className="size-3" />
                    {formatCount(e.participants)}
                  </span>
                )}
              </span>
              {e.shards.length > 0 && <ShardBars shards={e.shards} />}
            </span>
            {action(e)}
          </li>
        )
      })}
    </ol>
  )
}
