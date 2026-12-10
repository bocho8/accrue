// The AccrueClient over the off-chain library, reading and submitting through
// the provider from VITE_PROVIDER. Reads need no wallet. Transactions are
// built by the library and signed by the CIP-30 wallet the user connected.
//
// The off-chain package has its own client interface with a few differences:
// grants report `claimed` and are taken with `claimGrant`, and the report is
// one snapshot. This class maps those onto the frontend's interface and
// builds the per-epoch report from the campaign's transaction history.

import { config } from "@/config"
import type {
  AccrueClient,
  Allocation,
  Campaign,
  CampaignReport,
  ClaimResult,
  CloseResult,
  CreateCampaignInput,
  CreateCampaignResult,
  EpochState,
  FeeQuote,
  FundingAsset,
  Grant,
  RecoverableGrant,
  RecoverGrantResult,
  ShardTx,
  TopUpResult,
  TxResult,
  WithdrawResult,
} from "./client"
import { walletBridge } from "./live-wallet"
import { createProvider, type MeshProvider } from "./provider"

type OffChain = typeof import("@accrue/off-chain")
type OffChainClient = import("@accrue/off-chain").AccrueClient
type Deployment = import("@accrue/off-chain").Deployment
type ChainHistory = import("@accrue/off-chain").ChainHistory

const deployments = import.meta.glob<Deployment>("@accrue/deployments/*.json", { eager: true, import: "default" })

/** The deployment file for the configured network, copied so the client can add campaigns to it. */
function deploymentFor(network: string): Deployment {
  const found = Object.entries(deployments).find(([path]) => path.endsWith(`/${network}.json`))
  if (!found) throw new Error(`There is no deployment for ${network}. Set VITE_CARDANO_NETWORK to a network with a file in off-chain/deployments.`)
  return structuredClone(found[1])
}

interface Ready {
  lib: OffChain
  inner: OffChainClient
  chain: ChainHistory
  deployment: Deployment
}

export class LiveAccrueClient implements AccrueClient {
  readonly kind = "live" as const
  private providerPromise: Promise<MeshProvider> | null = null
  private readyPromise: Promise<Ready> | null = null

  /** The Mesh provider from VITE_PROVIDER and VITE_PROVIDER_KEY, built on first use. */
  provider(): Promise<MeshProvider> {
    if (!config.provider.ok) return Promise.reject(new Error(config.provider.error))
    this.providerPromise ??= createProvider(config.provider.settings)
    return this.providerPromise
  }

  /** The off-chain library loads on first use: it brings Mesh and the trie code. */
  private ready(): Promise<Ready> {
    this.readyPromise ??= this.build().catch((e) => {
      this.readyPromise = null
      throw e
    })
    return this.readyPromise
  }

  private async build(): Promise<Ready> {
    const [base, lib] = await Promise.all([this.provider(), import("@accrue/off-chain")])
    const settings = config.provider.ok ? config.provider.settings : null
    const provider = settings?.kind === "koios" ? withoutBlockfrostRoutes(base) : base
    const deployment = deploymentFor(config.network)
    const chain =
      settings?.kind === "koios"
        ? lib.koiosHistory({ url: settings.url ?? lib.koiosUrl(settings.network), token: settings.token })
        : lib.blockfrostHistory(provider as never)
    const inner = lib.createLiveClient({
      provider: provider as never,
      network: config.network as never,
      deployment,
      history: chain,
      wallet: walletBridge as never,
    })
    return { lib, inner, chain, deployment }
  }

  private async use<T>(run: (c: OffChainClient, r: Ready) => Promise<T>): Promise<T> {
    const r = await this.ready()
    return run(r.inner, r)
  }

  listCampaigns(): Promise<Campaign[]> { return this.use((c) => c.listCampaigns()) }
  getCampaign(id: string): Promise<Campaign | null> { return this.use((c) => c.getCampaign(id)) }
  listFundingAssets(owner: string): Promise<FundingAsset[]> { return this.use((c) => c.listFundingAssets(owner)) }
  quoteFee(amount: bigint): Promise<FeeQuote> { return this.use((c) => c.quoteFee(amount)) }
  createCampaign(input: CreateCampaignInput): Promise<CreateCampaignResult> { return this.use((c) => c.createCampaign(input)) }
  publishEpoch(campaignId: string, epoch: number): Promise<TxResult> { return this.use((c) => c.publishEpoch(campaignId, epoch)) }
  claim(campaignId: string, participant?: string): Promise<ClaimResult> { return this.use((c) => c.claim(campaignId, participant)) }
  topUp(campaignId: string, amount: bigint): Promise<TopUpResult> { return this.use((c) => c.topUp(campaignId, amount)) }
  closeCampaign(campaignId: string): Promise<CloseResult> { return this.use((c) => c.closeCampaign(campaignId)) }
  listAllocations(participant: string): Promise<Allocation[]> { return this.use((c) => c.listAllocations(participant)) }
  recoverGrant(grantRef: string): Promise<RecoverGrantResult> { return this.use((c) => c.recoverGrant(grantRef)) }
  fetchAllocationFile(url: string): Promise<Uint8Array> { return this.use((c) => c.fetchAllocationFile(url)) }

  async listGrants(participant: string): Promise<Grant[]> {
    return (await this.use((c) => c.listGrants(participant))).map(toGrant)
  }

