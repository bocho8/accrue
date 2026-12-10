import { useEffect, useRef, useState } from "react"
import { Check, Copy, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"

type CopyState = "idle" | "copied" | "failed"

/**
 * An icon button that copies `value`. A check confirms the copy, a red cross
 * shows the clipboard refused it, and a hidden live region says the same.
 */
export function CopyButton({ value, label, className }: { value: string; label: string; className?: string }) {
  const [state, setState] = useState<CopyState>("idle")
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(timer.current), [])

  function settle(next: CopyState) {
    setState(next)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setState("idle"), next === "failed" ? 3_000 : 1_500)
  }

  function copy() {
    if (!navigator.clipboard) return settle("failed")
    navigator.clipboard.writeText(value).then(
      () => settle("copied"),
      () => settle("failed")
    )
  }

  return (
    <>
      <Button
        variant="ghost"
        size="icon-xs"
        aria-label={label}
        title={state === "failed" ? "Couldn't copy. Select the text instead." : undefined}
        className={cn(state === "failed" && "text-destructive hover:text-destructive", className)}
        onClick={copy}
      >
        {state === "copied" ? <Check aria-hidden className="text-primary" /> : state === "failed" ? <X aria-hidden /> : <Copy aria-hidden />}
      </Button>
      <span aria-live="polite" className="sr-only">
        {state === "copied" ? "Copied" : state === "failed" ? "Couldn't copy" : ""}
      </span>
    </>
  )
}
