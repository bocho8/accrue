import { useCallback, useRef, useState } from "react"
import { CircleAlert, HandCoins, Download, Globe, LoaderCircle, Shield, ShieldCheck, ShieldX, Upload } from "lucide-react"
import { blake2b } from "@noble/hashes/blake2.js"
import { bytesToHex } from "@noble/hashes/utils.js"
import type { Campaign, CampaignReport, Epoch, EpochState, ShardTx } from "@/accrue/client"
import { useAccrue } from "@/accrue/context"
import { CopyButton } from "@/components/copy-button"
import { PageHeader, Section } from "@/components/page"
import { ErrorState, GhostEmpty, LoadingRows } from "@/components/states"
import { Button, buttonVariants } from "@/components/ui/button"
import { ColumnChart, type Column } from "@/components/viz/column-chart"
import { Legend, StackedBar, share } from "@/components/viz/bar"
import { txUrl } from "@/config"
import { useAsync } from "@/hooks/use-async"
import { useTitle } from "@/hooks/use-title"
import { formatAmount } from "@/lib/amount"
import { formatCount, formatDate, formatToken, plural, shorten } from "@/lib/format"
import { cn } from "@/lib/utils"
import { CampaignId, CampaignStatusBadge, ScheduleChips, campaignTitle } from "@/screens/sponsor/campaign-parts"

/** Public campaign report: no wallet, every figure from chain data and the published allocation files. */
export function CampaignReportScreen({ id }: { id: string }) {
  const client = useAccrue()
  const report = useAsync(() => client.getCampaignReport(id), [client, id])
  useTitle(report.data ? `${campaignTitle(report.data.campaign)} report` : report.status === "ready" ? "Campaign not found" : "Campaign report")

  if (report.data) return <ReportView report={report.data} />
  return (
    <>
      <PageHeader title={report.status === "ready" ? "Campaign not found" : "Campaign report"} meta={<CampaignId id={id} />} />
      {report.status === "error" && <ErrorState error={report.error} onRetry={report.reload} />}
      {report.status === "loading" && <LoadingRows rows={3} height="h-40" label="Loading campaign report" />}
      {report.status === "ready" && <GhostEmpty label="No campaign with this ID" />}
    </>
  )
}

function ReportView({ report }: { report: CampaignReport }) {
  const c = report.campaign
  const verify = useVerify(c)
  return (
    <>
      <PageHeader
        title={`${campaignTitle(c)} report`}
        meta={
          <div className="flex flex-wrap items-center gap-2">
            <CampaignStatusBadge status={c.status} />
            <CampaignId id={c.id} />
            <span className="text-xs text-muted-foreground tabular-nums">Deadline {formatDate(c.claimDeadline)}</span>
          </div>
        }
      />
      <div className="grid gap-12">
        <CapabilityStrip campaign={c} txs={report.shardTxs} verify={verify} />
        <FundingSection campaign={c} />
        <LifecycleSection campaign={c} byEpoch={report.byEpoch} />
        <ActivitySection campaign={c} unit={report.activityUnit} />
        <VerifySection campaign={c} verify={verify} />
      </div>
    </>
  )
}

/** Epochs whose allocation root is on chain. Only these have a file anyone can check. */
function publishedFiles(c: Campaign): Epoch[] {
  return c.epochs.filter((e) => e.status === "published" && e.allocationsHash && e.allocationsUrl)
}

type Verdict =
  | { status: "idle" }
  | { status: "checking" }
  | { status: "match" }
  | { status: "mismatch"; got: string }
  | { status: "error"; error: string; url: string }

/** Verify state for every published file, shared by the accounting cell and the file rows. */
function useVerify(c: Campaign) {
  const client = useAccrue()
  const files = publishedFiles(c)
  const [verdicts, setVerdicts] = useState<Record<number, Verdict>>({})
  const [announcement, setAnnouncement] = useState("")
  const running = useRef(false)

  const verify = useCallback(
    async (e: Epoch) => {
      if (!e.allocationsUrl || !e.allocationsHash) return
      const set = (v: Verdict) => setVerdicts((all) => ({ ...all, [e.epoch]: v }))
      set({ status: "checking" })
      try {
        const bytes = await client.fetchAllocationFile(e.allocationsUrl)
        const got = bytesToHex(blake2b(bytes, { dkLen: 32 }))
        const ok = got === e.allocationsHash
        set(ok ? { status: "match" } : { status: "mismatch", got })
        setAnnouncement(`Epoch ${e.epoch}: ${ok ? "match" : "mismatch"}`)
      } catch (err) {
        set({ status: "error", error: err instanceof Error ? err.message : String(err), url: e.allocationsUrl })
        setAnnouncement(`Epoch ${e.epoch}: couldn't download the file`)
      }
    },
    [client]
  )

  const verifyAll = useCallback(async () => {
    if (running.current) return
    running.current = true
    // One at a time, so the shield fills row by row.
    for (const e of files) if (verdicts[e.epoch]?.status !== "match") await verify(e)
    running.current = false
  }, [files, verdicts, verify])

  const matched = files.filter((e) => verdicts[e.epoch]?.status === "match").length
  const checking = files.some((e) => verdicts[e.epoch]?.status === "checking")
  return { files, verdicts, verify, verifyAll, matched, checking, announcement }
}