  async withdraw(grantRef: string): Promise<WithdrawResult> {
    return this.use((c) => c.claimGrant(grantRef))
  }

  async listRecoverableGrants(campaignId: string): Promise<RecoverableGrant[]> {
    return (await this.use((c) => c.listRecoverableGrants(campaignId))).map((g) => ({ ...toGrant(g), remaining: g.remaining }))
  }

  async getCampaignReport(campaignId: string): Promise<CampaignReport | null> {
    const { inner, chain, lib, deployment } = await this.ready()
    const campaign = await inner.getCampaign(campaignId)
    if (!campaign) return null
    const id = campaign.id.slice(58)
    const shardTxs = await shardHistory(lib, chain, deployment, id)
    const grants = await inner.listRecoverableGrants(campaign.id)
    const vestingByEpoch = await vestingEpochs(lib, chain, deployment, grants)
    const record = deployment.campaigns.find((c) => c.id === id)
    return {
      campaign,
      byEpoch: epochStates(campaign, vestingByEpoch),
      shardTxs,
      activityUnit: record ? textOf(record.deposits.unit.slice(56)) : "",
    }
  }
}

/**
 * The library asks `blocks/latest` before `tip` to tell Blockfrost-style APIs
 * from Koios. Koios answers 404, which shows as a console error on every read,
 * so a Koios provider goes straight to `tip`.
 */
function withoutBlockfrostRoutes(provider: MeshProvider): MeshProvider {
  const wrapped = Object.create(provider) as MeshProvider & { get(path: string): Promise<unknown> }
  const get = (provider as unknown as { get(path: string): Promise<unknown> }).get.bind(provider)
  wrapped.get = (path) => (path === "blocks/latest" ? Promise.reject(new Error("Koios has no blocks/latest")) : get(path))
  return wrapped
}

function toGrant<G extends { claimed: bigint }>(g: G): Omit<G, "claimed"> & { withdrawn: bigint } {
  const { claimed, ...rest } = g
  return { ...rest, withdrawn: claimed }
}

/** An asset name as text when it is printable, else its hex. */
function textOf(hex: string): string {
  const bytes = hex.match(/../g)?.map((h) => parseInt(h, 16)) ?? []
  const text = String.fromCharCode(...bytes)
  return /^[\x20-\x7e]+$/.test(text) ? text : hex
}

/** Publish and claim transactions: every transaction that spent or created the campaign's shard token. */
async function shardHistory(lib: OffChain, chain: ChainHistory, d: Deployment, id: string): Promise<ShardTx[]> {
  const unit = `${d.campaignScriptHash}01${id}`
  const refs = await chain.assetTxs(unit)
  const out: ShardTx[] = []
  for (const tx of await chain.txs(refs.map((r) => r.txHash))) {
    const spent = tx.inputs.find((i) => i.amount.some((a) => a.unit === unit))
    const written = tx.outputs.find((o) => o.amount.some((a) => a.unit === unit))
    const source = spent ?? written
    if (!source?.inlineDatum) continue
    const datum = lib.decodeCampaignDatum(source.inlineDatum)
    if (datum.kind !== "shard") continue
    out.push({ kind: spent ? "claim" : "publish", epoch: datum.shard.epoch, txHash: tx.txHash })
  }
  return out
}

/**
 * What each epoch's grants still hold. A grant belongs to the epoch of the
 * claim that made it, found by following its transaction chain back to the
 * transaction that spent the shard token.
 */
async function vestingEpochs(lib: OffChain, chain: ChainHistory, d: Deployment, grants: { ref: string; remaining: bigint }[]): Promise<Map<number, bigint>> {
  const byEpoch = new Map<number, bigint>()
  const shardPrefix = `${d.campaignScriptHash}01`
  for (const g of grants) {
    let txHash = g.ref.split("#")[0]
    for (let hops = 0; hops < 1000; hops++) {
      const [tx] = await chain.txs([txHash])
      const shard = tx.inputs.find((i) => i.amount.some((a) => a.unit.startsWith(shardPrefix)))
      if (shard?.inlineDatum) {
        const datum = lib.decodeCampaignDatum(shard.inlineDatum)
        if (datum.kind === "shard") byEpoch.set(datum.shard.epoch, (byEpoch.get(datum.shard.epoch) ?? 0n) + g.remaining)
        break
      }
      const previous = tx.inputs.find((i) => i.address === d.vestingAddress)
      if (!previous) break
      txHash = previous.txHash
    }
  }
  return byEpoch
}

/**
 * The four parts of each published epoch. Recovered is a campaign total on
 * chain, so it is taken from the oldest epochs' claimed share first.
 */
function epochStates(c: Campaign, vestingByEpoch: Map<number, bigint>): EpochState[] {
  let recoveredLeft = c.recovered
  return c.epochs
    .filter((e) => e.status === "published")
    .map((e) => {
      const unclaimed = e.shards.reduce((s, sh) => s + (sh.allocated - sh.claimed), 0n)
      const claimed = e.allocated - unclaimed
      const vesting = min(vestingByEpoch.get(e.epoch) ?? 0n, claimed)
      const rest = claimed - vesting
      const recovered = min(recoveredLeft, rest)
      recoveredLeft -= recovered
      return { epoch: e.epoch, unclaimed, vesting, withdrawn: rest - recovered, recovered }
    })
}

const min = (a: bigint, b: bigint) => (a < b ? a : b)
