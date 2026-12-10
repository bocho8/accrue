import { ChevronDown, Wallet } from "lucide-react"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import { shorten } from "@/lib/format"
import { DEMO_ID, useWallet } from "@/wallet/wallet"

export function ConnectWallet({ size = "default" }: { size?: "default" | "lg" }) {
  const { status, wallet, installed, demoAvailable, connect, disconnect } = useWallet()

  if (wallet) {
    return (
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button variant="outline" size={size} />}>
          <Wallet aria-hidden />
          <span className="font-mono text-xs">{shorten(wallet.address, 9, 4)}</span>
          <ChevronDown aria-hidden />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-60">
          <DropdownMenuGroup>
            <DropdownMenuLabel>{wallet.name}</DropdownMenuLabel>
            <DropdownMenuItem onSelect={() => navigator.clipboard?.writeText(wallet.address)}>
              Copy address
            </DropdownMenuItem>
          </DropdownMenuGroup>
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={disconnect}>Disconnect</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    )
  }

  const wallets = installed()
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button size={size} disabled={status === "connecting"} />}>
        <Wallet aria-hidden />
        {status === "connecting" ? "Connecting…" : "Connect wallet"}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        {wallets.length === 0 && (
          <p className="px-1.5 py-1 text-sm text-muted-foreground">
            No Cardano wallet extension found. Install Eternl, Lace or another CIP-30 wallet.
          </p>
        )}
        {wallets.map((w) => (
          <DropdownMenuItem key={w.id} onSelect={() => connect(w.id)}>
            {w.icon ? <img src={w.icon} alt="" width={16} height={16} className="size-4" /> : <Wallet aria-hidden />}
            {w.name}
          </DropdownMenuItem>
        ))}
        {demoAvailable && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => connect(DEMO_ID)}>Use demo wallet</DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
