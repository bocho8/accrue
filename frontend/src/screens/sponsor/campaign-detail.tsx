import { useMemo, useState, type FormEvent } from "react"
import { ArrowLeft, Lock, Upload } from "lucide-react"
import type { Campaign, ClaimResult, CloseResult, TopUpResult, TxResult } from "@/accrue/client"
import { useAccrue } from "@/accrue/context"
import { FeeSummary, useFeeQuote } from "@/components/fee-summary"
import { FormField } from "@/components/form-field"
import { Section } from "@/components/page"
import { ErrorState, GhostEmpty, LoadingRows } from "@/components/states"
import { TxAction, TxIndicator } from "@/components/tx-action"
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import { Button, buttonVariants } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { useAsync } from "@/hooks/use-async"
import { useNow } from "@/hooks/use-now"
import { useTx } from "@/hooks/use-tx"
import { formatAmount, parseAmount } from "@/lib/amount"
import { formatDate, formatDuration, formatToken } from "@/lib/format"
import { href } from "@/router"
import { CampaignId, CampaignStatusBadge, campaignTitle } from "./campaign-parts"
import { DeadlineTimeline, EpochSteps, PoolBar } from "./campaign-viz"

/** Claims per transaction, until the devnet measurement gives the real cap. */
const CLAIM_BATCH_SIZE = 20

export function CampaignDetail({ id }: { id: string }) {
  const client = useAccrue()
  const campaign = useAsync(() => client.getCampaign(id), [client, id])

  return (
    <>
      <a href={href.sponsor} className="mb-4 inline-flex items-center gap-1.5 rounded-sm text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50">
        <ArrowLeft aria-hidden className="size-4" />
        Campaigns
      </a>
      {campaign.status === "error" && <ErrorState error={campaign.error} onRetry={campaign.reload} />}
      {campaign.status === "loading" && !campaign.data && <LoadingRows rows={4} height="h-24" label="Loading campaign" />}
      {campaign.status === "ready" && campaign.data === null && (
        <GhostEmpty
          label="No campaign with this ID."
          rows={1}
          action={<a className={buttonVariants({ variant: "outline" })} href={href.sponsor}>All campaigns</a>}
        />
      )}
      {campaign.data && <CampaignView campaign={campaign.data} reload={campaign.reload} />}
    </>
  )
}

function CampaignView({ campaign: c, reload }: { campaign: Campaign; reload: () => void }) {
  const now = useNow(60_000)
  const asset = c.rewardAsset
  return (
    <div className="grid gap-10">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="grid gap-1.5">
          <h1 className="text-2xl font-semibold tracking-tight">{campaignTitle(c)}</h1>
          <div className="flex flex-wrap items-center gap-2">
            <CampaignStatusBadge status={c.status} />
            <CampaignId id={c.id} />
          </div>
        </div>
        <div className="sm:text-right">
          <p className="text-xs text-muted-foreground">Reward pool</p>
          <p className="text-3xl leading-tight font-semibold tabular-nums">
            {formatAmount(c.pool, asset.decimals, { maxFractionDigits: 2 })} <span className="text-lg font-medium text-muted-foreground">{asset.ticker}</span>
          </p>
        </div>
      </header>

      <PoolBar campaign={c} />

      <div className="grid gap-x-12 gap-y-10 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="grid content-start gap-10">
          <EpochsSection campaign={c} onSubmitted={reload} />
          <ClaimsSection campaign={c} onSubmitted={reload} />
          <Section id="timeline" title="Claim deadline">
            <DeadlineTimeline campaign={c} now={now} />
            <ScheduleChips campaign={c} />
          </Section>
        </div>
        <div className="grid content-start gap-10 lg:border-l lg:pl-8">
          {c.status === "active" && <TopUpSection campaign={c} onSubmitted={reload} />}
          <CloseSection campaign={c} onSubmitted={reload} />
        </div>
      </div>
    </div>
  )
}

function ScheduleChips({ campaign: c }: { campaign: Campaign }) {
  const chips = [
    ["Cliff", formatDuration(c.vestCliffMs)],
    ["Vesting", formatDuration(c.vestDurationMs)],
    ["Recovery", `+${formatDuration(c.recoveryAfterMs)}`],
  ]
  return (
    <dl className="flex flex-wrap gap-2 text-xs">
      {chips.map(([k, v]) => (
        <div key={k} className="flex gap-1.5 rounded-md bg-muted px-2 py-1">
          <dt className="text-muted-foreground">{k}</dt>
          <dd className="font-medium tabular-nums">{c.vestCliffMs === 0 && k === "Cliff" ? "None" : v}</dd>
        </div>
      ))}
    </dl>
  )
}

function EpochsSection({ campaign: c, onSubmitted }: { campaign: Campaign; onSubmitted: () => void }) {
  const client = useAccrue()
  const send = useMemo(() => client.publishEpoch.bind(client), [client])
  const tx = useTx<TxResult, [string, number]>(send, onSubmitted)

  return (
    <Section id="epochs" title="Epochs">
      {c.epochs.length === 0 ? (
        <GhostEmpty label="No epochs yet." rows={1} />
      ) : (
        <EpochSteps
          campaign={c}
          action={(e) =>
            e.status === "ready" ? (
              <TxAction
                state={tx.state}
                size="sm"
                icon={<Upload aria-hidden />}
                className="justify-center"
                disabled={c.status !== "active"}
                onClick={() => tx.run(c.id, e.epoch)}
              >
                Publish
              </TxAction>
            ) : null
          }
        />
      )}
    </Section>
  )
}

