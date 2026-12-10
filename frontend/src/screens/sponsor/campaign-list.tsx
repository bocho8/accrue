import { Plus } from "lucide-react"
import { useAccrue } from "@/accrue/context"
import { PageHeader } from "@/components/page"
import { ErrorState, GhostEmpty, LoadingRows } from "@/components/states"
import { buttonVariants } from "@/components/ui/button"
import { useAsync } from "@/hooks/use-async"
import { useTitle } from "@/hooks/use-title"
import { formatAmount } from "@/lib/amount"
import { formatDate } from "@/lib/format"
import { href } from "@/router"
import { CampaignId, CampaignStatusBadge, campaignTitle } from "./campaign-parts"
import { PoolBar } from "./campaign-viz"

export function CampaignList() {
  useTitle("Campaigns")
  const client = useAccrue()
  const campaigns = useAsync(() => client.listCampaigns(), [client])
  const newButton = (
    <a href={href.create} className={buttonVariants()}>
      <Plus aria-hidden />
      New campaign
    </a>
  )

  return (
    <>
      <PageHeader title="Campaigns" actions={campaigns.data?.length === 0 ? undefined : newButton} />

      {campaigns.status === "error" && <ErrorState error={campaigns.error} onRetry={campaigns.reload} />}
      {campaigns.status === "loading" && !campaigns.data && <LoadingRows height="h-[77px]" label="Loading campaigns" />}
      {campaigns.data && campaigns.data.length === 0 && <GhostEmpty label="No campaigns yet." action={newButton} />}
      {campaigns.data && campaigns.data.length > 0 && (
        <ul className="divide-y overflow-hidden rounded-lg border">
          {campaigns.data.map((c) => (
            <li key={c.id}>
              <a
                href={href.campaign(c.id)}
                className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-6 gap-y-3 px-4 py-4 outline-none transition-colors hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset sm:grid-cols-[12rem_minmax(0,1fr)_7rem]"
              >
                <span className="grid min-w-0 gap-1">
                  <span className="truncate font-medium">{campaignTitle(c)}</span>
                  <CampaignId id={c.id} />
                </span>
                <span className="col-span-2 row-start-2 grid gap-2 sm:col-span-1 sm:row-start-auto">
                  <PoolBar campaign={c} compact />
                  <span className="flex items-center justify-between gap-2 text-xs text-muted-foreground tabular-nums">
                    <CampaignStatusBadge status={c.status} />
                    <span>Deadline {formatDate(c.claimDeadline)}</span>
                  </span>
                </span>
                <span className="col-start-2 row-start-1 text-right sm:col-start-auto sm:row-start-auto">
                  <span className="block text-xl leading-tight font-semibold tabular-nums">
                    {formatAmount(c.pool, c.rewardAsset.decimals, { maxFractionDigits: 0 })}
                  </span>
                  <span className="block truncate text-xs text-muted-foreground">{c.rewardAsset.ticker} in pool</span>
                </span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}
