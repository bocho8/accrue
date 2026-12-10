import { useRef } from "react"
import { AccrueProvider, useAccrue } from "@/accrue/context"
import { ConnectWallet } from "@/components/connect-wallet"
import { TxStatus } from "@/components/tx-status"
import { useFocusRescue } from "@/hooks/use-focus-rescue"
import { useTitle } from "@/hooks/use-title"
import { TxProvider } from "@/hooks/use-tx"
import { Badge } from "@/components/ui/badge"
import { cn } from "@/lib/utils"
import { href, useRoute, type Route } from "@/router"
import { Landing } from "@/screens/landing"
import { ParticipantScreen } from "@/screens/participant/participant-screen"
import { CampaignReportScreen } from "@/screens/report/report-screen"
import { CampaignDetail } from "@/screens/sponsor/campaign-detail"
import { CampaignList } from "@/screens/sponsor/campaign-list"
import { CreateCampaign } from "@/screens/sponsor/create-campaign"
import { WalletProvider } from "@/wallet/wallet"

export function App() {
  return (
    <AccrueProvider>
      <WalletProvider>
        <TxProvider>
          <Shell />
        </TxProvider>
      </WalletProvider>
    </AccrueProvider>
  )
}

function Shell() {
  const route = useRoute()
  const client = useAccrue()
  const main = useRef<HTMLElement>(null)
  useFocusRescue(main)
  const section = route.name === "participant" ? "participant" : route.name === "home" || route.name === "not-found" || route.name === "report" ? null : "sponsor"

  return (
    <div className="mx-auto flex min-h-dvh max-w-5xl flex-col px-4 sm:px-6">
      <header className="flex flex-wrap items-center gap-x-6 gap-y-3 py-4">
        <a href={href.home} className="rounded-sm text-base font-semibold tracking-tight outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
          Accrue
        </a>
        <nav aria-label="Main" className="order-last -ml-2.5 flex w-full gap-1 sm:order-none sm:ml-0 sm:w-auto">
          <NavLink to={href.sponsor} active={section === "sponsor"}>Sponsor</NavLink>
          <NavLink to={href.participant} active={section === "participant"}>Participant</NavLink>
          {/* On phones the header row has no room, so the latest transaction sits at the end of the nav row. */}
          <span className="ml-auto flex items-center sm:hidden">
            <TxStatus />
          </span>
        </nav>
        <div className="ml-auto flex min-w-0 items-center gap-3">
          <span className="hidden sm:flex">
            <TxStatus />
          </span>
          {client.kind === "mock" && (
            <Badge variant="outline" title="Campaigns, Allocations and Grants on this page are demo data. Nothing is sent to the chain.">
              Demo data
            </Badge>
          )}
          <ConnectWallet />
        </div>
      </header>
      <main ref={main} className="flex-1 pt-4 pb-16 sm:pt-8">
        <Screen route={route} />
      </main>
    </div>
  )
}

function NavLink({ to, active, children }: { to: string; active: boolean; children: string }) {
  return (
    <a
      href={to}
      aria-current={active ? "page" : undefined}
      className={cn(
        "rounded-md px-2.5 py-1.5 text-sm text-muted-foreground transition-colors outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50",
        active && "bg-muted text-foreground"
      )}
    >
      {children}
    </a>
  )
}

function Screen({ route }: { route: Route }) {
  switch (route.name) {
    case "home":
      return <Landing />
    case "sponsor":
      return <CampaignList />
    case "create":
      return <CreateCampaign />
    case "campaign":
      // Keyed so a different campaign never shows the previous one's data while loading.
      return <CampaignDetail key={route.id} id={route.id} />
    case "participant":
      return <ParticipantScreen />
    case "report":
      return <CampaignReportScreen key={route.id} id={route.id} />
    case "not-found":
      return <NotFound />
  }
}

function NotFound() {
  useTitle("Page not found")
  return (
        <div className="grid gap-2">
          <h1 tabIndex={-1} className="text-2xl font-semibold tracking-tight outline-none">Page not found</h1>
          <p className="text-muted-foreground">
            Go to the <a className="underline underline-offset-4" href={href.sponsor}>Sponsor</a> or{" "}
            <a className="underline underline-offset-4" href={href.participant}>Participant</a> screen.
          </p>
        </div>
  )
}
