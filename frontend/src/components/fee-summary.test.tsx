import { fireEvent, render, screen, waitFor } from "@testing-library/react"
import { describe, expect, it } from "vitest"
import { AccrueProvider } from "@/accrue/context"
import { MockAccrueClient } from "@/accrue/mock"
import { CreateCampaignForm } from "@/screens/sponsor/create-campaign"
import { TxProvider } from "@/hooks/use-tx"
import { WalletProvider } from "@/wallet/wallet"
import { FeeSummary } from "./fee-summary"

const DEMO = { kind: "token" as const, policyId: "aa", assetName: "44454d4f", ticker: "DEMO", decimals: 6 }

function renderWithClient(ui: React.ReactElement) {
  return render(<AccrueProvider client={new MockAccrueClient({ latency: 0 })}>{ui}</AccrueProvider>)
}

describe("FeeSummary", () => {
  it("splits the total into reward pool and protocol fee", () => {
    renderWithClient(
      <FeeSummary asset={DEMO} quote={{ amount: 250_000_000_000n, fee: 2_500_000_000n, feeBps: 100, total: 252_500_000_000n }} />
    )
    expect(screen.getByText("Protocol fee 1%").nextSibling?.textContent).toBe("2,500")
    expect(screen.getByText("Reward pool").nextSibling?.textContent).toBe("250,000")
    expect(screen.getByTestId("fee-total").textContent).toBe("252,500 DEMO")
    expect(
      screen.getByRole("img", {
        name: "250,000 DEMO to the reward pool plus 2,500 DEMO protocol fee (1%), 252,500 DEMO in total.",
      })
    ).toBeTruthy()
  })

  it("shows zero until there is an amount", () => {
    renderWithClient(<FeeSummary asset={DEMO} quote={null} />)
    expect(screen.getByTestId("fee-total").textContent).toBe("0 DEMO")
    expect(screen.getByRole("img", { name: "Enter an amount to see the protocol fee." })).toBeTruthy()
  })
})

describe("create campaign form", () => {
  it("quotes the protocol fee as the sponsor types, before signing", async () => {
    const client = new MockAccrueClient({ latency: 0 })
    const assets = await client.listFundingAssets()
    render(
      <AccrueProvider client={client}>
        <WalletProvider>
          <TxProvider>
            <CreateCampaignForm assets={assets} canSign />
          </TxProvider>
        </WalletProvider>
      </AccrueProvider>
    )

    fireEvent.change(screen.getByLabelText("Reward pool"), { target: { value: "1,000.5" } })

    await waitFor(() => expect(screen.getByTestId("fee-total").textContent).toBe("1,010.505 DEMO"))
    expect(screen.getByText("Protocol fee 1%").nextSibling?.textContent).toBe("10.005")
    expect(screen.getByRole("button", { name: "Sign and create" })).toBeTruthy()
  })

  it("rejects a comma that isn't a thousands separator instead of reading 12,34 as 1234", async () => {
    const client = new MockAccrueClient({ latency: 0 })
    const assets = await client.listFundingAssets()
    render(
      <AccrueProvider client={client}>
        <WalletProvider>
          <TxProvider>
            <CreateCampaignForm assets={assets} canSign />
          </TxProvider>
        </WalletProvider>
      </AccrueProvider>
    )
    const field = screen.getByLabelText("Reward pool")
    fireEvent.change(field, { target: { value: "12,34" } })
    fireEvent.blur(field)
    expect(await screen.findByText("Commas go between groups of three digits, as in 1,250.5.")).toBeTruthy()
    expect(screen.getByTestId("fee-total").textContent).toBe("0 DEMO")
  })
})
