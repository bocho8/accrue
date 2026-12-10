import type { Campaign, CampaignStatus } from "@/accrue/client"
import { Badge } from "@/components/ui/badge"
import { formatDuration, shorten } from "@/lib/format"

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
  return `${c.rewardAsset.ticker} campaign`
}

export function CampaignId({ id }: { id: string }) {
  return (
    <span className="font-mono text-xs text-muted-foreground" title={id}>
      {shorten(id, 8, 6)}
    </span>
  )
}

export function scheduleSummary(c: Pick<Campaign, "vestCliffMs" | "vestDurationMs" | "recoveryAfterMs">): string {
  const cliff = c.vestCliffMs > 0 ? `${formatDuration(c.vestCliffMs)} cliff, then vests` : "Vests"
  return `${cliff} over ${formatDuration(c.vestDurationMs)}. Recovery ${formatDuration(c.recoveryAfterMs)} after vesting ends.`
}
