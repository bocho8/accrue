import type { ComponentProps } from "react"
import { Input } from "@/components/ui/input"
import { cn } from "@/lib/utils"

/**
 * A decimal amount field with the asset's ticker inside its right edge. Long
 * tickers truncate instead of running under the digits.
 */
export function AmountInput({ ticker, className, ...props }: ComponentProps<typeof Input> & { ticker?: string }) {
  return (
    <div className="relative">
      <Input inputMode="decimal" autoComplete="off" {...props} className={cn("h-10 pr-20 text-lg tabular-nums md:text-lg", className)} />
      {ticker && (
        <span aria-hidden title={ticker} className="pointer-events-none absolute inset-y-0 right-2.5 flex items-center text-sm text-muted-foreground">
          <span className="block max-w-16 truncate">{ticker}</span>
        </span>
      )}
    </div>
  )
}
