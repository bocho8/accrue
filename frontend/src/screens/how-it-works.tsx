import type { ReactNode } from "react"
import { Marker, StackedBar } from "@/components/viz/bar"
import { cn } from "@/lib/utils"

/** A project funds a reward pool: the pool bar, mostly full. */
function PoolVisual() {
  return (
    <StackedBar
      decorative
      label=""
      className="h-4"
      segments={[
        { key: "pool", value: 0.7, tone: "done" },
        { key: "rest", value: 0.3, tone: "rest" },
      ]}
    />
  )
}

/** People earn by using the project: a few dots lit. */
function EarnVisual() {
  const lit = new Set([1, 4, 6, 9, 12, 13])
  return (
    <span className="grid w-full grid-cols-8 justify-items-center gap-y-2.5 py-1">
      {Array.from({ length: 16 }, (_, i) => (
        <span key={i} className={cn("size-3.5 rounded-full", lit.has(i) ? "bg-primary" : "bg-foreground/10")} />
      ))}
    </span>
  )
}

/** Rewards unlock a little every day: a grant bar filled up to Now. */
function UnlockVisual() {
  return (
    <StackedBar
      decorative
      label=""
      className="h-4"
      segments={[
        { key: "unlocked", value: 0.55, tone: "done" },
        { key: "locked", value: 0.45, tone: "rest" },
      ]}
    >
      <Marker at={0.55} />
      <span className="absolute bottom-full left-[55%] mb-2.5 -translate-x-1/2 text-xs leading-none font-medium">Now</span>
    </StackedBar>
  )
}

const steps: { visual: ReactNode; line: string }[] = [
  { visual: <PoolVisual />, line: "A project funds a reward pool" },
  { visual: <EarnVisual />, line: "People earn by using the project" },
  { visual: <UnlockVisual />, line: "Rewards unlock a little every day" },
]

/**
 * How Accrue works in three pictures on one line. The pictures are opaque,
 * so the line shows only between them. Screen readers get the steps as a list.
 */
export function HowItWorks() {
  return (
    <section aria-labelledby="how-heading" className="grid gap-6">
      <h2 id="how-heading" className="text-base font-semibold">
        How it works
      </h2>
      <ol className="sr-only">
        {steps.map((s) => (
          <li key={s.line}>{s.line}.</li>
        ))}
      </ol>
      <div aria-hidden className="relative">
        <span className="absolute top-10 bottom-10 left-20 w-px bg-foreground/25 md:right-[16.67%] md:bottom-auto md:left-[16.67%] md:h-px md:w-auto" />
        <ol className="relative grid gap-y-10 md:grid-cols-3 md:gap-x-16">
          {steps.map((s) => (
            <li key={s.line} className="grid grid-cols-[10rem_minmax(0,1fr)] items-center gap-x-6 md:grid-cols-1 md:items-start md:gap-y-4">
              <span className="flex h-20 items-center">
                <span className="flex w-full items-center rounded-full bg-background">{s.visual}</span>
              </span>
              <span className="text-sm text-muted-foreground">{s.line}</span>
            </li>
          ))}
        </ol>
      </div>
    </section>
  )
}
