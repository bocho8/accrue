import { useMemo, useState } from "react"
import type { Allocation, ClaimGrantResult, ClaimResult, Grant } from "@/accrue/client"
import { useAccrue } from "@/accrue/context"
import { ConnectWallet } from "@/components/connect-wallet"
import { PageHeader, Section } from "@/components/page"
import { ErrorState, GhostEmpty, LoadingRows } from "@/components/states"
import { TxAction } from "@/components/tx-action"
import { useAsync } from "@/hooks/use-async"
import { useTx } from "@/hooks/use-tx"
import { formatAmount } from "@/lib/amount"
import { formatDate, shorten } from "@/lib/format"
import { useWallet } from "@/wallet/wallet"
import { GrantRow } from "./grant-row"

export function ParticipantScreen() {
  const { wallet, error } = useWallet()
  return (
    <>
      <PageHeader title="Participant" />
      {wallet ? (
        <ParticipantView address={wallet.address} />
      ) : (
        <div className="grid gap-3">
          <GhostEmpty label="Connect a wallet to see your allocations and grants." rows={3} action={<ConnectWallet size="lg" />} />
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
        {allocations.data && allocations.data.length === 0 && <GhostEmpty label="No unclaimed allocations." rows={1} />}
        {allocations.data && allocations.data.length > 0 && (
          <ul className="divide-y rounded-lg border">
            {groupByCampaign(allocations.data).map((group) => (
              <AllocationGroup key={group.campaignId} group={group} participant={address} onClaimed={reloadAll} />
            ))}
          </ul>
        )}
      </Section>

      <Section id="grants" title="Grants">
        {grants.status === "error" && <ErrorState error={grants.error} onRetry={grants.reload} />}
        {grants.status === "loading" && !grants.data && <LoadingRows rows={2} height="h-40" label="Loading grants" />}
        {grants.data && grants.data.length === 0 && <GhostEmpty label="No grants yet." rows={2} />}
        {grants.data && grants.data.length > 0 && <GrantList grants={grants.data} onClaimed={grants.reload} />}
      </Section>
    </div>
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
  const tx = useTx<ClaimResult, [string, string]>(send, onClaimed)
  const first = group.items[0]
  const asset = first.rewardAsset
  const amount = (x: bigint) => formatAmount(x, asset.decimals, { maxFractionDigits: 2 })

  return (
    <li className="flex flex-wrap items-center justify-between gap-4 px-4 py-4">
      <div className="grid gap-2">
        <p className="text-2xl leading-none font-semibold tabular-nums">
          {amount(group.total)} <span className="text-base font-medium text-muted-foreground">{asset.ticker}</span>
        </p>
        <div className="flex flex-wrap items-center gap-1.5 text-xs">
          {group.items.map((a) => (
            <span key={a.epoch} className="rounded-md bg-muted px-1.5 py-0.5 tabular-nums" title={`Epoch ${a.epoch}`}>
              <span className="text-muted-foreground">Epoch {a.epoch}</span> {amount(a.amount)}
            </span>
          ))}
          <span className="font-mono text-muted-foreground">{shorten(group.campaignId, 8, 6)}</span>
        </div>
      </div>
      <div className="grid justify-items-start gap-1 sm:justify-items-end">
        <TxAction state={tx.state} size="lg" onClick={() => tx.run(group.campaignId, participant)} disabled={tx.state.status === "submitted"}>
          Claim
        </TxAction>
        <p className="text-xs text-muted-foreground tabular-nums">Until {formatDate(first.claimDeadline)}</p>
      </div>
    </li>
  )
}

function GrantList({ grants, onClaimed }: { grants: Grant[]; onClaimed: () => void }) {
  const client = useAccrue()
  const [active, setActive] = useState<string | null>(null)
  const send = useMemo(() => client.claimGrant.bind(client), [client])
  const tx = useTx<ClaimGrantResult, [string]>(send, onClaimed)

  return (
    <ul className="divide-y rounded-lg border">
      {grants.map((g) => (
        <GrantRow
          key={g.ref}
          grant={g}
          state={active === g.ref ? tx.state : { status: "idle" }}
          disabled={tx.pending}
          onClaim={() => {
            setActive(g.ref)
            tx.run(g.ref)
          }}
        />
      ))}
    </ul>
  )
}
