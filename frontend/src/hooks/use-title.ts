import { useEffect } from "react"

/** Sets the browser tab title for the current screen, such as "DEMO campaign report · Accrue". */
export function useTitle(title: string | null) {
  useEffect(() => {
    document.title = title ? `${title} · Accrue` : "Accrue"
  }, [title])
}
