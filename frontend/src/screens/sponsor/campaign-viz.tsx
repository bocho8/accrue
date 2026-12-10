import type { ReactNode } from "react"
import { Check, Users } from "lucide-react"
import type { Campaign, Epoch } from "@/accrue/client"
import { Legend, StackedBar, share } from "@/components/viz/bar"
import { Timeline } from "@/components/viz/timeline"
import { formatAmount } from "@/lib/amount"
import { formatDate, formatToken, plural } from "@/lib/format"
import { cn } from "@/lib/utils"

/** Everything ever funded, split into claimed, published but unclaimed, and not yet allocated. */
export function PoolBar({ campaign: c, compact = false }: { campaign: Campaign; compact?: boolean }) {
  const asset = c.rewardAsset
  const remaining = c.pool > c.unclaimed ? c.pool - c.unclaimed : 0n
  const total = c.claimed + c.pool
  const amount = (x: bigint) => formatAmount(x, asset.decimals, { maxFractionDigits: 2 })
  const label = `Reward pool: ${formatToken(c.claimed, asset)} claimed, ${formatToken(c.unclaimed, asset)} allocated and unclaimed, ${formatToken(remaining, asset)} not yet allocated.`
  const bar = (
    <StackedBar
      label={label}
      className={compact ? "h-2" : "h-4"}
      segments={[
        { key: "claimed", value: share(c.claimed, total), tone: "done" },
        { key: "unclaimed", value: share(c.unclaimed, total), tone: "waiting" },
        { key: "remaining", value: share(remaining, total), tone: "rest" },
      ]}
    />
  )
  if (compact) return bar
  return (
    <div className="grid gap-3">
      {bar}
      <Legend
        items={[
          { key: "claimed", tone: "done", label: "Claimed", value: amount(c.claimed) },
          { key: "unclaimed", tone: "waiting", label: `Unclaimed (${c.unclaimedCount})`, value: amount(c.unclaimed) },
          { key: "remaining", tone: "rest", label: "Unallocated", value: amount(remaining) },
        ]}
      />
    </div>
  )
}

/** Campaign life from creation to the claim deadline, with now pinned on it. */
export function DeadlineTimeline({ campaign: c, now }: { campaign: Campaign; now: number }) {
  const end = Math.max(c.claimDeadline, now)
  const passed = now >= c.claimDeadline
  return (
    <Timeline
      label={`Created ${formatDate(c.createdAt)}. Claim deadline ${formatDate(c.claimDeadline)}, ${passed ? "passed" : "still ahead"}.`}
      from={c.createdAt}
      to={end}
      zones={[{ key: "elapsed", from: c.createdAt, to: Math.min(now, c.claimDeadline), tone: "waiting" }]}
      markers={[
        { key: "created", at: c.createdAt, variant: "accent", caption: formatDate(c.createdAt) },
        { key: "deadline", at: c.claimDeadline, variant: "dashed", flag: "Deadline", caption: formatDate(c.claimDeadline) },
        ...(passed ? [] : [{ key: "now", at: now, flag: "Now" }]),
      ]}
    />
  )
}

/**
 * Epochs as steps: filled when published, ringed when ready to publish,
 * dashed while still earning. `action` renders under the ready step.
 */
export function EpochSteps({ campaign: c, action }: { campaign: Campaign; action: (e: Epoch) => ReactNode }) {
  return (
    <ol className="grid auto-cols-[minmax(4.75rem,1fr)] grid-flow-col gap-0 overflow-x-auto pb-2">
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
                e.status === "ready" && "ring-2 ring-primary ring-offset-2 ring-offset-background",
                e.status === "open" && "border-2 border-dashed border-foreground/30 text-muted-foreground"
              )}
            >
              {e.status === "published" ? <Check aria-hidden className="size-4" /> : e.epoch}
              <span className="sr-only">
                Epoch {e.epoch}, {state}
                {e.status !== "open" && `, ${formatToken(e.allocated, c.rewardAsset)} to ${plural(e.participants, "participant", "participants")}`}
              </span>
            </span>
            <span aria-hidden className="grid gap-0.5">
              <span className="text-xs text-muted-foreground">Epoch {e.epoch}</span>
              <span className="text-sm font-semibold tabular-nums">
                {e.status === "open" ? "…" : formatAmount(e.allocated, c.rewardAsset.decimals, { maxFractionDigits: 0 })}
              </span>
              {e.status !== "open" && (
                <span className="inline-flex items-center justify-center gap-1 text-xs text-muted-foreground tabular-nums">
                  <Users className="size-3" />
                  {e.participants}
                </span>
              )}
            </span>
            {action(e)}
          </li>
        )
      })}
    </ol>
  )
}