type VerifyState = ReturnType<typeof useVerify>

const MAX_TX_ICONS = 12

/**
 * The four AlphaGrowth E1 capabilities this campaign shows, each as a small
 * picture: the schedule on chain, the shard-token transactions, the files
 * that match, and a page that needs no wallet.
 */
function CapabilityStrip({ campaign: c, txs, verify }: { campaign: Campaign; txs: ShardTx[]; verify: VerifyState }) {
  const total = verify.files.length
  const shown = txs.slice(0, MAX_TX_ICONS)
  const cell = "grid content-start gap-2 bg-background p-3"
  const label = "text-xs text-muted-foreground"
  return (
    <section aria-labelledby="capabilities-heading" className="grid gap-2">
      <h2 id="capabilities-heading" className="text-xs font-medium text-muted-foreground">
        AlphaGrowth E1
      </h2>
      <ul className="grid grid-cols-1 gap-px overflow-hidden rounded-lg border bg-border min-[420px]:grid-cols-2 lg:grid-cols-4">
        <li className={cell}>
          <p className={label}>
            Configuration<span className="sr-only">: the campaign datum on chain sets each grant's schedule.</span>
          </p>
          <ScheduleChips campaign={c} />
        </li>
        <li className={cell}>
          <p className={label}>
            Attribution
            <span className="sr-only">
              : every grant comes from a transaction that spends the campaign's shard token. {plural(txs.filter((t) => t.kind === "publish").length, "publish", "publishes")} and{" "}
              {plural(txs.filter((t) => t.kind === "claim").length, "claim", "claims")} so far.
            </span>
          </p>
          {txs.length === 0 ? (
            <span className="h-6 rounded-md border border-dashed" aria-hidden />
          ) : (
            <ul className="-ml-1.5 flex flex-wrap items-center">
              {shown.map((t) => (
                <li key={t.txHash}>
                  <a
                    href={txUrl(t.txHash)}
                    target="_blank"
                    rel="noreferrer"
                    aria-label={`Epoch ${t.epoch} ${t.kind} transaction on Cardanoscan`}
                    title={`Epoch ${t.epoch} ${t.kind}: ${shorten(t.txHash, 6, 4)}`}
                    className={cn(buttonVariants({ variant: "ghost", size: "icon-sm" }), t.kind === "publish" ? "text-primary" : "text-foreground/70")}
                  >
                    {t.kind === "publish" ? <Upload aria-hidden /> : <HandCoins aria-hidden />}
                  </a>
                </li>
              ))}
              {txs.length > shown.length && <li className="px-1 text-xs text-muted-foreground tabular-nums">+{formatCount(txs.length - shown.length)}</li>}
            </ul>
          )}
        </li>
        <li className={cell}>
          <p className={label}>
            Accounting<span className="sr-only">: anyone can recompute each published allocation file's hash.</span>
          </p>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <ShieldMeter fraction={total ? verify.matched / total : 0} />
            <span className="grid leading-tight">
              <span className="text-lg font-semibold tabular-nums">
                {verify.matched}/{total}
              </span>
              <span className="text-xs text-muted-foreground">files match</span>
            </span>
            {total > 0 && verify.matched < total && (
              <Button variant="ghost" size="sm" className="-ml-1" onClick={verify.verifyAll} disabled={verify.checking} focusableWhenDisabled aria-busy={verify.checking || undefined}>
                Verify all
              </Button>
            )}
          </div>
        </li>
        <li className={cell}>
          <p className={label}>
            Reporting<span className="sr-only">: this page is public and needs no wallet.</span>
          </p>
          <span className="flex items-center gap-2">
            <Globe aria-hidden className="size-7 stroke-[1.5] text-primary" />
            <span className="grid leading-tight">
              <span className="text-sm font-medium">Public</span>
              <span className="text-xs text-muted-foreground">No wallet</span>
            </span>
          </span>
        </li>
      </ul>
    </section>
  )
}

