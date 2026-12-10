import { useEffect, useState } from "react"

// Hash routes: a handful of screens don't justify a router dependency, and hash URLs
// work from any static host without rewrite rules.
export type Route =
  | { name: "home" }
  | { name: "sponsor" }
  | { name: "create" }
  | { name: "campaign"; id: string }
  | { name: "participant" }
  | { name: "report"; id: string }
  | { name: "not-found" }

export function parseRoute(hash: string): Route {
  const path = hash.replace(/^#/, "") || "/"
  if (path === "/") return { name: "home" }
  if (path === "/sponsor") return { name: "sponsor" }
  if (path === "/sponsor/new") return { name: "create" }
  const m = path.match(/^\/sponsor\/campaigns\/([0-9a-f]+)$/)
  if (m) return { name: "campaign", id: m[1] }
  if (path === "/participant") return { name: "participant" }
  const r = path.match(/^\/c\/([0-9a-f]+)$/)
  if (r) return { name: "report", id: r[1] }
  return { name: "not-found" }
}

export const href = {
  home: "#/",
  sponsor: "#/sponsor",
  create: "#/sponsor/new",
  campaign: (id: string) => `#/sponsor/campaigns/${id}`,
  participant: "#/participant",
  /** Public campaign report. Needs no wallet. */
  report: (id: string) => `#/c/${id}`,
}

export function useRoute(): Route {
  const [route, setRoute] = useState(() => parseRoute(window.location.hash))
  useEffect(() => {
    const onChange = () => {
      setRoute(parseRoute(window.location.hash))
      window.scrollTo(0, 0)
    }
    window.addEventListener("hashchange", onChange)
    return () => window.removeEventListener("hashchange", onChange)
  }, [])
  return route
}
