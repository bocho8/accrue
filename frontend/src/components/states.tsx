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

/** One dashed box with a short muted label inside, so it reads as empty, not as loading, plus an optional action. */
export function GhostEmpty({ label, action }: { label: string; action?: ReactNode }) {
  return (
    <div className="flex min-h-16 flex-wrap items-center justify-center gap-x-4 gap-y-3 rounded-lg border border-dashed px-4 py-3 text-center">
      <p className="text-sm text-muted-foreground">{label}</p>
      {action}
    </div>
  )
}
