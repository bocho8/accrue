import type { ReactNode } from "react"
import { CircleAlert, RotateCw } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"

/** Placeholder rows the same height as the rows they stand in for. */
export function LoadingRows({ rows = 3, label, height = "h-16" }: { rows?: number; label: string; height?: string }) {
  return (
    <div role="status" aria-label={label} className="grid gap-2">
      {Array.from({ length: rows }, (_, i) => (
        <Skeleton key={i} className={`${height} w-full`} />
      ))}
    </div>
  )
}

export function ErrorState({ error, onRetry }: { error: Error; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border border-destructive/40 px-4 py-3 text-sm text-destructive">
      <CircleAlert aria-hidden className="size-4 shrink-0" />
      <span className="min-w-0 flex-1">{error.message}</span>
      {onRetry && (
        <Button variant="outline" size="sm" onClick={onRetry}>
          <RotateCw aria-hidden />
          Retry
        </Button>
      )}
    </div>
  )
}

/**
 * A faint outline of the rows that will appear, with a short muted label over
 * it so it reads as empty, not as loading, plus an optional action.
 */
export function GhostEmpty({ label, rows = 2, action }: { label: string; rows?: number; action?: ReactNode }) {
  return (
    <div className="relative grid gap-2">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} aria-hidden className="grid h-16 grid-cols-[1fr_auto] items-center gap-4 rounded-lg border border-dashed px-4 opacity-60">
          <div className="grid gap-2">
            <div className="h-2.5 w-1/3 rounded-full bg-foreground/8" />
            <div className="h-2 w-full rounded-full bg-foreground/5" />
          </div>
          <div className="h-6 w-16 rounded-md bg-foreground/5" />
        </div>
      ))}
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-4 text-center">
        <p className="rounded-md bg-background px-2 py-0.5 text-sm text-muted-foreground">{label}</p>
        {action}
      </div>
    </div>
  )
}
