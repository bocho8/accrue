import { useEffect, useMemo, useState, type FormEvent } from "react"
import { ArrowLeft, ArrowRight, Wallet } from "lucide-react"
import type { CreateCampaignResult, FundingAsset } from "@/accrue/client"
import { useAccrue } from "@/accrue/context"
import { ConnectWallet } from "@/components/connect-wallet"
import { AmountInput } from "@/components/amount-input"
import { FeeSummary, useFeeQuote } from "@/components/fee-summary"
import { FormField } from "@/components/form-field"
import { PageHeader } from "@/components/page"
import { ErrorState, LoadingRows } from "@/components/states"
import { TxAction } from "@/components/tx-action"
import { SchedulePreview } from "@/components/viz/schedule-preview"
import { buttonVariants } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  Select,
  SelectContent,
  SelectFieldLabel,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { useAsync } from "@/hooks/use-async"
import { useTitle } from "@/hooks/use-title"
import { useTx } from "@/hooks/use-tx"
import { parseAmount } from "@/lib/amount"
import { DAY, assetName, formatDateTime, formatToken } from "@/lib/format"
import { href } from "@/router"
import { useWallet } from "@/wallet/wallet"

export function CreateCampaign() {
  useTitle("New campaign")
  const client = useAccrue()
  const { wallet } = useWallet()
  // Funding assets come from the sponsor's wallet. The mock returns demo
  // assets for any owner, so the form also works before a wallet connects.
  const owner = wallet?.address ?? ""
  const assets = useAsync(() => client.listFundingAssets(owner), [client, owner])

  return (
    <>
      <a href={href.sponsor} className="mb-4 inline-flex items-center gap-1.5 rounded-sm text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50">
        <ArrowLeft aria-hidden className="size-4" />
        Campaigns
      </a>
      <PageHeader title="New campaign" />
      {assets.status === "error" && <ErrorState error={assets.error} onRetry={assets.reload} />}
      {assets.status === "loading" && !assets.data && <LoadingRows rows={4} label="Loading wallet assets" />}
      {assets.data && <CreateCampaignForm assets={assets.data} canSign={wallet !== null} />}
    </>
  )
}

function toDateInput(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10)
}

function parseDays(value: string, { allowZero }: { allowZero: boolean }): number | string {
  if (value.trim() === "") return "Enter a number of days."
  const n = Number(value)
  if (!Number.isFinite(n) || n < 0) return "Enter a number of days."
  if (!allowZero && n === 0) return "Use at least 1 day."
  return n
}