/** A shield outline that fills from the bottom as files verify. */
function ShieldMeter({ fraction }: { fraction: number }) {
  const f = Math.min(1, Math.max(0, fraction))
  return (
    <span aria-hidden className="relative size-8 shrink-0">
      <Shield className="absolute inset-0 size-8 stroke-[1.5] text-foreground/30" />
      <span
        className="absolute inset-0 transition-[clip-path] duration-500 ease-out motion-reduce:transition-none"
        style={{ clipPath: `inset(${(1 - f) * 100}% 0 0 0)` }}
      >
        <Shield className="size-8 fill-primary stroke-[1.5] text-primary" />
      </span>
      {f === 1 && <ShieldCheck className="absolute inset-0 size-8 stroke-[1.5] text-primary-foreground [&>path:first-child]:hidden" />}
    </span>
  )
}

function FundingSection({ campaign: c }: { campaign: Campaign }) {
  const asset = c.rewardAsset
  const total = c.funded + c.feesPaid
  const amount = (x: bigint) => formatAmount(x, asset.decimals, { maxFractionDigits: 2 })
  // At 1% the true slice is a hairline, so give it a minimum width to stay visible.
  const feeShare = Math.max(share(c.feesPaid, total), c.feesPaid > 0n ? 0.02 : 0)
  return (
    <Section id="funding" title="Funding">
      <StackedBar
        className="h-4"
        label={`${formatToken(c.funded, asset)} into the reward pool plus ${formatToken(c.feesPaid, asset)} protocol fee, ${formatToken(total, asset)} in total.`}
        segments={[
          { key: "pool", value: 1 - feeShare, tone: "done" },
          { key: "fee", value: feeShare, tone: "fee" },
        ]}
      />
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
        <Legend
          items={[
            { key: "pool", tone: "done", label: "Reward pool", value: amount(c.funded) },
            { key: "fee", tone: "fee", label: "Protocol fee", value: amount(c.feesPaid) },
          ]}
        />
        <p className="min-w-0 text-sm text-muted-foreground [overflow-wrap:anywhere]">
          Total <span className="text-lg font-semibold text-foreground tabular-nums">{formatToken(total, asset)}</span>
        </p>
      </div>
    </Section>
  )
}

const stages = [
  { key: "withdrawn", label: "Withdrawn", fill: "bg-report-withdrawn" },
  { key: "vesting", label: "Vesting", fill: "bg-report-vesting" },
  { key: "unclaimed", label: "Unclaimed", fill: "bg-report-unclaimed" },
  { key: "recovered", label: "Recovered", fill: "bg-report-recovered" },
] as const

