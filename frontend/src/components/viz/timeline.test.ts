import { describe, expect, it } from "vitest"
import { placeLabels, thinCaptions } from "./timeline"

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

describe("thinCaptions", () => {
  it("keeps every date when there is room", () => {
    const p = thinCaptions([{ key: "a", pos: 0 }, { key: "b", pos: 0.5 }, { key: "c", pos: 1 }], 0.1)
    expect([...p.keys()]).toEqual(["a", "b", "c"])
  })

  it("drops a middle date that would touch its neighbour at phone width, keeping first and last", () => {
    // A 310px bar with 74px dates: the vesting start sits 17px after the cliff start.
    const p = thinCaptions([{ key: "cliff", pos: 0 }, { key: "start", pos: 0.055 }, { key: "end", pos: 0.76 }, { key: "recovery", pos: 1 }], 74 / 310)
    expect(p.has("cliff")).toBe(true)
    expect(p.has("start")).toBe(false)
    expect(p.has("end")).toBe(false)
    expect(p.get("recovery")).toEqual({ far: false, align: "end" })
  })

  it("never stacks a caption on a second row", () => {
    const p = thinCaptions([{ key: "a", pos: 0.3 }, { key: "b", pos: 0.33 }, { key: "c", pos: 0.36 }], 0.2)
    expect([...p.values()].every((x) => !x.far)).toBe(true)
    expect([...p.keys()]).toEqual(["c"])
  })
})
