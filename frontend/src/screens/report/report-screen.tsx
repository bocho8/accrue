import { useState } from "react"
import { Check, Copy, Download, ShieldCheck, ShieldX } from "lucide-react"
import { blake2b } from "@noble/hashes/blake2.js"
import { bytesToHex } from "@noble/hashes/utils.js"
import type { Campaign, CampaignReport, Epoch, ReportSnapshot } from "@/accrue/client"
import { useAccrue } from "@/accrue/context"
import { PageHeader, Section } from "@/components/page"
import { ErrorState, GhostEmpty, LoadingRows } from "@/components/states"
import { Button, buttonVariants } from "@/components/ui/button"
import { ColumnChart, type Column } from "@/components/viz/column-chart"
import { Legend, StackedBar, share } from "@/components/viz/bar"
import { useAsync } from "@/hooks/use-async"
import { formatAmount } from "@/lib/amount"
import { formatCount, formatDate, formatToken, shorten } from "@/lib/format"
import { cn } from "@/lib/utils"
import { CampaignId, CampaignStatusBadge, ScheduleChips, campaignTitle } from "@/screens/sponsor/campaign-parts"

/** Public campaign report: no wallet, every figure from chain data and the published allocation files. */
export function CampaignReportScreen({ id }: { id: string }) {
  const client = useAccrue()
  const report = useAsync(() => client.getCampaignReport(id), [client, id])

  if (report.data) return <ReportView report={report.data} />
  return (
    <>
      <PageHeader title={report.status === "ready" ? "Campaign not found" : "Campaign report"} meta={<CampaignId id={id} />} />
      {report.status === "error" && <ErrorState error={report.error} onRetry={report.reload} />}
      {report.status === "loading" && <LoadingRows rows={3} height="h-40" label="Loading campaign report" />}
      {report.status === "ready" && <GhostEmpty label="No campaign with this ID" rows={2} />}
    </>
  )
}

function ReportView({ report }: { report: CampaignReport }) {
  const c = report.campaign
  return (
    <>
      <PageHeader
        title={`${campaignTitle(c)} report`}
        meta={
          <div className="grid gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <CampaignStatusBadge status={c.status} />
              <CampaignId id={c.id} />
              <span className="text-xs text-muted-foreground tabular-nums">Deadline {formatDate(c.claimDeadline)}</span>
            </div>
            <ScheduleChips campaign={c} />
          </div>
        }
      />
      <div className="grid gap-12">
        <FundingSection campaign={c} />
        <LifecycleSection campaign={c} snapshots={report.snapshots} />
        <ActivitySection campaign={c} unit={report.activityUnit} />
        <VerifySection campaign={c} />
      </div>
    </>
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
        <p className="text-sm text-muted-foreground">
          Total <span className="text-lg font-semibold text-foreground tabular-nums">{formatToken(total, asset)}</span>
        </p>
      </div>
    </Section>
  )
}

const stages = [
  { key: "paidOut", label: "Paid out", fill: "bg-report-paid" },
  { key: "vesting", label: "Vesting", fill: "bg-report-vesting" },
  { key: "unclaimed", label: "Unclaimed", fill: "bg-report-unclaimed" },
  { key: "recovered", label: "Recovered", fill: "bg-report-recovered" },
] as const

function snapshotLabel(s: ReportSnapshot): string {
  return s.epoch === undefined ? "Now" : `E${s.epoch}`
}

