import { ArrowRight, Wallet } from "lucide-react"
import { HowItWorks } from "./how-it-works"
import type { Campaign } from "@/accrue/client"
import { useAccrue } from "@/accrue/context"
import { ErrorState } from "@/components/states"
import { Skeleton } from "@/components/ui/skeleton"
import { StackedBar } from "@/components/viz/bar"
import { useAsync } from "@/hooks/use-async"
import { useTitle } from "@/hooks/use-title"
import { formatCount } from "@/lib/format"
import { vestingAt } from "@/lib/vesting"
import { href } from "@/router"
import { PoolBar } from "@/screens/sponsor/campaign-viz"
import { useWallet } from "@/wallet/wallet"

const tile =
  "group grid content-start gap-5 rounded-xl border p-5 outline-none transition-colors hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/50"

export function Landing() {
  useTitle(null)
  const client = useAccrue()
  const campaigns = useAsync(() => client.listCampaigns(), [client])
  return (
    <div className="grid gap-8">
      <div className="grid gap-1">
        <h1 className="text-3xl font-semibold tracking-tight">Accrue</h1>
        <p className="text-muted-foreground">Vested reward campaigns on Cardano</p>
      </div>
      {campaigns.status === "error" && <ErrorState error={campaigns.error} onRetry={campaigns.reload} />}
      <div className="grid gap-4 md:grid-cols-[3fr_2fr]">
        <SponsorTile campaigns={campaigns.data} />
        <ParticipantTile />
      </div>
      <HowItWorks />
    </div>
  )
}

function TileHead({ title }: { title: string }) {
  return (
    <span className="flex items-center justify-between">
      <span className="text-lg font-semibold">{title}</span>
      <ArrowRight aria-hidden className="size-5 text-muted-foreground group-hover:text-foreground" />
    </span>
  )
}

function SponsorTile({ campaigns }: { campaigns?: Campaign[] }) {
  const list = campaigns ?? []
  const open = list.filter((c) => c.status === "active").length

  return (
    <a href={href.sponsor} className={tile}>
      <TileHead title="Sponsor" />
      <span className="flex items-baseline gap-2">
        <span className="text-5xl leading-none font-semibold tabular-nums">{campaigns ? formatCount(list.length) : "…"}</span>
        {campaigns && <span className="text-sm text-muted-foreground">campaigns, {formatCount(open)} open</span>}
      </span>
      <span className="grid gap-2.5">
        {!campaigns && <Skeleton className="h-2 w-full" />}
        {list.slice(0, 4).map((c) => (
          <PoolBar key={c.id} campaign={c} compact decorative />
        ))}
      </span>
    </a>
  )
}

function ParticipantTile() {
  const client = useAccrue()
  const { wallet } = useWallet()
  const address = wallet?.address
  const grants = useAsync(() => (address ? client.listGrants(address) : Promise.resolve([])), [client, address])
  const now = Date.now()

  return (
    <a href={href.participant} className={tile}>
      <TileHead title="Participant" />
      {!wallet ? (
        <>
          <span className="flex items-center gap-3 text-muted-foreground">
            <Wallet aria-hidden className="size-10 stroke-[1.25]" />
            <span className="text-sm">Connect wallet</span>
          </span>
          {/* Ghost grants: the shape the card takes once a wallet with grants connects. */}
          <span aria-hidden className="grid gap-2.5 opacity-50">
            {[0.12, 0.3].map((cliff) => (
              <StackedBar
                key={cliff}
                decorative
                className="h-2"
                label=""
                segments={[
                  { key: "cliff", value: cliff, tone: "hatch" },
                  { key: "rest", value: 1 - cliff, tone: "rest" },
                ]}
              />
            ))}
          </span>
        </>
      ) : (
        <>
          <span className="flex items-baseline gap-2">
            <span className="text-5xl leading-none font-semibold tabular-nums">{grants.data ? formatCount(grants.data.length) : "…"}</span>
            <span className="text-sm text-muted-foreground">grants</span>
          </span>
          <span className="grid gap-2.5">
            {(grants.data ?? []).slice(0, 4).map((g) => {
              const v = vestingAt(g, now)
              return (
                <StackedBar
                  key={g.ref}
                  decorative
                  className="h-2"
                  label={`Grant ${Math.round(v.fraction * 100)}% vested`}
                  segments={[
                    { key: "vested", value: v.fraction, tone: "waiting" },
                    { key: "locked", value: 1 - v.fraction, tone: "rest" },
                  ]}
                />
              )
            })}
          </span>
        </>
      )}
    </a>
  )
}
