import { describe, expect, it } from "vitest"
import { placeLabels } from "./timeline"

describe("placeLabels", () => {
  it("keeps labels that are far apart on one row", () => {
    const p = placeLabels([{ key: "a", pos: 0.1 }, { key: "b", pos: 0.6 }], 0.14)
    expect([...p.values()].every((x) => !x.far)).toBe(true)
  })

  it("stacks two labels that would collide, so Deadline and Now don't read as DeadNow", () => {
    const p = placeLabels([{ key: "deadline", pos: 1 }, { key: "now", pos: 0.95 }], 0.14)
    expect(p.get("now")).toEqual({ far: false, align: "end" })
    expect(p.get("deadline")).toEqual({ far: true, align: "end" })
  })

  it("turns the right label away when the left one sits at the start", () => {
    const p = placeLabels([{ key: "a", pos: 0.02 }, { key: "b", pos: 0.08 }], 0.14)
    expect(p.get("a")?.far).toBe(true)
    expect(p.get("b")).toEqual({ far: false, align: "start" })
  })
})
