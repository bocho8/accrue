import { useMemo, useState, type FormEvent } from "react"
import { ArrowLeft, ChartColumn, Lock, Undo2, Upload } from "lucide-react"
import { CLAIM_BATCH_SIZE, type Campaign, type ClaimResult, type CloseResult, type RecoverableGrant, type RecoverGrantResult, type TopUpResult, type TxResult } from "@/accrue/client"
import { useAccrue } from "@/accrue/context"
import { AmountInput } from "@/components/amount-input"
import { FeeSummary, useFeeQuote } from "@/components/fee-summary"
import { FormField } from "@/components/form-field"
import { PageHeader, Section } from "@/components/page"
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
import { useAsync } from "@/hooks/use-async"
import { useTitle } from "@/hooks/use-title"
import { useNow } from "@/hooks/use-now"
import { useTx } from "@/hooks/use-tx"
import { formatAmount, parseAmount } from "@/lib/amount"
import { formatCount, formatDate, formatToken, plural, shorten } from "@/lib/format"
import { cn } from "@/lib/utils"
import { href } from "@/router"
import { CampaignId, CampaignStatusBadge, ScheduleChips, campaignTitle } from "./campaign-parts"
import { DeadlineTimeline, EpochSteps, PoolBar, publishCutoff } from "./campaign-viz"

export function CampaignDetail({ id }: { id: string }) {
  const client = useAccrue()
  const campaign = useAsync(() => client.getCampaign(id), [client, id])
  useTitle(campaign.data ? campaignTitle(campaign.data) : campaign.status === "ready" ? "Campaign not found" : "Campaign")

  return (
    <>
      <a href={href.sponsor} className="mb-4 inline-flex items-center gap-1.5 rounded-sm text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50">
        <ArrowLeft aria-hidden className="size-4" />
        Campaigns
      </a>
      {!campaign.data && campaign.status !== "ready" && <h1 className="sr-only">Campaign</h1>}
      {campaign.status === "error" && <ErrorState error={campaign.error} onRetry={campaign.reload} />}
      {campaign.status === "loading" && !campaign.data && <LoadingRows rows={4} height="h-24" label="Loading campaign" />}
      {campaign.status === "ready" && campaign.data === null && (
        <>
          <PageHeader title="Campaign not found" meta={<CampaignId id={id} />} />
          <GhostEmpty
            label="No campaign with this ID."
            action={<a className={buttonVariants({ variant: "outline" })} href={href.sponsor}>All campaigns</a>}
          />
        </>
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
        <div className="grid min-w-0 gap-2">
          <h1 tabIndex={-1} className="text-2xl font-semibold tracking-tight outline-none [overflow-wrap:anywhere]">{campaignTitle(c)}</h1>
          <div className="flex flex-wrap items-center gap-2">
            <CampaignStatusBadge status={c.status} />
            <CampaignId id={c.id} />
            <a href={href.report(c.id)} className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "text-muted-foreground")}>
              <ChartColumn aria-hidden />
              Public report
            </a>
          </div>
          <ScheduleChips campaign={c} />
        </div>
        <div className="min-w-0 sm:text-right">
          <p className="text-xs text-muted-foreground">Remaining</p>
          <p className="text-3xl leading-tight font-semibold tabular-nums [overflow-wrap:anywhere]">
            {formatAmount(c.pool, asset.decimals, { maxFractionDigits: 2 })} <span className="text-lg font-medium text-muted-foreground">{asset.ticker}</span>
          </p>
        </div>
      </header>

      <PoolBar campaign={c} />

      <div className="grid gap-x-12 gap-y-10 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <div className="grid min-w-0 content-start gap-10">
          <EpochsSection campaign={c} now={now} onSubmitted={reload} />
          {c.status === "active" && <ClaimsSection campaign={c} onSubmitted={reload} />}
          <Section id="timeline" title="Claim deadline">
            <DeadlineTimeline campaign={c} now={now} />
          </Section>
        </div>
        <div className="grid min-w-0 content-start gap-10 lg:border-l lg:pl-8">
          {c.status === "active" && <TopUpSection campaign={c} onSubmitted={reload} />}
          <CloseSection campaign={c} onSubmitted={reload} />
          {c.status !== "active" && <RecoverySection campaign={c} now={now} onSubmitted={reload} />}
        </div>
      </div>
    </div>
  )
}

