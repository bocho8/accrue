import { Legend } from "./bar"
import { Timeline } from "./timeline"

const plural = (n: number) => `${n} ${n === 1 ? "day" : "days"}`

/**
 * One grant's life in days after publish: the cliff, the linear vesting ramp,
 * and the wait until the sponsor may recover. Redraws as the inputs change.
 */
export function SchedulePreview({ cliff, duration, recovery }: { cliff: number; duration: number; recovery: number }) {
  const total = Math.max(1, cliff + duration + recovery)
  const c = (cliff / total) * 100
  const e = ((cliff + duration) / total) * 100
  const label = `Each grant: ${cliff > 0 ? `${plural(cliff)} cliff, then ` : ""}vests over ${plural(duration)}. The sponsor may recover what is left ${plural(recovery)} after vesting ends.`

  return (
    <div className="grid gap-3">
      <div>
        <svg aria-hidden viewBox="0 0 100 32" preserveAspectRatio="none" className="h-16 w-full overflow-visible">
          <path d={`M0,32 L${c},32 L${e},2 L100,2 L100,32 Z`} className="fill-primary/12" />
          <polyline
            points={`0,32 ${c},32 ${e},2 100,2`}
            fill="none"
            vectorEffect="non-scaling-stroke"
            strokeWidth={2}
            strokeLinejoin="round"
            className="stroke-primary"
          />
        </svg>
      </div>
      <Timeline
        label={label}
        from={0}
        to={total}
        zones={[
          { key: "cliff", from: 0, to: cliff, tone: "hatch" },
          { key: "vesting", from: cliff, to: cliff + duration, tone: "waiting" },
          { key: "recovery", from: cliff + duration, to: total, tone: "grace" },
        ]}
      />
      <Legend
        items={[
          { key: "cliff", tone: "hatch", label: "Cliff" },
          { key: "vesting", tone: "waiting", label: "Vesting" },
          { key: "recovery", tone: "grace", label: "Until recovery" },
        ]}
      />
    </div>
  )
}