function ClaimsSection({ campaign: c, onSubmitted }: { campaign: Campaign; onSubmitted: () => void }) {
  const client = useAccrue()
  const send = useMemo(() => (id: string) => client.claim(id), [client])
  const tx = useTx<ClaimResult, [string]>(send, onSubmitted)
  const batches = Math.ceil(c.unclaimedCount / CLAIM_BATCH_SIZE)

  return (
    <Section id="claims" title="Claims">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border px-4 py-4">
        <div className="grid gap-1">
          <p className="text-3xl leading-none font-semibold tabular-nums">{c.unclaimedCount}</p>
          <p className="text-xs text-muted-foreground">waiting</p>
        </div>
        <div aria-hidden className="flex flex-1 flex-wrap gap-1" title={`${batches} transactions of up to ${CLAIM_BATCH_SIZE}`}>
          {Array.from({ length: Math.min(batches, 12) }, (_, i) => (
            <span key={i} className={i === 0 ? "h-6 w-3 rounded-sm bg-primary/40" : "h-6 w-3 rounded-sm bg-foreground/10"} />
          ))}
        </div>
        <TxAction state={tx.state} onClick={() => tx.run(c.id)} disabled={c.status !== "active" || c.unclaimedCount === 0}>
          Run claims
        </TxAction>
      </div>
      <p className="sr-only">
        {c.unclaimedCount} allocations worth {formatToken(c.unclaimed, c.rewardAsset)} wait to be claimed, in {batches} transactions of up to {CLAIM_BATCH_SIZE}.
      </p>
    </Section>
  )
}

function TopUpSection({ campaign: c, onSubmitted }: { campaign: Campaign; onSubmitted: () => void }) {
  const client = useAccrue()
  const [amount, setAmount] = useState("")
  const [touched, setTouched] = useState(false)
  const parsed = amount === "" && !touched ? null : parseAmount(amount, c.rewardAsset.decimals)
  const value = parsed?.ok ? parsed.value : null
  const { quote, stale, error: quoteError } = useFeeQuote(value)
  const send = useMemo(() => client.topUp.bind(client), [client])
  const tx = useTx<TopUpResult, [string, bigint]>(send, () => {
    setAmount("")
    setTouched(false)
    onSubmitted()
  })
  const open = c.status === "active"

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    setTouched(true)
    if (value !== null && quote) tx.run(c.id, value)
  }

  return (
    <Section id="top-up" title="Top up">
      <form onSubmit={onSubmit} noValidate>
        <fieldset disabled={!open || tx.pending} className="grid gap-4 disabled:opacity-60">
          <legend className="sr-only">Top up the reward pool</legend>
          <FormField label="Amount" error={touched && parsed && !parsed.ok ? parsed.error : null}>
            {(ids) => (
              <div className="relative">
                <Input {...ids} inputMode="decimal" autoComplete="off" value={amount} onChange={(e) => setAmount(e.target.value)} onBlur={() => setTouched(true)} className="h-10 pr-16 text-lg tabular-nums md:text-lg" />
                <span aria-hidden className="pointer-events-none absolute inset-y-0 right-2.5 flex items-center text-sm text-muted-foreground">
                  {c.rewardAsset.ticker}
                </span>
              </div>
            )}
          </FormField>
          <FeeSummary asset={c.rewardAsset} quote={quote} stale={stale} error={quoteError} amountLabel="Added" />
          <TxAction state={tx.state} type="submit">
            Top up
          </TxAction>
        </fieldset>
      </form>
    </Section>
  )
}

function CloseSection({ campaign: c, onSubmitted }: { campaign: Campaign; onSubmitted: () => void }) {
  const client = useAccrue()
  const [confirming, setConfirming] = useState(false)
  const send = useMemo(() => client.closeCampaign.bind(client), [client])
  const tx = useTx<CloseResult, [string]>(send, onSubmitted)
  const locked = c.status === "active"

  if (c.status === "closed") {
    return (
      <Section id="close" title="Close">
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Lock aria-hidden className="size-4" /> Closed
        </p>
      </Section>
    )
  }

  return (
    <Section id="close" title="Close">
      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <div className="flex flex-wrap items-center gap-2">
          <AlertDialogTrigger render={<Button variant="outline" disabled={locked || tx.pending || tx.state.status === "submitted"} />}>
            {locked && <Lock aria-hidden />}
            Close campaign
          </AlertDialogTrigger>
          {locked && <span className="text-xs text-muted-foreground tabular-nums">After {formatDate(c.claimDeadline)}</span>}
          <TxIndicator state={tx.state} spinner />
        </div>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Close campaign?</AlertDialogTitle>
            <AlertDialogDescription>
              {formatToken(c.pool, c.rewardAsset)} returns to your wallet. Grants keep vesting.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep open</AlertDialogCancel>
            <Button
              variant="destructive"
              onClick={() => {
                setConfirming(false)
                tx.run(c.id)
              }}
            >
              Sign and close
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Section>
  )
}
