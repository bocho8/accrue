import { useEffect, type RefObject } from "react"

/**
 * When the focused element disappears, such as a Publish button replaced by
 * its transaction link or a Retry button replaced by the content it loaded,
 * focus would drop to the page. This moves it to what replaced the element:
 * a `[data-focus-rescue]` element in the same section, else the section's
 * heading, else the page heading.
 */
export function useFocusRescue(root: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = root.current
    if (!el) return
    let last: Element | null = null
    let section: Element | null = null
    const onFocus = (e: FocusEvent) => {
      last = e.target as Element
      section = last.closest("section")
    }
    const observer = new MutationObserver(() => {
      if (!last || last.isConnected) return
      const active = document.activeElement
      if (active && active !== document.body) return
      const scope = section?.isConnected ? section : null
      const target = (scope?.querySelector<HTMLElement>("[data-focus-rescue]") ?? scope?.querySelector<HTMLElement>("h2[tabindex]") ?? el.querySelector<HTMLElement>("h1[tabindex]")) || null
      last = null
      target?.focus()
    })
    el.addEventListener("focusin", onFocus)
    observer.observe(el, { childList: true, subtree: true })
    return () => {
      el.removeEventListener("focusin", onFocus)
      observer.disconnect()
    }
  }, [root])
}