/** Each published epoch's rewards, by where they are now. */
function LifecycleSection({ campaign: c, byEpoch }: { campaign: Campaign; byEpoch: EpochState[] }) {
  const asset = c.rewardAsset
  const num = (x: bigint) => Number(x) / 10 ** asset.decimals
  const amount = (x: bigint) => formatAmount(x, asset.decimals, { maxFractionDigits: 2 })
  const [table, setTable] = useState(false)

  const columns: Column[] = byEpoch.map((s) => ({
    key: String(s.epoch),
    label: `E${s.epoch}`,
    segments: stages.map((st) => ({ key: st.key, value: num(s[st.key]), fill: st.fill })),
    description: `Epoch ${s.epoch}: ${stages.map((st) => `${st.label} ${formatToken(s[st.key], asset)}`).join(", ")}.`,
    tooltip: (
      <span className="grid gap-1">
        <span className="font-medium">Epoch {s.epoch}</span>
        {[...stages].reverse().map((st) => (
          <span key={st.key} className="flex items-center justify-between gap-4 tabular-nums">
            <span className="flex items-center gap-1.5 text-muted-foreground">
              <span aria-hidden className={cn("size-2.5 rounded-[3px] ring-1 ring-foreground/30", st.fill)} />
              {st.label}
            </span>
            {amount(s[st.key])}
          </span>
        ))}
      </span>
    ),
  }))

  return (
    <Section id="lifecycle" title="Published rewards by state">
      {byEpoch.length === 0 ? (
        <GhostEmpty label="Nothing published yet" />
      ) : (
        <>
          <figure className="grid min-w-0 gap-3">
            <figcaption className="text-sm font-medium">Each epoch's rewards today, {asset.ticker}</figcaption>
            <Legend items={stages.map((st) => ({ key: st.key, swatch: <span aria-hidden className={cn("size-2.5 shrink-0 rounded-[3px] ring-1 ring-foreground/30", st.fill)} />, label: st.label }))} />
            <ColumnChart columns={columns} height={180} />
          </figure>
          <div className="min-w-0">
            <Button variant="ghost" size="sm" className="-ml-2.5" aria-expanded={table} onClick={() => setTable((t) => !t)}>
              {table ? "Hide table" : "Show table"}
            </Button>
            {table && (
              <div className="mt-2 min-w-0 overflow-x-auto">
                <table className="w-full text-sm tabular-nums">
                  <caption className="sr-only">Each published epoch's rewards by state today, in {asset.ticker}</caption>
                  <thead>
                    <tr className="text-xs text-muted-foreground">
                      <th scope="col" className="py-1.5 pr-4 text-left font-medium">
                        Epoch
                      </th>
                      {stages.map((st) => (
                        <th key={st.key} scope="col" className="py-1.5 pl-4 text-right font-medium">
                          {st.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {byEpoch.map((s) => (
                      <tr key={s.epoch}>
                        <th scope="row" className="py-1.5 pr-4 text-left font-medium">
                          E{s.epoch}
                        </th>
                        {stages.map((st) => (
                          <td key={st.key} className="py-1.5 pl-4 text-right">
                            {amount(s[st.key])}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </Section>
  )
}

/**
 * Qualifying activity and rewards per epoch as small multiples on their own
 * axes, plus their ratio, so a cheap or an expensive epoch stands out. An
 * epoch computed but not published draws as a dashed outline.
 */
function ActivitySection({ campaign: c, unit }: { campaign: Campaign; unit: string }) {
  const asset = c.rewardAsset
  const epochs = c.epochs.filter((e) => e.status !== "open")
  const reward = (e: Epoch) => Number(e.allocated) / 10 ** asset.decimals
  const per1k = (e: Epoch) => (e.qualifyingVolume > 0n ? (reward(e) / Number(e.qualifyingVolume)) * 1_000 : 0)
  const fmt = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 2 })
  const pending = (e: Epoch) => e.status !== "published"

  const chart = (title: string, value: (e: Epoch) => number, fill: string, text: (e: Epoch) => string, ghostUnpublished: boolean) => {
    const columns: Column[] = epochs.map((e) => {
      const ghost = ghostUnpublished && pending(e)
      return {
        key: String(e.epoch),
        label: `E${e.epoch}`,
        segments: [{ key: "v", value: value(e), fill }],
        ghost,
        description: `Epoch ${e.epoch}: ${text(e)}${ghost ? ", not published yet" : ""}`,
        tooltip: (
          <span className="grid gap-0.5 tabular-nums">
            <span className="font-medium">Epoch {e.epoch}</span>
            {text(e)}
            {ghost && <span className="text-muted-foreground">Not published</span>}
          </span>
        ),
      }
    })
    return (
      <figure className="grid min-w-0 gap-2">
        <figcaption className="text-sm font-medium [overflow-wrap:anywhere]">{title}</figcaption>
        <ColumnChart columns={columns} height={120} />
      </figure>
    )
  }

  return (
    <Section id="activity" title="Activity and rewards per epoch">
      {epochs.length === 0 ? (
        <GhostEmpty label="No epoch has ended yet" />
      ) : (
        <div className="grid gap-8 sm:grid-cols-3 sm:gap-6">
          {chart(`Qualifying activity, ${unit}`, (e) => Number(e.qualifyingVolume), "bg-foreground/35", (e) => `${formatCount(Number(e.qualifyingVolume))} ${unit}`, false)}
          {chart(`Rewards published, ${asset.ticker}`, reward, "bg-primary", (e) => formatToken(e.allocated, asset, { maxFractionDigits: 2 }), true)}
          {chart(`${asset.ticker} per 1,000 ${unit.split(" ")[0]}`, per1k, "bg-foreground/70", (e) => `${fmt(per1k(e))} ${asset.ticker} per 1,000 ${unit.split(" ")[0]}`, true)}
        </div>
      )}
    </Section>
  )
}

function VerifySection({ campaign: c, verify }: { campaign: Campaign; verify: VerifyState }) {
  const unpublished = c.epochs.filter((e) => e.status !== "published")
  const total = verify.files.length
  return (
    <Section
      id="verify"
      title={
        <>
          Allocation files
          {total > 0 && (
            <span className={cn("ml-2 text-sm font-normal tabular-nums", verify.matched === total ? "text-primary" : "text-muted-foreground")}>
              {verify.matched} of {total} verified
            </span>
          )}
        </>
      }
    >
      <p aria-live="polite" className="sr-only">
        {verify.announcement}
      </p>
      {total === 0 && unpublished.length === 0 ? (
        <GhostEmpty label="No allocation file yet" />
      ) : (
        <ul className="divide-y overflow-hidden rounded-lg border">
          {verify.files.map((e) => (
            <VerifyRow key={e.epoch} epoch={e} verdict={verify.verdicts[e.epoch] ?? { status: "idle" }} onVerify={() => verify.verify(e)} />
          ))}
          {unpublished.map((e) => (
            <li key={e.epoch} className="flex items-center gap-3 px-4 py-3 text-sm text-muted-foreground">
              <span className="w-[5.5rem] shrink-0">Epoch {e.epoch}</span>
              <span aria-hidden className="h-2 min-w-0 flex-1 rounded-full border border-dashed border-foreground/25" />
              <span className="text-xs">{e.status === "ready" ? "Not published" : "Earning"}</span>
            </li>
          ))}
        </ul>
      )}
    </Section>
  )
}

/** One published epoch's file: hash and root to copy, the file, and a check that it hashes to the published value. */
function VerifyRow({ epoch: e, verdict, onVerify }: { epoch: Epoch; verdict: Verdict; onVerify: () => void }) {
  const checking = verdict.status === "checking"
  const match = verdict.status === "match"
  return (
    <li className={cn("grid gap-3 px-4 py-3 transition-colors duration-300 ease-out motion-reduce:transition-none sm:grid-cols-[5.5rem_minmax(0,1fr)_auto] sm:items-center", match && "bg-primary/8")}>
      <span className="flex items-center gap-1.5 text-sm font-semibold">
        Epoch {e.epoch}
        {match && <ShieldCheck aria-hidden className="size-4 text-primary" />}
      </span>
      <dl className="grid min-w-0 gap-1 text-xs">
        <HashLine label="Hash" epoch={e.epoch} value={e.allocationsHash!} />
        <HashLine label="Root" epoch={e.epoch} value={e.allocationsRoot ?? null} />
      </dl>
      <div className="flex flex-wrap items-center gap-2">
        <a href={e.allocationsUrl} download={`epoch-${e.epoch}.json`} aria-label={`Download epoch ${e.epoch} file`} className={buttonVariants({ variant: "ghost", size: "sm" })}>
          <Download aria-hidden />
          File
        </a>
        <Button variant="outline" size="sm" aria-label={`Verify epoch ${e.epoch} file`} onClick={onVerify} disabled={checking} focusableWhenDisabled aria-busy={checking || undefined}>
          {checking && <LoaderCircle aria-hidden className="animate-spin motion-reduce:animate-none" />}
          Verify
        </Button>
        {match && <span className="text-xs font-medium text-primary">Match</span>}
        {verdict.status === "mismatch" && (
          <span className="inline-flex items-center gap-1 text-xs font-medium text-destructive">
            <ShieldX aria-hidden className="size-4" /> Mismatch
          </span>
        )}
      </div>
      {verdict.status === "mismatch" && (
        <div className="flex min-w-0 items-center gap-1 text-xs text-destructive sm:col-span-3">
          <span className="shrink-0">File hashes to</span>
          <span className="min-w-0 truncate font-mono" title={verdict.got}>
            {shorten(verdict.got, 12, 8)}
          </span>
          <CopyButton value={verdict.got} label={`Copy epoch ${e.epoch} computed hash`} />
        </div>
      )}
      {verdict.status === "error" && (
        <div className="grid min-w-0 gap-1 text-xs text-destructive sm:col-span-3">
          <p className="flex items-center gap-1.5">
            <CircleAlert aria-hidden className="size-3.5 shrink-0" />
            Couldn't download the file.
          </p>
          <details className="min-w-0 text-muted-foreground">
            <summary className="w-max cursor-pointer rounded-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50">Details</summary>
            <p className="mt-1 font-mono break-words [overflow-wrap:anywhere]">{verdict.url}</p>
            <p className="mt-1 break-words [overflow-wrap:anywhere]">{verdict.error}</p>
          </details>
        </div>
      )}
    </li>
  )
}

function HashLine({ label, epoch, value }: { label: string; epoch: number; value: string | null }) {
  return (
    <div className="flex min-w-0 items-center gap-2">
      <dt className="w-9 shrink-0 text-foreground/70">{label}</dt>
      <dd className="flex min-w-0 items-center gap-1">
        {value ? (
          <>
            <span className="truncate font-mono" title={value}>
              {shorten(value, 12, 8)}
            </span>
            <CopyButton value={value} label={`Copy epoch ${epoch} ${label.toLowerCase()}`} />
          </>
        ) : (
          <span className="text-muted-foreground">Not published</span>
        )}
      </dd>
    </div>
  )
}
