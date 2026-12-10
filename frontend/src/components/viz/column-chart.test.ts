import { describe, expect, it } from "vitest"
import { formatTick, labelStep, niceTicks, segmentHeights } from "./column-chart"

describe("labelStep", () => {
  it("shows every label when columns are wide enough", () => {
    expect(labelStep(40)).toBe(1)
    expect(labelStep(24)).toBe(1)
  })

  it("shows every nth label when columns are narrow, such as 50 epochs at phone width", () => {
    expect(labelStep(12)).toBe(2)
    expect(labelStep(5.5)).toBe(5)
  })
})

describe("segmentHeights", () => {
  it("keeps a tiny non-zero segment visible at 2px", () => {
    const [a, b] = segmentHeights([1_000_000, 1], 1_000_000, 100)
    expect(a).toBe(100)
    expect(b).toBe(4) // 2px fill plus the 2px gap
  })

  it("draws nothing for zero", () => {
    expect(segmentHeights([0, 5], 10, 100)).toEqual([0, 50])
  })
})

describe("formatTick small axes", () => {
  it("keeps neighbouring ticks distinct", () => {
    const ticks = niceTicks(0.01)
    const labels = ticks.map((t) => formatTick(t, ticks[ticks.length - 1]))
    expect(new Set(labels).size).toBe(labels.length)
  })
  it("keeps two decimals on ordinary axes", () => {
    expect(formatTick(2.5, 5)).toBe("2.5")
  })
})