/** Everything published, by where it is now, at the end of each epoch. */
function LifecycleSection({ campaign: c, snapshots }: { campaign: Campaign; snapshots: ReportSnapshot[] }) {
  const asset = c.rewardAsset
  const num = (x: bigint) => Number(x) / 10 ** asset.decimals
  const amount = (x: bigint) => formatAmount(x, asset.decimals, { maxFractionDigits: 2 })
  const [table, setTable] = useState(false)
  const published = (s: ReportSnapshot) => s.unclaimed + s.vesting + s.paidOut + s.recovered
  const hasData = snapshots.some((s) => published(s) > 0n)

  const columns: Column[] = snapshots.map((s) => ({
    key: String(s.epoch ?? "now"),
    label: snapshotLabel(s),
    segments: stages.map((st) => ({ key: st.key, value: num(s[st.key]), fill: st.fill })),
    description: `${s.epoch === undefined ? "Now" : `Epoch ${s.epoch}`}: ${stages.map((st) => `${st.label} ${formatToken(s[st.key], asset)}`).join(", ")}.`,
    tooltip: (
      <span className="grid gap-1">
        <span className="font-medium">
          {s.epoch === undefined ? "Now" : `Epoch ${s.epoch}`} <span className="text-muted-foreground">{formatDate(s.at)}</span>
        </span>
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
    <Section id="lifecycle" title={`Published rewards by state, ${asset.ticker}`}>
      {!hasData ? (
        <GhostEmpty label="Nothing published yet" rows={2} />
      ) : (
        <>
          <Legend items={[...stages].map((st) => ({ key: st.key, swatch: <span aria-hidden className={cn("size-2.5 shrink-0 rounded-[3px] ring-1 ring-foreground/30", st.fill)} />, label: st.label }))} />
          <ColumnChart columns={columns} height={180} />
          <div>
            <Button variant="ghost" size="sm" aria-expanded={table} onClick={() => setTable((t) => !t)}>
              {table ? "Hide table" : "Show table"}
            </Button>
            {table && (
              <div className="mt-2 overflow-x-auto">
                <table className="w-full text-sm tabular-nums">
                  <caption className="sr-only">Published rewards by state at the end of each epoch, in {asset.ticker}</caption>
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
                    {snapshots.map((s) => (
                      <tr key={String(s.epoch ?? "now")}>
                        <th scope="row" className="py-1.5 pr-4 text-left font-medium">
                          {snapshotLabel(s)}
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
 * axes, plus their ratio, so a cheap or an expensive epoch stands out.
 */
function ActivitySection({ campaign: c, unit }: { campaign: Campaign; unit: string }) {
  const asset = c.rewardAsset
  const epochs = c.epochs.filter((e) => e.status !== "open")
  const reward = (e: Epoch) => Number(e.allocated) / 10 ** asset.decimals
  const per1k = (e: Epoch) => (e.qualifyingVolume > 0n ? (reward(e) / Number(e.qualifyingVolume)) * 1_000 : 0)
  const fmt = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 2 })

  const chart = (title: string, value: (e: Epoch) => number, fill: string, text: (e: Epoch) => string) => {
    const columns: Column[] = epochs.map((e) => ({
      key: String(e.epoch),
      label: `E${e.epoch}`,
      segments: [{ key: "v", value: value(e), fill }],
      description: `Epoch ${e.epoch}: ${text(e)}`,
      tooltip: (
        <span className="grid gap-0.5 tabular-nums">
          <span className="font-medium">Epoch {e.epoch}</span>
          {text(e)}
        </span>
      ),
    }))
    return (
      <figure className="grid min-w-0 gap-2">
        <figcaption className="text-sm font-medium">{title}</figcaption>
        <ColumnChart columns={columns} height={120} />
      </figure>
    )
  }

  return (
    <Section id="activity" title="Activity and rewards per epoch">
      {epochs.length === 0 ? (
        <GhostEmpty label="No epoch has ended yet" rows={1} />
      ) : (
        <div className="grid gap-8 sm:grid-cols-3 sm:gap-6">
          {chart(`Qualifying activity, ${unit}`, (e) => Number(e.qualifyingVolume), "bg-foreground/35", (e) => `${formatCount(Number(e.qualifyingVolume))} ${unit}`)}
          {chart(`Rewards published, ${asset.ticker}`, reward, "bg-primary", (e) => formatToken(e.allocated, asset, { maxFractionDigits: 2 }))}
          {chart(`${asset.ticker} per 1,000 ${unit.split(" ")[0]}`, per1k, "bg-foreground/70", (e) => `${fmt(per1k(e))} ${asset.ticker} per 1,000 ${unit.split(" ")[0]}`)}
        </div>
      )}
    </Section>
  )
}

function VerifySection({ campaign: c }: { campaign: Campaign }) {
  const epochs = c.epochs.filter((e) => e.allocationsHash)
  return (
    <Section id="verify" title="Allocation files">
      {epochs.length === 0 ? (
        <GhostEmpty label="No allocation file yet" rows={1} />
      ) : (
        <ul className="divide-y rounded-lg border">
          {epochs.map((e) => (
            <VerifyRow key={e.epoch} epoch={e} />
          ))}
        </ul>
      )}
    </Section>
  )
}

type Verdict = { status: "idle" } | { status: "checking" } | { status: "match" } | { status: "mismatch"; got: string } | { status: "error"; error: string }

/** One epoch's allocation file: its hash and root to copy, the file, and a check that the file hashes to the published value. */
function VerifyRow({ epoch: e }: { epoch: Epoch }) {
  const client = useAccrue()
  const [verdict, setVerdict] = useState<Verdict>({ status: "idle" })

  async function verify() {
    if (!e.allocationsUrl || !e.allocationsHash) return
    setVerdict({ status: "checking" })
    try {
      const bytes = await client.fetchAllocationFile(e.allocationsUrl)
      const got = bytesToHex(blake2b(bytes, { dkLen: 32 }))
      setVerdict(got === e.allocationsHash ? { status: "match" } : { status: "mismatch", got })
    } catch (err) {
      setVerdict({ status: "error", error: err instanceof Error ? err.message : "Couldn't read the allocation file." })
    }
  }

  return (
    <li className="grid gap-3 px-4 py-3 sm:grid-cols-[4.5rem_minmax(0,1fr)_auto] sm:items-center">
      <span className="text-sm font-semibold">Epoch {e.epoch}</span>
      <dl className="grid min-w-0 gap-1 text-xs">
        <HashLine label="Hash" value={e.allocationsHash!} />
        {e.allocationsRoot ? <HashLine label="Root" value={e.allocationsRoot} /> : <HashLine label="Root" value={null} />}
      </dl>
      <div className="flex flex-wrap items-center gap-2">
        {e.allocationsUrl && (
          <a href={e.allocationsUrl} download={`epoch-${e.epoch}.json`} className={buttonVariants({ variant: "ghost", size: "sm" })}>
            <Download aria-hidden />
            File
          </a>
        )}
        <Button variant="outline" size="sm" onClick={verify} disabled={verdict.status === "checking"} focusableWhenDisabled aria-busy={verdict.status === "checking" || undefined}>
          Verify
        </Button>
        <span aria-live="polite" className="inline-flex min-w-20 items-center gap-1 text-xs">
          {verdict.status === "match" && (
            <>
              <ShieldCheck aria-hidden className="size-4 text-primary" /> Match
            </>
          )}
          {verdict.status === "mismatch" && (
            <span className="inline-flex items-center gap-1 text-destructive" title={`File hashes to ${verdict.got}`}>
              <ShieldX aria-hidden className="size-4" /> Mismatch
            </span>
          )}
          {verdict.status === "error" && <span className="text-destructive">{verdict.error}</span>}
        </span>
      </div>
    </li>
  )
}

function HashLine({ label, value }: { label: string; value: string | null }) {
  const [copied, setCopied] = useState(false)
  return (
    <div className="flex min-w-0 items-center gap-2">
      <dt className="w-9 shrink-0 text-muted-foreground">{label}</dt>
      <dd className="flex min-w-0 items-center gap-1">
        {value ? (
          <>
            <span className="truncate font-mono" title={value}>
              {shorten(value, 12, 8)}
            </span>
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label={`Copy ${label.toLowerCase()}`}
              onClick={() => {
                navigator.clipboard?.writeText(value).then(() => {
                  setCopied(true)
                  setTimeout(() => setCopied(false), 1_500)
                })
              }}
            >
              {copied ? <Check aria-hidden className="text-primary" /> : <Copy aria-hidden />}
            </Button>
          </>
        ) : (
          <span className="text-muted-foreground">Not published</span>
        )}
      </dd>
    </div>
  )
}

