// Placeholder for the adapter over the off-chain library. Each method fails
// loudly so a misconfigured build can't pass off empty screens as real data.
// The chain provider is already resolved from .env, so a bad key shows up as
// its own error before anything else.

import { config } from "@/config"
import type { AccrueClient } from "./client"
import { createProvider, type MeshProvider } from "./provider"

function notWired(method: string): never {
  throw new Error(`Live client is not wired yet (${method}). Set VITE_ACCRUE_CLIENT=mock to use demo data.`)
}

export class LiveAccrueClient implements AccrueClient {
  readonly kind = "live" as const
  private providerPromise: Promise<MeshProvider> | null = null

  /** The Mesh provider from VITE_PROVIDER and VITE_PROVIDER_KEY, built on first use. */
  provider(): Promise<MeshProvider> {
    if (!config.provider.ok) return Promise.reject(new Error(config.provider.error))
    this.providerPromise ??= createProvider(config.provider.settings)
    return this.providerPromise
  }

  private async fail(method: string): Promise<never> {
    await this.provider()
    return notWired(method)
  }

  listCampaigns() { return this.fail("listCampaigns") }
  getCampaign() { return this.fail("getCampaign") }
  listFundingAssets() { return this.fail("listFundingAssets") }
  quoteFee() { return this.fail("quoteFee") }
  createCampaign() { return this.fail("createCampaign") }
  publishEpoch() { return this.fail("publishEpoch") }
  claim() { return this.fail("claim") }
  topUp() { return this.fail("topUp") }
  closeCampaign() { return this.fail("closeCampaign") }
  listAllocations() { return this.fail("listAllocations") }
  listGrants() { return this.fail("listGrants") }
  claimGrant() { return this.fail("claimGrant") }
  listRecoverableGrants() { return this.fail("listRecoverableGrants") }
  recoverGrant() { return this.fail("recoverGrant") }
  getCampaignReport() { return this.fail("getCampaignReport") }
  async fetchAllocationFile(url: string) {
    const res = await fetch(url)
    if (!res.ok) throw new Error(`The allocation file returned HTTP ${res.status}.`)
    return new Uint8Array(await res.arrayBuffer())
  }
}
