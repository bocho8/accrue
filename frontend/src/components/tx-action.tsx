import type { ComponentProps, ReactNode } from "react"
import { CircleAlert, CircleCheck, ExternalLink, LoaderCircle } from "lucide-react"
import type { TxResult } from "@/accrue/client"
import { buttonVariants, Button } from "@/components/ui/button"
import { txUrl } from "@/config"
import type { TxState } from "@/hooks/use-tx"
import { cn } from "@/lib/utils"

/**
 * A button that sends a transaction, with its state drawn beside it: a
 * spinner while the wallet signs, a check and a Cardanoscan link once
 * submitted, and an error on the button itself if it failed. The button stays
 * focusable while disabled, so keyboard focus doesn't drop to the page when a
 * transaction starts.
 */
export function TxAction<R extends TxResult>({
  state,
  children,
  icon,
  className,
  disabled,
  ...props
}: Omit<ComponentProps<typeof Button>, "children"> & {
  state: TxState<R>
  children: ReactNode
  icon?: ReactNode
}) {
  const pending = state.status === "pending"
  return (
    <div className={cn("flex flex-wrap items-center gap-2", className)}>
      <Button
        {...props}
        disabled={disabled || pending}
        focusableWhenDisabled
        aria-invalid={state.status === "failed" || undefined}
        aria-busy={pending || undefined}
      >
        {pending ? <LoaderCircle aria-hidden className="animate-spin motion-reduce:animate-none" /> : icon}
        {children}
      </Button>
      <TxIndicator state={state} />
    </div>
  )
}

/** The status part on its own, for actions whose button lives elsewhere, such as in a dialog. */
export function TxIndicator<R extends TxResult>({ state, spinner = false }: { state: TxState<R>; spinner?: boolean }) {
  return (
    <>
      <span aria-live="polite" className="inline-flex items-center gap-1 empty:hidden">
        {state.status === "pending" && (
          <>
            {spinner && <LoaderCircle aria-hidden className="size-4 animate-spin text-muted-foreground motion-reduce:animate-none" />}
            <span className="sr-only">Waiting for the wallet to sign and submit.</span>
          </>
        )}
        {state.status === "submitted" && <TxLink txHash={state.result.txHash} />}
      </span>
      {state.status === "failed" && (
        <p role="alert" className="flex basis-full items-start gap-1.5 text-xs text-destructive">
          <CircleAlert aria-hidden className="mt-px size-3.5 shrink-0" />
          {state.error}
        </p>
      )}
    </>
  )
}

/** A check and a Cardanoscan icon link: the mark of a submitted transaction. */
export function TxLink({ txHash, className }: { txHash: string; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1", className)}>
      <CircleCheck aria-hidden className="size-5 shrink-0 text-primary" />
      <span className="sr-only">Transaction submitted.</span>
      <a
        href={txUrl(txHash)}
        data-focus-rescue
        target="_blank"
        rel="noreferrer"
        aria-label="View transaction on Cardanoscan"
        title="View on Cardanoscan"
        className={buttonVariants({ variant: "ghost", size: "icon-sm" })}
      >
        <ExternalLink aria-hidden />
      </a>
    </span>
  )
}
