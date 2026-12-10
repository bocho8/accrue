import type { ReactNode } from "react"
import { cn } from "@/lib/utils"

export interface ColumnSegment {
  key: string
  value: number
  /** A bg-* class from the chart tokens. */
  fill: string
}

export interface Column {
  key: string
  /** Axis label under the column, such as "E3". */
  label: string
  /** Bottom segment first. */
  segments: ColumnSegment[]
  /** Shown on hover and focus. */
  tooltip: ReactNode
  /** What a screen reader hears for the column, starting with its axis label. */
  description: string
}

const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 })
const full = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 })

/** Round steps on the value axis: 1, 2 or 5 times a power of ten. */
export function niceTicks(max: number, count = 3): number[] {
  if (max <= 0) return [0]
  const raw = max / count
  const pow = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 5, 10].map((m) => m * pow).find((s) => s >= raw) ?? 10 * pow
  const ticks: number[] = []
  for (let t = 0; t < max + step * 0.999; t += step) ticks.push(t)
  return ticks
}

export function formatTick(n: number, top: number): string {
  return top >= 10_000 ? compact.format(n) : full.format(n)
}

/**
 * Columns on one value axis, stacked when a column has several segments.
 * Thin marks with rounded tops, a 2px surface gap between segments, hairline
 * gridlines, and a tooltip per column on hover and keyboard focus.
 */
export function ColumnChart({ columns, height = 160, className }: { columns: Column[]; height?: number; className?: string }) {
  const max = Math.max(0, ...columns.map((c) => c.segments.reduce((s, x) => s + Math.max(0, x.value), 0)))
  const ticks = niceTicks(max)
  const top = ticks[ticks.length - 1] || 1

  return (
    <div className={cn("grid grid-cols-[auto_minmax(0,1fr)] gap-x-2", className)}>
      <div aria-hidden className="relative w-9" style={{ height }}>
        {ticks.map((t) => (
          <span key={t} className="absolute right-0 translate-y-1/2 text-[11px] leading-none text-muted-foreground tabular-nums" style={{ bottom: `${(t / top) * 100}%` }}>
            {formatTick(t, top)}
          </span>
        ))}
      </div>
      <div className="relative" style={{ height }}>
        {ticks.map((t) => (
          <span key={t} aria-hidden className="absolute inset-x-0 border-t border-foreground/10" style={{ bottom: `${(t / top) * 100}%` }} />
        ))}
        <ul className="absolute inset-0 flex items-end justify-around gap-1">
          {columns.map((c) => {
            const total = c.segments.reduce((s, x) => s + Math.max(0, x.value), 0)
            return (
              <li key={c.key} className="group relative flex h-full flex-1 justify-center outline-none" tabIndex={0} aria-label={c.description}>
                <span className="absolute inset-x-0 inset-y-0 rounded-md group-hover:bg-foreground/5 group-focus-visible:ring-3 group-focus-visible:ring-ring/50" aria-hidden />
                <span aria-hidden className="relative mt-auto flex w-full max-w-6 flex-col-reverse overflow-hidden rounded-t-[4px]" style={{ height: `${(total / top) * 100}%` }}>
                  {c.segments.map((s) =>
                    s.value > 0 ? (
                      <span key={s.key} className={cn("w-full shrink-0 bg-clip-padding [&:not(:first-child)]:border-b-2 [&:not(:first-child)]:border-background", s.fill)} style={{ height: `${(s.value / total) * 100}%` }} />
                    ) : null
                  )}
                </span>
                <span
                  aria-hidden
                  className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 hidden w-max -translate-x-1/2 rounded-md bg-popover px-2.5 py-2 text-xs text-popover-foreground shadow-md ring-1 ring-foreground/10 group-hover:block group-focus-visible:block"
                >
                  {c.tooltip}
                </span>
              </li>
            )
          })}
        </ul>
      </div>
      <span aria-hidden />
      <div aria-hidden className="flex justify-around gap-1 pt-1.5">
        {columns.map((c) => (
          <span key={c.key} className="flex-1 text-center text-[11px] text-muted-foreground tabular-nums">
            {c.label}
          </span>
        ))}
      </div>
    </div>
  )
}
