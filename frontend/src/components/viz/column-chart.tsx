import { useRef, useState, type KeyboardEvent, type ReactNode } from "react"
import { useWidth } from "@/hooks/use-width"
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
  /** Drawn as a dashed outline with no fill: a value that isn't final, such as an unpublished epoch. */
  ghost?: boolean
  /** Shown on hover and focus. */
  tooltip: ReactNode
  /** What a screen reader hears for the column, starting with its axis label. */
  description: string
}

const compact = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 })
const full = new Intl.NumberFormat("en-US", { maximumFractionDigits: 2 })

/** Narrower than this, axis labels collide, so only every nth one shows. */
export const MIN_LABEL_WIDTH = 24
/** The smallest visible segment, so a tiny but real amount still shows. */
const MIN_SEGMENT = 2
/** The surface gap between stacked segments. */
const GAP = 2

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
  if (top >= 10_000) return compact.format(n)
  if (top >= 10 || top <= 0) return full.format(n)
  // Small axes need decimals down to the tick step, or neighbours round to the same label.
  const digits = Math.min(8, Math.max(2, 2 - Math.floor(Math.log10(top))))
  return n.toLocaleString("en-US", { maximumFractionDigits: digits })
}

/** Show every nth axis label so each shown label gets at least `min` pixels. */
export function labelStep(columnWidth: number, min = MIN_LABEL_WIDTH): number {
  if (columnWidth <= 0) return 1
  return Math.max(1, Math.ceil(min / columnWidth))
}

/**
 * Segment heights in pixels, bottom first. Every non-zero segment gets at
 * least MIN_SEGMENT of fill, plus the gap above the one below it.
 */
export function segmentHeights(values: number[], top: number, height: number): number[] {
  let below = false
  return values.map((v) => {
    if (v <= 0) return 0
    const px = Math.max(MIN_SEGMENT, (v / top) * height) + (below ? GAP : 0)
    below = true
    return px
  })
}

/**
 * Columns on one value axis, stacked when a column has several segments, in
 * equal-width grid columns. One tab stop for the whole chart: arrow keys move
 * between columns, and each column shows its tooltip on hover and focus.
 */
export function ColumnChart({ columns, height = 160, className }: { columns: Column[]; height?: number; className?: string }) {
  const max = Math.max(0, ...columns.map((c) => c.segments.reduce((s, x) => s + Math.max(0, x.value), 0)))
  const ticks = niceTicks(max)
  const top = ticks[ticks.length - 1] || 1
  const plot = useRef<HTMLDivElement>(null)
  const width = useWidth(plot)
  const step = labelStep(width / Math.max(1, columns.length))
  const [active, setActive] = useState(0)
  const items = useRef<(HTMLLIElement | null)[]>([])
  const grid = { gridTemplateColumns: `repeat(${Math.max(1, columns.length)}, minmax(0, 1fr))` }
  const barWidth = columns.length <= 5 ? "max-w-14" : "max-w-6"

  function onKeyDown(e: KeyboardEvent) {
    const last = columns.length - 1
    const next = e.key === "ArrowRight" ? Math.min(last, active + 1) : e.key === "ArrowLeft" ? Math.max(0, active - 1) : e.key === "Home" ? 0 : e.key === "End" ? last : null
    if (next === null) return
    e.preventDefault()
    setActive(next)
    items.current[next]?.focus()
  }

  return (
    <div className={cn("grid grid-cols-[auto_minmax(0,1fr)] gap-x-2", className)}>
      <div aria-hidden className="relative w-9" style={{ height }}>
        {ticks.map((t) => (
          <span key={t} className="absolute right-0 translate-y-1/2 text-[11px] leading-none text-muted-foreground tabular-nums" style={{ bottom: `${(t / top) * 100}%` }}>
            {formatTick(t, top)}
          </span>
        ))}
      </div>
      <div ref={plot} className="relative min-w-0" style={{ height }}>
        {ticks.map((t) => (
          <span key={t} aria-hidden className="absolute inset-x-0 border-t border-foreground/10" style={{ bottom: `${(t / top) * 100}%` }} />
        ))}
        <ul className="absolute inset-0 grid items-end gap-x-[min(4px,15%)]" style={grid} onKeyDown={onKeyDown}>
          {columns.map((c, i) => {
            const heights = segmentHeights(c.segments.map((s) => s.value), top, height)
            const total = heights.reduce((s, x) => s + x, 0)
            const side = columns.length > 2 && i < columns.length / 3 ? "start" : columns.length > 2 && i >= (columns.length * 2) / 3 ? "end" : "center"
            return (
              <li
                key={c.key}
                ref={(el) => {
                  items.current[i] = el
                }}
                className="group relative flex h-full min-w-0 justify-center outline-none"
                tabIndex={i === Math.min(active, columns.length - 1) ? 0 : -1}
                aria-label={c.description}
                onFocus={() => setActive(i)}
              >
                <span className="absolute inset-0 rounded-md group-hover:bg-foreground/5 group-focus-visible:ring-3 group-focus-visible:ring-ring/50" aria-hidden />
                {c.ghost ? (
                  <span aria-hidden className={cn("relative mt-auto w-full rounded-t-[4px] border-2 border-b-0 border-dashed border-foreground/30", barWidth)} style={{ height: Math.max(MIN_SEGMENT, total) }} />
                ) : (
                  <span aria-hidden className={cn("relative mt-auto flex w-full flex-col-reverse overflow-hidden rounded-t-[4px]", barWidth)} style={{ height: total }}>
                    {c.segments.map((s, j) =>
                      heights[j] > 0 ? (
                        <span key={s.key} className={cn("w-full shrink-0 bg-clip-padding [&:not(:first-child)]:border-b-2 [&:not(:first-child)]:border-background", s.fill)} style={{ height: heights[j] }} />
                      ) : null
                    )}
                  </span>
                )}
                <span
                  aria-hidden
                  className={cn(
                    "pointer-events-none absolute bottom-full z-10 mb-1 hidden w-max max-w-[min(16rem,80vw)] rounded-md bg-popover px-2.5 py-2 text-xs text-popover-foreground shadow-md ring-1 ring-foreground/10 group-hover:block group-focus-visible:block",
                    side === "center" && "left-1/2 -translate-x-1/2",
                    side === "start" && "left-0",
                    side === "end" && "right-0"
                  )}
                >
                  {c.tooltip}
                </span>
              </li>
            )
          })}
        </ul>
      </div>
      <span aria-hidden />
      {/* Thinned labels may be wider than their column, so they sit centred over it; the row clips at the chart's edges. */}
      <div aria-hidden className="grid h-[1.375rem] gap-x-[min(4px,15%)] overflow-hidden pt-1.5" style={grid}>
        {columns.map((c, i) => (
          <span key={c.key} className="relative min-w-0">
            {i % step === 0 && (
              <span className={cn("absolute top-0 text-[11px] leading-none whitespace-nowrap text-muted-foreground tabular-nums", step === 1 ? "inset-x-0 overflow-hidden text-center" : i === 0 ? "left-0" : i >= columns.length - step ? "right-0" : "left-1/2 -translate-x-1/2")}>
                {c.label}
              </span>
            )}
          </span>
        ))}
      </div>
    </div>
  )
}
