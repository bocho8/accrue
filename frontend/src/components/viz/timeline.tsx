import type { ReactNode } from "react"
import { cn } from "@/lib/utils"
import { tone, type Tone } from "./bar"

export interface Zone {
  key: string
  from: number
  to: number
  tone: Tone
}

export interface TimeMarker {
  key: string
  at: number
  variant?: "solid" | "dashed" | "accent"
  /** Shown above the bar. Keep it to a word. */
  flag?: ReactNode
  /** Shown below the bar, usually a date. */
  caption?: ReactNode
}

/**
 * A time axis drawn as a bar. Zones colour spans of time; markers pin moments
 * such as now or a deadline. The whole thing is one image to assistive tech,
 * described by `label`.
 */
export function Timeline({
  from,
  to,
  zones,
  markers = [],
  label,
  className,
}: {
  from: number
  to: number
  zones: Zone[]
  markers?: TimeMarker[]
  label: string
  className?: string
}) {
  const span = Math.max(1, to - from)
  const pos = (t: number) => Math.min(1, Math.max(0, (t - from) / span))
  const hasFlags = markers.some((m) => m.flag)
  const hasCaptions = markers.some((m) => m.caption)

  return (
    <div role="img" aria-label={label} className={cn("relative", hasFlags && "pt-5", hasCaptions && "pb-6", className)}>
      <div className="relative h-3 overflow-hidden rounded-full bg-foreground/10">
        {zones.map((z) => {
          const a = pos(z.from)
          const b = pos(z.to)
          if (b <= a) return null
          return <div key={z.key} className={cn("absolute inset-y-0", tone[z.tone])} style={{ left: `${a * 100}%`, width: `${(b - a) * 100}%` }} />
        })}
      </div>
      {markers.map((m) => {
        const p = pos(m.at)
        const edge = p > 0.82 ? "end" : p < 0.18 ? "start" : "center"
        const place = cn(
          "absolute text-[11px] leading-tight whitespace-nowrap tabular-nums",
          edge === "center" && "-translate-x-1/2",
          edge === "end" && "right-0 text-right",
          edge === "start" && "left-0"
        )
        return (
          <div key={m.key} aria-hidden className="pointer-events-none absolute top-0 bottom-0" style={{ left: `${p * 100}%` }}>
            {m.flag && <div className={cn(place, "top-0 font-medium")}>{m.flag}</div>}
            <div
              className={cn(
                "absolute h-6 -translate-x-1/2 border-l-2",
                hasFlags ? "top-3.5" : "-top-1.5",
                m.variant === "dashed" ? "border-dashed border-foreground/50" : m.variant === "accent" ? "border-primary" : "border-foreground"
              )}
            />
            {m.caption && <div className={cn(place, "bottom-0 text-muted-foreground")}>{m.caption}</div>}
          </div>
        )
      })}
    </div>
  )
}
