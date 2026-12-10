import { useMemo, useState, type FormEvent } from "react"
import { ArrowLeft, ArrowRight, Wallet } from "lucide-react"
import type { CreateCampaignResult, FundingAsset } from "@/accrue/client"
import { useAccrue } from "@/accrue/context"
import { ConnectWallet } from "@/components/connect-wallet"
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
import { useTx } from "@/hooks/use-tx"
import { parseAmount } from "@/lib/amount"
import { DAY, formatToken } from "@/lib/format"
import { href } from "@/router"
import { useWallet } from "@/wallet/wallet"

export function CreateCampaign() {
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
  const [touched, setTouched] = useState<Record<string, boolean>>({})
  const [submitAttempted, setSubmitAttempted] = useState(false)

  const selected = assets.find((a) => keyOf(a) === assetKey) ?? null
  const parsedPool = selected ? parseAmount(pool, selected.asset.decimals) : null
  const poolValue = parsedPool?.ok ? parsedPool.value : null
  const { quote, stale, error: quoteError } = useFeeQuote(poolValue)

  const cliffDays = parseDays(cliff, { allowZero: true })
  const durationDays = parseDays(duration, { allowZero: false })
  const recoveryDays = parseDays(recovery, { allowZero: true })
  // The date input gives a calendar day. The deadline is the end of that day in UTC.
  const deadlineMs = deadline ? Date.parse(`${deadline}T23:59:59Z`) : NaN

  const errors = {
    asset: selected ? null : "Choose the reward asset.",
    pool: !parsedPool ? null : !parsedPool.ok ? parsedPool.error : quote && selected && quote.total > selected.balance ? `Your wallet holds ${formatToken(selected.balance, selected.asset)}, less than the total with the protocol fee.` : null,
    cliff: typeof cliffDays === "string" ? cliffDays : null,
    duration: typeof durationDays === "string" ? durationDays : null,
    recovery: typeof recoveryDays === "string" ? recoveryDays : null,
    deadline: Number.isNaN(deadlineMs) ? "Choose a date." : deadlineMs <= Date.now() ? "The claim deadline must be in the future." : null,
  }
  const show = (field: keyof typeof errors) => (touched[field] || submitAttempted ? errors[field] : null)
  const valid = Object.values(errors).every((e) => e === null) && poolValue !== null && quote !== null

  const send = useMemo(() => client.createCampaign.bind(client), [client])
  const tx = useTx<CreateCampaignResult, Parameters<typeof send>>(send)

  function onSubmit(e: FormEvent) {
    e.preventDefault()
    setSubmitAttempted(true)
    if (!valid || !selected || poolValue === null) return
    tx.run({
      rewardAsset: selected.asset,
      poolAmount: poolValue,
      vestCliffMs: (cliffDays as number) * DAY,
      vestDurationMs: (durationDays as number) * DAY,
      recoveryAfterMs: (recoveryDays as number) * DAY,
      claimDeadline: deadlineMs,
    })
  }

  const blur = (field: string) => () => setTouched((t) => ({ ...t, [field]: true }))
  const locked = tx.pending || tx.state.status === "submitted"

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-12">
      <fieldset disabled={locked} className="grid content-start gap-6">
        <legend className="sr-only">Campaign settings</legend>
        <div className="grid gap-6 sm:grid-cols-2">
          <div className="grid gap-2">
            <Select value={assetKey} onValueChange={(v) => setAssetKey(String(v ?? ""))} disabled={locked}>
              <SelectFieldLabel>Asset</SelectFieldLabel>
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Choose an asset" />
              </SelectTrigger>
              <SelectContent>
                {assets.map((a) => (
                  <SelectItem key={keyOf(a)} value={keyOf(a)}>
                    {a.asset.ticker}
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
              <div className="relative">
                <Input
                  {...ids}
                  inputMode="decimal"
                  autoComplete="off"
                  placeholder="250,000"
                  value={pool}
                  onChange={(e) => setPool(e.target.value)}
                  onBlur={blur("pool")}
                  className="h-10 pr-16 text-lg tabular-nums md:text-lg"
                />
                <span aria-hidden className="pointer-events-none absolute inset-y-0 right-2.5 flex items-center text-sm text-muted-foreground">
                  {selected?.asset.ticker}
                </span>
              </div>
            )}
          </FormField>
        </div>

        <fieldset className="grid gap-4">
          <legend className="mb-1 text-base font-semibold">Grant schedule</legend>
          <div className="grid grid-cols-3 gap-3 sm:gap-6">
            <DaysField label="Cliff" value={cliff} onChange={setCliff} onBlur={blur("cliff")} error={show("cliff")} />
            <DaysField label="Vesting" value={duration} onChange={setDuration} onBlur={blur("duration")} error={show("duration")} />
            <DaysField label="Recovery" value={recovery} onChange={setRecovery} onBlur={blur("recovery")} error={show("recovery")} />
          </div>
          <SchedulePreview
            cliff={typeof cliffDays === "number" ? cliffDays : 0}
            duration={typeof durationDays === "number" ? durationDays : 0}
            recovery={typeof recoveryDays === "number" ? recoveryDays : 0}
          />
        </fieldset>

        <div className="sm:max-w-[calc(50%-0.75rem)]">
          <FormField label="Claim deadline" hint="End of day, UTC" error={show("deadline")}>
            {(ids) => (
              <Input {...ids} type="date" value={deadline} min={toDateInput(Date.now() + DAY)} onChange={(e) => setDeadline(e.target.value)} onBlur={blur("deadline")} className="tabular-nums" />
            )}
          </FormField>
        </div>
      </fieldset>

      <aside aria-label="Cost" className="grid content-start gap-4 lg:border-l lg:pl-8">
        <h2 className="text-base font-semibold">You pay</h2>
        {selected && <FeeSummary asset={selected.asset} quote={quote} stale={stale} error={quoteError} />}
        {canSign ? (
          <TxAction state={tx.state} type="submit" size="lg" className="[&>button]:flex-1" disabled={locked} aria-disabled={!valid || undefined}>
            Sign and create
          </TxAction>
        ) : (
          <ConnectWallet size="lg" />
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

function DaysField(props: { label: string; value: string; onChange: (v: string) => void; onBlur: () => void; error: string | null }) {
  return (
    <FormField label={props.label} error={props.error}>
      {(ids) => (
        <div className="relative">
          <Input {...ids} type="number" min={0} step="any" inputMode="decimal" value={props.value} onChange={(e) => props.onChange(e.target.value)} onBlur={props.onBlur} className="pr-9 tabular-nums" />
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