export function CreateCampaignForm({ assets, canSign }: { assets: FundingAsset[]; canSign: boolean }) {
  const client = useAccrue()
  const [assetKey, setAssetKey] = useState(() => (assets[0] ? keyOf(assets[0]) : ""))
  const [pool, setPool] = useState("")
  const [cliff, setCliff] = useState("7")
  const [duration, setDuration] = useState("90")
  const [recovery, setRecovery] = useState("30")
  const [deadline, setDeadline] = useState(() => toDateInput(Date.now() + 90 * DAY))
  const [claimWindow, setClaimWindow] = useState("14")
  const [touched, setTouched] = useState<Record<string, boolean>>({})
  const [submitAttempted, setSubmitAttempted] = useState(false)

  const selected = assets.find((a) => keyOf(a) === assetKey) ?? null
  const parsedPool = selected ? parseAmount(pool, selected.asset.decimals) : null
  const poolValue = parsedPool?.ok ? parsedPool.value : null
  const { quote, stale, error: quoteError } = useFeeQuote(poolValue)

  const cliffDays = parseDays(cliff, { allowZero: true })
  const durationDays = parseDays(duration, { allowZero: false })
  const recoveryDays = parseDays(recovery, { allowZero: true })
  const windowDays = parseDays(claimWindow, { allowZero: true })
  // The date input gives a calendar day. The deadline is the end of that day in UTC.
  const deadlineMs = deadline ? Date.parse(`${deadline}T23:59:59Z`) : NaN

  const errors = {
    asset: selected ? null : "Choose the reward asset.",
    pool: !parsedPool ? null : !parsedPool.ok ? parsedPool.error : quote && selected && quote.total > selected.balance ? `Your wallet holds ${formatToken(selected.balance, selected.asset)}, less than the total with the protocol fee.` : null,
    cliff: typeof cliffDays === "string" ? cliffDays : null,
    duration: typeof durationDays === "string" ? durationDays : null,
    recovery: typeof recoveryDays === "string" ? recoveryDays : null,
    deadline: Number.isNaN(deadlineMs) ? "Choose a date." : deadlineMs <= Date.now() ? "The claim deadline must be in the future." : null,
    claimWindow:
      typeof windowDays === "string"
        ? windowDays
        : !Number.isNaN(deadlineMs) && deadlineMs - windowDays * DAY <= Date.now()
          ? "The claim window must end before the claim deadline."
          : null,
  }
  const show = (field: keyof typeof errors) => (touched[field] || submitAttempted ? errors[field] : null)
  const valid = Object.values(errors).every((e) => e === null) && poolValue !== null && quote !== null

  const send = useMemo(() => client.createCampaign.bind(client), [client])
  const tx = useTx<CreateCampaignResult, Parameters<typeof send>>("create", send, {
    label: "Create campaign",
  })
  // A finished create from an earlier visit shouldn't lock this new form.
  const { reset } = tx
  useEffect(() => {
    if (tx.state.status !== "pending") reset()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    setSubmitAttempted(true)
    if (!valid || !selected || poolValue === null || locked) return
    tx.run({
      rewardAsset: selected.asset,
      poolAmount: poolValue,
      vestCliffMs: (cliffDays as number) * DAY,
      vestDurationMs: (durationDays as number) * DAY,
      recoveryAfterMs: (recoveryDays as number) * DAY,
      claimDeadline: deadlineMs,
      minClaimWindowMs: (windowDays as number) * DAY,
    })
  }

  const blur = (field: string) => () => setTouched((t) => ({ ...t, [field]: true }))
  const locked = tx.pending || tx.state.status === "submitted"

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-12">
      {/* Fields go read-only while the wallet signs, so focus stays where it was. */}
      <fieldset className="grid min-w-0 content-start gap-6">
        <legend className="sr-only">Campaign settings</legend>
        <div className="grid gap-6 sm:grid-cols-2">
          <div className="grid gap-2">
            <Select value={assetKey} onValueChange={(v) => setAssetKey(String(v ?? ""))} readOnly={locked}>
              <SelectFieldLabel>Asset</SelectFieldLabel>
              <SelectTrigger className="w-full min-w-0 data-[size=default]:h-10">
                <SelectValue placeholder="Choose an asset" />
              </SelectTrigger>
              <SelectContent>
                {assets.map((a) => (
                  <SelectItem key={keyOf(a)} value={keyOf(a)}>
                    <span className="truncate">{a.asset.kind === "ada" ? "₳ ADA" : assetName(a.asset)}</span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="flex items-center gap-1.5 text-sm text-muted-foreground tabular-nums">
              <Wallet aria-hidden className="size-3.5" />
              <span className="sr-only">Wallet balance:</span>
              {selected ? formatToken(selected.balance, selected.asset) : "None"}
            </p>
          </div>
          <FormField label="Reward pool" error={show("pool")}>
            {(ids) => (
              <AmountInput {...ids} ticker={selected?.asset.ticker} placeholder="250,000" readOnly={locked} value={pool} onChange={(e) => setPool(e.target.value)} onBlur={blur("pool")} />
            )}
          </FormField>
        </div>

        <fieldset className="grid min-w-0 gap-4">
          <legend className="mb-1 text-base font-semibold">Grant schedule</legend>
          <div className="grid grid-cols-3 gap-3 sm:gap-6">
            <DaysField label="Cliff" readOnly={locked} value={cliff} onChange={setCliff} onBlur={blur("cliff")} error={show("cliff")} />
            <DaysField label="Vesting" readOnly={locked} value={duration} onChange={setDuration} onBlur={blur("duration")} error={show("duration")} />
            <DaysField label="Recovery" readOnly={locked} value={recovery} onChange={setRecovery} onBlur={blur("recovery")} error={show("recovery")} />
          </div>
          <SchedulePreview
            cliff={typeof cliffDays === "number" ? cliffDays : 0}
            duration={typeof durationDays === "number" ? durationDays : 0}
            recovery={typeof recoveryDays === "number" ? recoveryDays : 0}
          />
        </fieldset>

        <div className="grid gap-6 sm:grid-cols-2">
          <FormField label="Claim deadline" error={show("deadline")} hint={Number.isNaN(deadlineMs) ? "End of day, UTC" : formatDateTime(deadlineMs)}>
            {(ids) => (
              <Input {...ids} type="date" readOnly={locked} value={deadline} min={toDateInput(Date.now() + DAY)} onChange={(e) => setDeadline(e.target.value)} onBlur={blur("deadline")} className="h-10 tabular-nums" />
            )}
          </FormField>
          <DaysField label="Claim window" hint="Final days with no publishing" readOnly={locked} value={claimWindow} onChange={setClaimWindow} onBlur={blur("claimWindow")} error={show("claimWindow")} />
        </div>
      </fieldset>

      <aside aria-label="Cost" className="grid content-start gap-4 lg:border-l lg:pl-8">
        <h2 className="text-base font-semibold">You pay</h2>
        {selected && <FeeSummary asset={selected.asset} quote={quote} stale={stale} error={quoteError} />}
        {canSign ? (
          <TxAction state={tx.state} type="submit" className="[&>button]:flex-1" disabled={locked}>
            Sign and create
          </TxAction>
        ) : (
          <ConnectWallet />
        )}
        {tx.state.status === "submitted" && (
          <a className={buttonVariants({ variant: "outline", size: "lg" })} href={href.campaign(tx.state.result.campaignId)}>
            Open campaign
            <ArrowRight aria-hidden />
          </a>
        )}
      </aside>
    </form>
  )
}

function DaysField(props: { label: string; hint?: string; value: string; readOnly?: boolean; onChange: (v: string) => void; onBlur: () => void; error: string | null }) {
  return (
    <FormField label={props.label} hint={props.hint} error={props.error}>
      {(ids) => (
        <div className="relative">
          <Input {...ids} type="number" min={0} step="any" inputMode="decimal" readOnly={props.readOnly} value={props.value} onChange={(e) => props.onChange(e.target.value)} onBlur={props.onBlur} className="h-10 pr-9 tabular-nums" />
          <span aria-hidden className="pointer-events-none absolute inset-y-0 right-2.5 flex items-center text-sm text-muted-foreground">
            d
          </span>
        </div>
      )}
    </FormField>
  )
}

function keyOf(a: FundingAsset): string {
  return `${a.asset.policyId}.${a.asset.assetName}`
}
