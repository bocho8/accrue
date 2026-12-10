import { useRef, type ReactNode } from "react"
import { useWidth } from "@/hooks/use-width"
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

type Align = "start" | "center" | "end"
interface Placement {
  /** Far rows sit one line further from the bar than near rows. */
  far: boolean
  align: Align
}

const ROW = 14
const TICK = 6
const BAR = 12

function edgeAlign(p: number): Align {
  return p > 0.82 ? "end" : p < 0.18 ? "start" : "center"
}

function extent(pos: number, align: Align, w: number): [number, number] {
  return align === "center" ? [pos - w / 2, pos + w / 2] : align === "end" ? [pos - w, pos] : [pos, pos + w]
}

/**
 * Places labels on one side of the bar. `labelWidth` is a label's width as a
 * share of the bar. When two would overlap, the nearer one turns away from
 * its neighbour and the other moves one row out, so neither label sits on
 * the other's line.
 */
export function placeLabels(items: { key: string; pos: number }[], labelWidth: number): Map<string, Placement> {
  const sorted = [...items].sort((a, b) => a.pos - b.pos)
  const out = new Map<string, Placement>()
  sorted.forEach((it, i) => {
    out.set(it.key, { far: false, align: edgeAlign(it.pos) })
    if (i === 0) return
    const prev = sorted[i - 1]
    const prevPlace = out.get(prev.key)!
    if (prevPlace.far) return
    const [, prevRight] = extent(prev.pos, prevPlace.align, labelWidth)
    const [left] = extent(it.pos, edgeAlign(it.pos), labelWidth)
    if (prevRight + labelWidth * 0.08 < left) return
    if (prev.pos >= 0.15) {
      out.set(prev.key, { far: false, align: "end" })
      out.set(it.key, { far: true, align: edgeAlign(it.pos) })
    } else {
      out.set(prev.key, { far: true, align: prevPlace.align })
      out.set(it.key, { far: false, align: "start" })
    }
  })
  return out
}

/**
 * Which captions to keep so none overlap. The first and last stay unless
 * they touch each other, the last turns to end at the bar's end, and an inner caption that would
 * touch a neighbour is dropped. `labelWidth` is a caption's width as a share
 * of the bar. Dropped dates stay in the timeline's accessible label.
 */
export function thinCaptions(items: { key: string; pos: number }[], labelWidth: number): Map<string, Placement> {
  const sorted = [...items].sort((a, b) => a.pos - b.pos)
  const out = new Map<string, Placement>()
  if (sorted.length === 0) return out
  const gap = labelWidth * 0.1
  const lastIndex = sorted.length - 1
  const last = sorted[lastIndex]
  const lastAlign: Align = last.pos > 0.82 ? "end" : edgeAlign(last.pos)
  const [lastLeft] = extent(last.pos, lastAlign, labelWidth)
  let prevRight = -Infinity
  sorted.forEach((it, i) => {
    const align: Align = i === lastIndex ? lastAlign : edgeAlign(it.pos)
    const [left, right] = extent(it.pos, align, labelWidth)
    const inner = i > 0 && i < lastIndex
    if (inner && (left < prevRight + gap || right + gap > lastLeft)) return
    // The last date wins over a first date it would touch.
    if (i === lastIndex && i > 0 && left < prevRight + gap) out.clear()
    out.set(it.key, { far: false, align })
    prevRight = right
  })
  return out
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
  const ref = useRef<HTMLDivElement>(null)
  const width = useWidth(ref)
  // Labels collide by pixels, not by fraction: a flag is about a word wide, a caption a date.
  const flags = placeLabels(markers.filter((m) => m.flag).map((m) => ({ key: m.key, pos: pos(m.at) })), 56 / width)
  const captions = thinCaptions(markers.filter((m) => m.caption).map((m) => ({ key: m.key, pos: pos(m.at) })), 74 / width)
  const flagRows = flags.size === 0 ? 0 : [...flags.values()].some((p) => p.far) ? 2 : 1
  const captionRows = captions.size === 0 ? 0 : [...captions.values()].some((p) => p.far) ? 2 : 1
  const barTop = flagRows ? flagRows * ROW + TICK : 0
  const barBottom = barTop + BAR
  const height = barBottom + (captionRows ? captionRows * ROW + TICK + 2 : 0)

  return (
    <div ref={ref} role="img" aria-label={label} className={cn("relative", className)} style={{ height }}>
      <div className="absolute inset-x-0 overflow-hidden rounded-full bg-foreground/10" style={{ top: barTop, height: BAR }}>
        {zones.map((z) => {
          const a = pos(z.from)
          const b = pos(z.to)
          if (b <= a) return null
          return <div key={z.key} className={cn("absolute inset-y-0", tone[z.tone])} style={{ left: `${a * 100}%`, width: `${(b - a) * 100}%` }} />
        })}
      </div>
      {markers.map((m) => {
        const p = pos(m.at)
        const flag = flags.get(m.key)
        const caption = captions.get(m.key)
        // A flagged line starts under its flag; a far caption pulls the line down to it.
        const lineTop = flag ? (flagRows === 2 && !flag.far ? ROW : 0) + ROW : Math.max(0, barTop - TICK)
        const lineBottom = barBottom + TICK + (caption?.far ? ROW : 0)
        const place = (a: Align) =>
          cn(
            "absolute text-[11px] leading-[14px] whitespace-nowrap tabular-nums",
            a === "center" && "-translate-x-1/2",
            a === "end" && "right-0 text-right",
            a === "start" && "left-0"
          )
        return (
          <div key={m.key} aria-hidden className="pointer-events-none absolute inset-y-0" style={{ left: `${p * 100}%` }}>
            {m.flag && flag && (
              <div className={cn(place(flag.align), "font-medium")} style={{ top: flagRows === 2 && !flag.far ? ROW : 0 }}>
                {m.flag}
              </div>
            )}
            <div
              className={cn(
                "absolute -translate-x-1/2 border-l-2",
                m.variant === "dashed" ? "border-dashed border-foreground/60" : m.variant === "accent" ? "border-primary" : "border-foreground"
              )}
              style={{ top: lineTop, height: lineBottom - lineTop }}
            />
            {m.caption && caption && (
              <div className={cn(place(caption.align), "text-muted-foreground")} style={{ top: barBottom + TICK + 2 + (caption.far ? ROW : 0) }}>
                {m.caption}
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}
