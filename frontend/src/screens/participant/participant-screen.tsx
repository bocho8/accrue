import { useEffect, useMemo, useRef, useState } from "react"
import type { Allocation, ClaimResult, Grant } from "@/accrue/client"
import { useAccrue } from "@/accrue/context"
import { ConnectWallet } from "@/components/connect-wallet"
import { PageHeader, Section } from "@/components/page"
import { ErrorState, GhostEmpty, LoadingRows } from "@/components/states"
import { TxAction, TxLink } from "@/components/tx-action"
import { useAsync } from "@/hooks/use-async"
import { useTitle } from "@/hooks/use-title"
import { useTx, useTxLog } from "@/hooks/use-tx"
import { formatAmount } from "@/lib/amount"
import { formatDate, shorten } from "@/lib/format"
import { useWallet } from "@/wallet/wallet"
import { GrantRow } from "./grant-row"

export function ParticipantScreen() {
  useTitle("Participant")
  const { wallet, error } = useWallet()
  return (
    <>
      <PageHeader title="Participant" />
      {wallet ? (
        <ParticipantView address={wallet.address} />
      ) : (
        <div className="grid gap-3">
          <GhostEmpty label="Connect a wallet to see your allocations and grants." action={<ConnectWallet />} />
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        </div>
      )}
    </>
  )
}

function ParticipantView({ address }: { address: string }) {
  const client = useAccrue()
  const allocations = useAsync(() => client.listAllocations(address), [client, address])
  const grants = useAsync(() => client.listGrants(address), [client, address])
  const reloadAll = () => {
    allocations.reload()
    grants.reload()
  }

  return (
    <div className="grid gap-12">
      <Section id="allocations" title="Allocations">
        {allocations.status === "error" && <ErrorState error={allocations.error} onRetry={allocations.reload} />}
        {allocations.status === "loading" && !allocations.data && <LoadingRows rows={1} label="Loading allocations" />}
        {allocations.data && allocations.data.length === 0 && <GhostEmpty label="No unclaimed allocations" />}
        {allocations.data && allocations.data.length > 0 && (
          <ul className="divide-y rounded-lg border">
            {groupByCampaign(allocations.data).map((group) => (
              <AllocationGroup key={group.campaignId} group={group} participant={address} onClaimed={reloadAll} />
            ))}
          </ul>
        )}
      </Section>

      <Section id="grants" title="Grants">
        <LastClaim participant={address} grants={grants.data ?? []} />
        {grants.status === "error" && <ErrorState error={grants.error} onRetry={grants.reload} />}
        {grants.status === "loading" && !grants.data && <LoadingRows rows={2} height="h-40" label="Loading grants" />}
        {grants.data && grants.data.length === 0 && <GhostEmpty label="No grants yet" />}
        {grants.data && grants.data.length > 0 && <GrantList grants={grants.data} onWithdrawn={grants.reload} />}
      </Section>
    </div>
  )
}

/** The newest claim of allocations, kept above the grants it created: amount, check and Cardanoscan link. */
function LastClaim({ participant, grants }: { participant: string; grants: Grant[] }) {
  const last = useTxLog("claim:").find((e) => e.key.endsWith(`:${participant}`) && e.state.status === "submitted")
  if (!last || last.state.status !== "submitted") return null
  const result = last.state.result as ClaimResult
  const campaignId = String(last.args[0])
  const asset = grants.find((g) => g.campaignId === campaignId)?.rewardAsset
  return (
    <p className="flex flex-wrap items-center gap-x-2 text-sm">
      <TxLink txHash={result.txHash} />
      <span className="font-semibold tabular-nums">
        +{asset ? `${formatAmount(result.claimedAmount, asset.decimals, { maxFractionDigits: 2 })} ${asset.ticker}` : result.claimedCount}
      </span>
      <span className="font-mono text-xs text-muted-foreground">{shorten(campaignId, 8, 6)}</span>
    </p>
  )
}

interface CampaignGroup {
  campaignId: string
  items: Allocation[]
  total: bigint
}

function groupByCampaign(list: Allocation[]): CampaignGroup[] {
  const groups = new Map<string, CampaignGroup>()
  for (const a of list) {
    const g = groups.get(a.campaignId) ?? { campaignId: a.campaignId, items: [], total: 0n }
    g.items.push(a)
    g.total += a.amount
    groups.set(a.campaignId, g)
  }
  return [...groups.values()]
}

function AllocationGroup({ group, participant, onClaimed }: { group: CampaignGroup; participant: string; onClaimed: () => void }) {
  const client = useAccrue()
  const send = useMemo(() => client.claim.bind(client), [client])
  const first = group.items[0]
  const asset = first.rewardAsset
  const tx = useTx<ClaimResult, [string, string]>(`claim:${group.campaignId}:${participant}`, send, {
    label: `Claim ${asset.ticker}`,
    onSubmitted: onClaimed,
  })
  const amount = (x: bigint) => formatAmount(x, asset.decimals, { maxFractionDigits: 2 })

  return (
    <li className="flex flex-wrap items-center justify-between gap-4 px-4 py-4">
      <div className="grid gap-2">
        <p className="text-2xl leading-none font-semibold tabular-nums">
          {amount(group.total)} <span className="text-base font-medium text-muted-foreground">{asset.ticker}</span>
        </p>
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {group.items.map((a) => (
            <span key={a.epoch} className="rounded-md bg-muted px-1.5 py-0.5 tabular-nums">
              <span className="text-foreground/70">Epoch {a.epoch}</span> {amount(a.amount)}
            </span>
          ))}
          <span className="font-mono text-muted-foreground">{shorten(group.campaignId, 8, 6)}</span>
        </div>
      </div>
      <div className="grid justify-items-start gap-1 sm:justify-items-end">
        <TxAction state={tx.state} size="sm" onClick={() => tx.run(group.campaignId, participant)} disabled={tx.pending}>
          Claim
        </TxAction>
        <p className="text-xs text-muted-foreground tabular-nums">Until {formatDate(first.claimDeadline)}</p>
      </div>
    </li>
  )
}

/** Newest grant first. A grant that appears after a claim is tinted for a moment. */
function GrantList({ grants, onWithdrawn }: { grants: Grant[]; onWithdrawn: () => void }) {
  const seen = useRef<Set<string> | null>(null)
  const [fresh, setFresh] = useState<Set<string>>(new Set())
  const sorted = useMemo(() => [...grants].sort((a, b) => b.vestStart - a.vestStart || a.ref.localeCompare(b.ref)), [grants])

  useEffect(() => {
    const refs = new Set(grants.map((g) => g.ref))
    if (seen.current) {
      const added = [...refs].filter((r) => !seen.current!.has(r))
      if (added.length) {
        setFresh(new Set(added))
        const t = setTimeout(() => setFresh(new Set()), 2_400)
        seen.current = refs
        return () => clearTimeout(t)
      }
    }
    seen.current = refs
  }, [grants])

  return (
    <ul className="divide-y overflow-hidden rounded-lg border">
      {sorted.map((g) => (
        <GrantRow key={g.ref} grant={g} fresh={fresh.has(g.ref)} onWithdrawn={onWithdrawn} />
      ))}
    </ul>
  )
}
