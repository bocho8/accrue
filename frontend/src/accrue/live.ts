// Placeholder for the adapter over the off-chain library. Each method fails
// loudly so a misconfigured build can't pass off empty screens as real data.

import type { AccrueClient } from "./client"

function notWired(method: string): never {
  throw new Error(`Live client is not wired yet (${method}). Set VITE_ACCRUE_CLIENT=mock to use demo data.`)
}

export class LiveAccrueClient implements AccrueClient {
  readonly kind = "live" as const

  async listCampaigns() { return notWired("listCampaigns") }
  async getCampaign() { return notWired("getCampaign") }
  async listFundingAssets() { return notWired("listFundingAssets") }
  async quoteFee() { return notWired("quoteFee") }
  async createCampaign() { return notWired("createCampaign") }
  async publishEpoch() { return notWired("publishEpoch") }
  async claim() { return notWired("claim") }
  async topUp() { return notWired("topUp") }
  async closeCampaign() { return notWired("closeCampaign") }
  async listAllocations() { return notWired("listAllocations") }
  async listGrants() { return notWired("listGrants") }
  async claimGrant() { return notWired("claimGrant") }
}
