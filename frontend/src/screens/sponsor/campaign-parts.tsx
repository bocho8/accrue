import type { Campaign, CampaignStatus } from "@/accrue/client"
import { Badge } from "@/components/ui/badge"
import { assetName, formatDuration, shorten } from "@/lib/format"

const statusLabel: Record<CampaignStatus, string> = {
  active: "Open for claims",
  closable: "Claim deadline passed",
  closed: "Closed",
}

export function CampaignStatusBadge({ status }: { status: CampaignStatus }) {
  return <Badge variant={status === "active" ? "secondary" : "outline"}>{statusLabel[status]}</Badge>
}

/** Campaigns have no name on chain, so the reward asset and token ID stand in for one. */
export function campaignTitle(c: Pick<Campaign, "rewardAsset">): string {
  return `${assetName(c.rewardAsset)} campaign`
}

export function CampaignId({ id }: { id: string }) {
  return (
    <span className="font-mono text-xs text-muted-foreground" title={id}>
      {shorten(id, 8, 6)}
    </span>
  )
}

/** Each grant's schedule as three chips: cliff, vesting length, wait until recovery. */
export function ScheduleChips({ campaign: c }: { campaign: Pick<Campaign, "vestCliffMs" | "vestDurationMs" | "recoveryAfterMs"> }) {
  const chips = [
    ["Cliff", c.vestCliffMs === 0 ? "None" : formatDuration(c.vestCliffMs)],
    ["Vesting", formatDuration(c.vestDurationMs)],
    ["Recovery", `+${formatDuration(c.recoveryAfterMs)}`],
  ]
  return (
    <dl aria-label="Grant schedule" className="flex flex-wrap gap-1.5 text-xs">
      {chips.map(([k, v]) => (
        <div key={k} className="flex gap-1.5 rounded-md bg-muted px-2 py-1">
          <dt className="text-foreground/70">{k}</dt>
          <dd className="font-medium tabular-nums">{v}</dd>
        </div>
      ))}
    </dl>
  )
}
