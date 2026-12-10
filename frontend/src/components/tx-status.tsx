import { CircleCheck, LoaderCircle } from "lucide-react"
import { txUrl } from "@/config"
import { useTxLog } from "@/hooks/use-tx"
import { shorten } from "@/lib/format"

/**
 * The newest transaction, in the header on every screen: a spinner while a
 * wallet signs, then a check and the short hash linking to Cardanoscan.
 */
export function TxStatus() {
  const log = useTxLog()
  const pending = log.find((e) => e.state.status === "pending")
  const latest = log.find((e) => e.state.status === "submitted")

  return (
    <div aria-live="polite" className="flex min-w-0 items-center empty:hidden">
      {pending ? (
        <span className="inline-flex items-center gap-1.5 text-xs whitespace-nowrap text-muted-foreground">
          <LoaderCircle aria-hidden className="size-4 shrink-0 animate-spin motion-reduce:animate-none" />
          <span className="max-sm:sr-only">{pending.label}</span>
          <span className="sr-only">: waiting for the wallet</span>
        </span>
      ) : latest && latest.state.status === "submitted" ? (
        <a
          href={txUrl(latest.state.result.txHash)}
          target="_blank"
          rel="noreferrer"
          title={`${latest.label}: view on Cardanoscan`}
          className="inline-flex items-center gap-1 rounded-sm text-xs whitespace-nowrap text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          <CircleCheck aria-hidden className="size-4 shrink-0 text-primary" />
          <span className="sr-only">Last transaction, {latest.label}:</span>
          <span className="font-mono">{shorten(latest.state.result.txHash, 4, 4)}</span>
        </a>
      ) : null}
    </div>
  )
}