function EpochsSection({ campaign: c, now, onSubmitted }: { campaign: Campaign; now: number; onSubmitted: () => void }) {
  const client = useAccrue()
  const send = useMemo(() => client.publishEpoch.bind(client), [client])
  const tx = useTx<TxResult, [string, number]>(`publish:${c.id}`, send, {
    label: (_id, epoch) => `Publish epoch ${epoch}`,
    onSubmitted,
  })
  const windowClosed = now >= publishCutoff(c)

  return (
    <Section id="epochs" title="Epochs">
      {c.epochs.length === 0 ? (
        <GhostEmpty label="No epochs yet." />
      ) : (
        <EpochSteps
          campaign={c}
          action={(e) => {
            if (e.status === "ready") {
              const blocked = c.status !== "active" || windowClosed
              return (
                <TxAction
                  state={tx.args[1] === e.epoch ? tx.state : { status: "idle" }}
                  size="sm"
                  icon={blocked ? <Lock aria-hidden /> : <Upload aria-hidden />}
                  className="justify-center"
                  disabled={blocked || tx.pending}
                  title={blocked ? `Publishing closed on ${formatDate(publishCutoff(c))}` : undefined}
                  onClick={() => tx.run(c.id, e.epoch)}
                >
                  Publish
                </TxAction>
              )
            }
            // The publish result stays next to the step it published.
            if (e.status === "published" && tx.state.status === "submitted" && tx.args[1] === e.epoch) {
              return (
                <span className="flex justify-center">
                  <TxIndicator state={tx.state} />
                </span>
              )
            }
            return null
          }}
        />
      )}
    </Section>
  )
}

