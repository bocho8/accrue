import type { ReactNode } from "react"
import { cn } from "@/lib/utils"

// The segment palette. Green means money: solid = done, lighter = waiting.
// Grey and ink mean time and fees: rest = not yet, elapsed = time gone by,
// fee = protocol fee. Patterns mark spans where nothing moves: hatch for a
// cliff or a no-publish window, grace for the wait before recovery.
export const tone = {
  done: "bg-primary",
  waiting: "bg-primary/60",
  rest: "bg-foreground/10",
  elapsed: "bg-foreground/25",
  fee: "bg-foreground/70",
  hatch: "hatch bg-foreground/5",
  grace: "grace bg-foreground/5",
} as const

export type Tone = keyof typeof tone

export interface Segment {
  key: string
  /** Share of the bar, any unit. Segments are scaled to their sum. */
  value: number
  tone: Tone
}

/** Fractions of a bigint total as numbers, precise to 1e-6 without converting the bigint. */
export function share(part: bigint, total: bigint): number {
  if (total <= 0n) return 0
  return Number((part * 1_000_000n) / total) / 1_000_000
}

/**
 * A stacked horizontal bar. It is one image to assistive tech, so `label`
 * must say in words what the segments show.
 */
export function StackedBar({
  segments,
  label,
  className,
  children,
  decorative = false,
}: {
  segments: Segment[]
  label: string
  /** Hidden from assistive tech when the surrounding text already says the same. */
  decorative?: boolean
  className?: string
  /** Markers positioned over the bar. */
  children?: ReactNode
}) {
  const sum = segments.reduce((s, x) => s + Math.max(0, x.value), 0)
  return (
    <div {...(decorative ? { "aria-hidden": true } : { role: "img", "aria-label": label })} className={cn("relative h-3 w-full", className)}>
      {/* A 2px surface gap between touching segments keeps neighbours apart without an outline. */}
      <div className="flex h-full w-full overflow-hidden rounded-full bg-foreground/10 [&>*+*]:border-l-2 [&>*+*]:border-background">
        {sum > 0 &&
          segments.map((s) =>
            s.value > 0 ? <div key={s.key} className={cn("h-full bg-clip-padding", tone[s.tone])} style={{ width: `${(s.value / sum) * 100}%` }} /> : null
          )}
      </div>
      {children}
    </div>
  )
}

/** A vertical line over a bar at `at` (0 to 1), with an optional caption under it. */
export function Marker({
  at,
  caption,
  variant = "solid",
  align = "auto",
}: {
  at: number
  caption?: ReactNode
  variant?: "solid" | "dashed" | "accent"
  align?: "auto" | "start" | "end"
}) {
  const pos = Math.min(1, Math.max(0, at))
  const side = align === "auto" ? (pos > 0.85 ? "end" : pos < 0.15 ? "start" : "center") : align
  return (
    <div aria-hidden className="pointer-events-none absolute -top-1.5 -bottom-1.5" style={{ left: `${pos * 100}%` }}>
      <div
        className={cn(
          "h-full -translate-x-1/2 border-l-2",
          variant === "solid" && "border-foreground",
          variant === "dashed" && "border-dashed border-foreground/60",
          variant === "accent" && "border-primary"
        )}
      />
      {caption && (
        <div
          className={cn(
            "absolute top-full mt-1 text-[11px] leading-tight whitespace-nowrap text-muted-foreground tabular-nums",
            side === "center" && "-translate-x-1/2 text-center",
            side === "end" && "right-0 text-right",
            side === "start" && "left-0"
          )}
        >
          {caption}
        </div>
      )}
    </div>
  )
}

/** The legend's colour key. A 1px ink ring keeps light swatches at 3:1 against the page. */
export function Swatch({ tone: t, className }: { tone: Tone; className?: string }) {
  return <span aria-hidden className={cn("size-2.5 shrink-0 rounded-[3px] ring-1 ring-foreground/30", tone[t], className)} />
}

/** The key for a dashed time marker, drawn the way the marker is. */
export function DashedSwatch() {
  return <span aria-hidden className="h-3 w-0 shrink-0 border-l-2 border-dashed border-foreground/60" />
}

export interface LegendItem {
  key: string
  tone?: Tone
  /** Replaces the tone swatch, for keys that aren't a fill. */
  swatch?: ReactNode
  label: ReactNode
  value?: ReactNode
}

/** Swatch, one-word label and, when given, a big number under it. */
export function Legend({ items, className, hideValues = false }: { items: LegendItem[]; className?: string; hideValues?: boolean }) {
  return (
    <dl className={cn("flex flex-wrap gap-x-6 gap-y-3", className)}>
      {items.map((i) => (
        <div key={i.key} className="grid min-w-0 gap-0.5">
          <dt className="flex items-center gap-1.5 text-xs text-muted-foreground">
            {i.swatch ?? (i.tone && <Swatch tone={i.tone} />)}
            {i.label}
          </dt>
          {i.value !== undefined && (
            // Hidden values keep their line, so nothing moves when they appear.
            <dd className={cn("text-lg leading-tight font-semibold tabular-nums", hideValues && "invisible")}>{i.value}</dd>
          )}
        </div>
      ))}
    </dl>
  )
}