function ClaimsSection({ campaign: c, onSubmitted }: { campaign: Campaign; onSubmitted: () => void }) {
  const client = useAccrue()
  const send = useMemo(() => (id: string) => client.claim(id), [client])
  const tx = useTx<ClaimResult, [string]>(`claims:${c.id}`, send, { label: "Run claims", onSubmitted })
  const batches = Math.ceil(c.unclaimedCount / CLAIM_BATCH_SIZE)
  const ran = tx.state.status === "submitted" ? tx.state.result : null
  const ranBatches = ran ? Math.ceil(ran.claimedCount / CLAIM_BATCH_SIZE) : 0
  const shown = Math.min(batches, 12)

  return (
    <Section id="claims" title="Claims">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
        <div className="flex items-end gap-5">
          <div className="grid gap-1">
            <p className="flex items-baseline gap-2">
              <span className="text-3xl leading-none font-semibold tabular-nums">{formatCount(c.unclaimedCount)}</span>
              {ran && <span className="text-sm font-medium text-primary tabular-nums">−{formatCount(ran.claimedCount)}</span>}
            </p>
            <p className="text-xs text-muted-foreground">waiting</p>
          </div>
          <div className="grid gap-1">
            {/* One pill per claim transaction: solid for the ones just run, light for the ones left. */}
            <div aria-hidden className="flex flex-wrap gap-1">
              {Array.from({ length: ranBatches }, (_, i) => (
                <span key={`ran-${i}`} className="h-6 w-3 rounded-sm bg-primary" />
              ))}
              {Array.from({ length: shown }, (_, i) => (
                <span key={i} className="h-6 w-3 rounded-sm bg-primary/60 ring-1 ring-foreground/20" />
              ))}
              {batches > shown && <span className="self-end text-xs text-muted-foreground">+{formatCount(batches - shown)}</span>}
            </div>
            <p className="text-xs text-muted-foreground tabular-nums">{CLAIM_BATCH_SIZE} per tx</p>
          </div>
        </div>
        <TxAction state={tx.state} onClick={() => tx.run(c.id)} disabled={c.unclaimedCount === 0 || tx.pending}>
          Run claims
        </TxAction>
      </div>
      <p className="sr-only">
        {plural(c.unclaimedCount, "allocation", "allocations")} worth {formatToken(c.unclaimed, c.rewardAsset)} wait to be claimed, in{" "}
        {plural(batches, "transaction", "transactions")} of up to {CLAIM_BATCH_SIZE}.
        {ran && ` The last run claimed ${plural(ran.claimedCount, "allocation", "allocations")}.`}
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
  const tx = useTx<TopUpResult, [string, bigint]>(`topup:${c.id}`, send, {
    label: "Top up",
    onSubmitted: () => {
      setAmount("")
      setTouched(false)
      onSubmitted()
    },
  })

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    setTouched(true)
    if (value !== null && quote && !tx.pending) tx.run(c.id, value)
  }

  return (
    <Section id="top-up" title="Top up">
      <form onSubmit={onSubmit} noValidate aria-busy={tx.pending || undefined}>
        {/* Fields go read-only while the wallet signs, so focus stays where it was. */}
        <fieldset className="grid min-w-0 gap-4">
          <legend className="sr-only">Top up the reward pool</legend>
          <FormField label="Amount" error={touched && parsed && !parsed.ok ? parsed.error : null}>
            {(ids) => (
              <AmountInput {...ids} ticker={c.rewardAsset.ticker} readOnly={tx.pending} value={amount} onChange={(e) => setAmount(e.target.value)} onBlur={() => setTouched(true)} />
            )}
          </FormField>
          <FeeSummary asset={c.rewardAsset} quote={quote} stale={stale} error={quoteError} amountLabel="Added" />
          <TxAction state={tx.state} type="submit" variant={value !== null && value > 0n ? "default" : "outline"} className="[&>button]:w-full" disabled={tx.pending}>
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
  const tx = useTx<CloseResult, [string]>(`close:${c.id}`, send, { label: "Close campaign", onSubmitted })
  const locked = c.status === "active"

  if (c.status === "closed") {
    return (
      <Section id="close" title="Close">
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Lock aria-hidden className="size-4" /> Closed
          <TxIndicator state={tx.state} />
        </p>
      </Section>
    )
  }

  return (
    <Section id="close" title="Close">
      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <div className="flex flex-wrap items-center gap-2">
          <AlertDialogTrigger
            render={<Button variant={locked ? "outline" : "default"} disabled={locked || tx.pending || tx.state.status === "submitted"} focusableWhenDisabled aria-busy={tx.pending || undefined} />}
          >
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
              variant="danger"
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

/** After the claim deadline: grants that still hold funds, each recoverable once its recovery time passes. */
function RecoverySection({ campaign: c, now, onSubmitted }: { campaign: Campaign; now: number; onSubmitted: () => void }) {
  const client = useAccrue()
  const grants = useAsync(() => client.listRecoverableGrants(c.id), [client, c.id])
  const reload = () => {
    grants.reload()
    onSubmitted()
  }

  return (
    <Section id="recovery" title="Recovery">
      {grants.status === "error" && <ErrorState error={grants.error} onRetry={grants.reload} />}
      {grants.status === "loading" && !grants.data && <LoadingRows rows={2} height="h-12" label="Loading grants to recover" />}
      {grants.data && grants.data.length === 0 && <p className="text-sm text-muted-foreground">No grant holds funds.</p>}
      {grants.data && grants.data.length > 0 && (
        <ul className="grid gap-1">
          {grants.data.map((g) => (
            <RecoverRow key={g.ref} grant={g} now={now} onSubmitted={reload} />
          ))}
        </ul>
      )}
    </Section>
  )
}

function RecoverRow({ grant: g, now, onSubmitted }: { grant: RecoverableGrant; now: number; onSubmitted: () => void }) {
  const client = useAccrue()
  const send = useMemo(() => client.recoverGrant.bind(client), [client])
  const tx = useTx<RecoverGrantResult, [string]>(`recover:${g.ref}`, send, { label: "Recover grant", onSubmitted })
  const ready = now >= g.recoveryTime
  const amount = formatAmount(g.remaining, g.rewardAsset.decimals, { maxFractionDigits: 2 })

  return (
    <li className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 py-1.5">
      <span className="grid min-w-0">
        <span className="font-semibold tabular-nums">
          {amount} <span className="text-sm font-medium text-muted-foreground">{g.rewardAsset.ticker}</span>
        </span>
        <span className="truncate font-mono text-xs text-muted-foreground" title={g.participant}>
          {shorten(g.participant, 10, 4)}
        </span>
      </span>
      {ready ? (
        <TxAction state={tx.state} size="sm" variant="outline" icon={<Undo2 aria-hidden />} disabled={tx.pending} onClick={() => tx.run(g.ref)}>
          Recover
        </TxAction>
      ) : (
        <span className="inline-flex items-center gap-1 text-xs text-muted-foreground tabular-nums">
          <Lock aria-hidden className="size-3.5" />
          <span className="sr-only">Recoverable from</span>
          {formatDate(g.recoveryTime)}
        </span>
      )}
    </li>
  )
}
