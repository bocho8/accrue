import {
  deserializeAddress,
  hexToString,
  type NetworkInput,
  pubKeyAddress,
  scriptAddress,
  serializeAddressObj,
  type TxWallet,
  type UTxO,
} from "@meshsdk/core";

import { type AllocationFile, parseAllocationFile } from "./allocations.js";
import { Accrue, type ShardView, walletCredential } from "./campaign.js";
import type { CampaignRecord, Deployment } from "./deployment.js";
import { type Asset, assetUnit, type Credential, decodeCampaignDatum, parseTokenName } from "./encoding.js";
import { type GrantView, Grants } from "./grants.js";
import { computeEpoch, DepositSource, epochWindow } from "./indexer.js";
import { type AccrueProvider, chainTime, quoteFee } from "./settings.js";

// An adapter that gives the frontend's AccrueClient interface
// (frontend/src/accrue/client.ts) over this library. The types below repeat
// that interface's shapes so the frontend can pass the result where it
// expects an AccrueClient without this package importing the frontend.
//
// What the chain cannot give, and how this adapter fills it:
// - Token ticker and decimals: the asset name as text and 0 decimals. A token
//   registry lookup belongs in the frontend.
// - Epoch windows and budgets: from the deployment's campaign plan, which is
//   off-chain. Campaigns created through this client get a default plan.
// - Allocation files: loaded and stored through `allocations`, which the host
//   supplies (a static host, an object store, the repo's allocations/ dir).
// - funded, feesPaid, recovered and the report's snapshots need transaction
//   history. They come from Blockfrost-style `assets/<unit>/transactions` when
//   the provider serves it, and are 0 (or one current snapshot) otherwise.

export interface RewardAsset {
  kind: "ada" | "token";
  policyId: string;
  assetName: string;
  ticker: string;
  decimals: number;
}
export type EpochStatus = "open" | "ready" | "published";
export interface ClientShard { index: number; allocated: bigint; claimed: bigint }
export interface Epoch {
  epoch: number;
  startsAt: number;
  endsAt: number;
  status: EpochStatus;
  participants: number;
  allocated: bigint;
  txHash?: string;
  shards: ClientShard[];
  qualifyingVolume: bigint;
  allocationsHash?: string;
  allocationsRoot?: string;
  allocationsUrl?: string;
}
export type CampaignStatus = "active" | "closable" | "closed";
export interface Campaign {
  id: string;
  sponsor: string;
  rewardAsset: RewardAsset;
  pool: bigint;
  funded: bigint;
  unclaimed: bigint;
  unclaimedCount: number;
  claimed: bigint;
  feesPaid: bigint;
  recovered: bigint;
  vestCliffMs: number;
  vestDurationMs: number;
  recoveryAfterMs: number;
  claimDeadline: number;
  minClaimWindowMs: number;
  epochs: Epoch[];
  status: CampaignStatus;
  createdAt: number;
}
export interface Allocation {
  campaignId: string;
  rewardAsset: RewardAsset;
  epoch: number;
  participant: string;
  amount: bigint;
  vestStart: number;
  claimDeadline: number;
}
export interface Grant {
  ref: string;
  campaignId: string;
  rewardAsset: RewardAsset;
  participant: string;
  total: bigint;
  vested: bigint;
  claimed: bigint;
  vestStart: number;
  start: number;
  end: number;
  recoveryTime: number;
}
export interface FeeQuote { amount: bigint; fee: bigint; feeBps: number; total: bigint }
export interface TxResult { txHash: string }
export interface CreateCampaignInput {
  rewardAsset: RewardAsset;
  poolAmount: bigint;
  vestCliffMs: number;
  vestDurationMs: number;
  recoveryAfterMs: number;
  claimDeadline: number;
  minClaimWindowMs: number;
}
export interface CreateCampaignResult extends TxResult { campaignId: string; feeAmount: bigint }
export interface ClaimResult extends TxResult { claimedCount: number; claimedAmount: bigint }
export interface TopUpResult extends TxResult { feeAmount: bigint }
export interface CloseResult extends TxResult { returned: bigint }
export interface ClaimGrantResult extends TxResult { amount: bigint }
export interface RecoverGrantResult extends TxResult { amount: bigint }
export interface RecoverableGrant extends Grant { remaining: bigint }
export interface ReportSnapshot { epoch: number; at: number; unclaimed: bigint; vesting: bigint; paidOut: bigint; recovered: bigint }
export interface CampaignReport { campaign: Campaign; snapshots: ReportSnapshot[]; activityUnit: string }
export interface FundingAsset { asset: RewardAsset; balance: bigint }

export interface AccrueClient {
  readonly kind: "mock" | "live";
  listCampaigns(): Promise<Campaign[]>;
  getCampaign(id: string): Promise<Campaign | null>;
  listFundingAssets(owner: string): Promise<FundingAsset[]>;
  quoteFee(amount: bigint): Promise<FeeQuote>;
  createCampaign(input: CreateCampaignInput): Promise<CreateCampaignResult>;
  publishEpoch(campaignId: string, epoch: number): Promise<TxResult>;
  claim(campaignId: string, participant?: string): Promise<ClaimResult>;
  topUp(campaignId: string, amount: bigint): Promise<TopUpResult>;
  closeCampaign(campaignId: string): Promise<CloseResult>;
  listAllocations(participant: string): Promise<Allocation[]>;
  listGrants(participant: string): Promise<Grant[]>;
  claimGrant(grantRef: string): Promise<ClaimGrantResult>;
  listRecoverableGrants(campaignId: string): Promise<RecoverableGrant[]>;
  recoverGrant(grantRef: string): Promise<RecoverGrantResult>;
  getCampaignReport(campaignId: string): Promise<CampaignReport | null>;
  fetchAllocationFile(url: string): Promise<Uint8Array>;
}

/** Where allocation files live. The CLI writes them under allocations/<campaign>/<epoch>.json. */
export interface AllocationStore {
  url(campaignId: string, epoch: number): string;
  /** Publish a file; must make it readable at `url` before the Publish tx goes out. */
  store?(campaignId: string, epoch: number, text: string): Promise<void>;
}

export type LiveClientOptions = {
  provider: AccrueProvider;
  network: NetworkInput;
  deployment: Deployment;
  allocations: AllocationStore;
  /** Signs and pays. Reads work without one. */
  wallet?: TxWallet;
  /** Blocks a deposit must be buried under before the indexer counts it. */
  finalityDepth?: number;
  /** Plan for campaigns created through this client (deposit source, epochs). */
  defaultPlan?: Omit<CampaignRecord, "id" | "createTx" | "reward">;
  fetch?: typeof fetch;
};

/** Accepts a campaign id or its token unit (policy ++ 00 ++ id). */
function idOf(idOrUnit: string): string {
  return idOrUnit.length === 114 ? idOrUnit.slice(58) : idOrUnit;
}

function credentialOf(address: string): Credential {
  const { pubKeyHash, scriptHash } = deserializeAddress(address);
  return pubKeyHash ? { kind: "key", hash: pubKeyHash } : { kind: "script", hash: scriptHash };
}

export function createLiveClient(options: LiveClientOptions): AccrueClient {
  const { provider, network, deployment } = options;
  const accrue = new Accrue({
    provider,
    network,
    config: { settings: deployment.settings, referenceScript: deployment.referenceScript },
  });
  const grants = new Grants({ provider, network });
  const doFetch = options.fetch ?? fetch;
  const finalityDepth = options.finalityDepth ?? 10;

  const wallet = (): TxWallet => {
    if (!options.wallet) throw new Error("Connect a wallet first");
    return options.wallet;
  };
  const submit = async (built: { sign(): Promise<unknown>; submit(): Promise<unknown>; txHash: string }) => {
    await built.sign();
    await built.submit();
    return built.txHash;
  };
  const addressOf = (c: Credential) =>
    serializeAddressObj(c.kind === "key" ? pubKeyAddress(c.hash) : scriptAddress(c.hash), accrue.networkId);
  const rewardAsset = (a: Asset): RewardAsset =>
    a.policyId === ""
      ? { kind: "ada", policyId: "", assetName: "", ticker: "₳", decimals: 6 }
      : { kind: "token", policyId: a.policyId, assetName: a.assetName, ticker: safeText(a.assetName), decimals: 0 };
  const plan = (id: string) => deployment.campaigns.find((c) => c.id === id) ?? null;

  const fileCache = new Map<string, AllocationFile>();
  async function loadFile(id: string, epoch: number, hash: string): Promise<AllocationFile> {
    const key = `${id}/${epoch}`;
    const cached = fileCache.get(key);
    if (cached) return cached;
    const res = await doFetch(options.allocations.url(id, epoch));
    if (!res.ok) throw new Error(`Allocation file for epoch ${epoch} returned HTTP ${res.status}`);
    const parsed = await parseAllocationFile(await res.text());
    if (parsed.hash !== hash) throw new Error(`Allocation file for epoch ${epoch} does not match its on-chain hash`);
    fileCache.set(key, parsed.file);
    return parsed.file;
  }
  const fileFor = (s: ShardView) => loadFile(s.id, s.shard.epoch, s.shard.allocationsHash);

  /** Published epochs from the campaign token's history: the shards each Publish made. */
  async function history(id: string) {
    const unit = accrue.script.hash + `00${id}`;
    const fundings: bigint[] = [];
    let feesPaid = 0n;
    let createdAt = 0;
    const published = new Map<number, { txHash: string; at: number; hash: string; shards: { index: number; root: string; allocated: bigint }[] }>();
    let txs: { tx_hash: string; block_time: number }[] = [];
    try {
      txs = await provider.get(`assets/${unit}/transactions?order=asc&count=100`);
    } catch {
      return { fundings, feesPaid, createdAt, published, complete: false };
    }
    const fee = await accrue.fee().catch(() => null);
    for (const tx of txs) {
      const utxos: ApiTx = await provider.get(`txs/${tx.tx_hash}/utxos`);
      const campaignIn = utxos.inputs.find((i) => i.amount.some((a) => a.unit === unit));
      const campaignOut = utxos.outputs.find((o) => o.amount.some((a) => a.unit === unit));
      const datumCbor = campaignOut?.inline_datum ?? null;
      const reward = datumCbor ? decodeCampaignDatum(datumCbor) : null;
      const rewardUnit = reward?.kind === "campaign" ? assetUnit(reward.campaign.reward) : null;
      if (!rewardUnit) continue;
      const qty = (amount: { unit: string; quantity: string }[]) =>
        BigInt(amount.find((a) => a.unit === rewardUnit)?.quantity ?? "0");
      const before = campaignIn ? qty(campaignIn.amount) : 0n;
      const after = qty(campaignOut!.amount);
      if (!campaignIn) createdAt = tx.block_time * 1000;
      if (after > before) {
        fundings.push(after - before);
        if (fee) {
          feesPaid += utxos.outputs.filter((o) => o.address === fee.fee.feeAddress).reduce((s, o) => s + qty(o.amount), 0n);
        }
      }
      const shardOuts = utxos.outputs.filter((o) => o.amount.some((a) => a.unit === accrue.script.hash + `01${id}`));
      if (campaignIn && shardOuts.length > 0) {
        for (const o of shardOuts) {
          const d = decodeCampaignDatum(o.inline_datum!);
          if (d.kind !== "shard") continue;
          const entry = published.get(d.shard.epoch) ?? { txHash: tx.tx_hash, at: tx.block_time * 1000, hash: d.shard.allocationsHash, shards: [] };
          entry.shards.push({ index: d.shard.shard, root: d.shard.allocations, allocated: qty(o.amount) });
          published.set(d.shard.epoch, entry);
        }
      }
    }
    return { fundings, feesPaid, createdAt, published, complete: true };
  }

  async function toCampaign(id: string): Promise<Campaign | null> {
    const { campaigns, shards } = await accrue.scan();
    const live = campaigns.find((c) => c.id === id);
    const liveShards = shards.filter((s) => s.id === id);
    const h = await history(id);
    const terms = live?.campaign ?? liveShards[0]?.shard;
    if (!terms) return null;
    const minClaimWindow = live?.campaign.minClaimWindow ?? 0;
    const now = await chainTime(provider);
    const record = plan(id);

    const epochs: Epoch[] = [];
    let unclaimed = 0n;
    let unclaimedCount = 0;
    let publishedTotal = 0n;
    for (const [epoch, p] of [...h.published.entries()].sort(([a], [b]) => a - b)) {
      const window = record ? epochWindow(record, epoch) : { from: p.at, to: p.at };
      const shardsOut: ClientShard[] = [];
      let participants = 0;
      for (const s of p.shards) {
        const liveShard = liveShards.find((l) => l.shard.epoch === epoch && l.shard.shard === s.index);
        const left = liveShard?.pool ?? 0n;
        shardsOut.push({ index: s.index, allocated: s.allocated, claimed: s.allocated - left });
        unclaimed += left;
        if (liveShard) {
          const file = await fileFor(liveShard).catch(() => null);
          if (file) unclaimedCount += (await accrue.remaining(liveShard, file)).length;
        }
      }
      const file = await loadFile(id, epoch, p.hash).catch(() => null);
      if (file) participants = file.shards.reduce((n, s) => n + s.allocations.length, 0);
      const allocated = p.shards.reduce((sum, s) => sum + s.allocated, 0n);
      publishedTotal += allocated;
      epochs.push({
        epoch,
        startsAt: window.from,
        endsAt: window.to,
        status: "published",
        participants,
        allocated,
        txHash: p.txHash,
        shards: shardsOut,
        qualifyingVolume: 0n,
        allocationsHash: p.hash,
        allocationsRoot: p.shards[0]?.root,
        allocationsUrl: options.allocations.url(id, epoch),
      });
    }
    const funded = h.fundings.reduce((s, f) => s + f, 0n);
    return {
      id: accrue.script.hash + `00${id}`,
      sponsor: addressOf(terms.sponsor),
      rewardAsset: rewardAsset(terms.reward),
      pool: live?.pool ?? 0n,
      funded,
      unclaimed,
      unclaimedCount,
      claimed: publishedTotal - unclaimed,
      feesPaid: h.feesPaid,
      recovered: 0n,
      vestCliffMs: terms.vestCliff,
      vestDurationMs: terms.vestDuration,
      recoveryAfterMs: terms.recoveryAfter,
      claimDeadline: terms.claimDeadline,
      minClaimWindowMs: minClaimWindow,
      epochs,
      status: !live && liveShards.length === 0 ? "closed" : now > terms.claimDeadline ? "closable" : "active",
      createdAt: h.createdAt,
    };
  }

  async function toGrant(g: GrantView, now: number): Promise<Grant> {
    const asset = g.datum.vesting[0];
    const vested = grants.claimable(g, now) + g.taken;
    const campaign = await grants.campaignOf(g, accrue.script.hash).catch(() => null);
    const vestStart = g.datum.startTime; // the cliff is not in the vesting datum
    return {
      ref: g.ref,
      campaignId: campaign ? accrue.script.hash + `00${campaign}` : "",
      rewardAsset: rewardAsset(asset),
      participant: addressOf(g.datum.beneficiary),
      total: asset.total,
      vested,
      claimed: g.taken,
      vestStart,
      start: g.datum.startTime,
      end: g.datum.endTime,
      recoveryTime: g.datum.recoveryTime,
    };
  }

  return {
    kind: "live",

    async listCampaigns() {
      const { campaigns, shards } = await accrue.scan();
      const ids = new Set([...campaigns.map((c) => c.id), ...shards.map((s) => s.id), ...deployment.campaigns.map((c) => c.id)]);
      const out: Campaign[] = [];
      for (const id of ids) {
        const c = await toCampaign(id);
        if (c) out.push(c);
      }
      return out;
    },

    getCampaign: (id) => toCampaign(idOf(id)),

    async listFundingAssets(owner) {
      const utxos: UTxO[] = await provider.fetchAddressUTxOs(owner);
      const totals = new Map<string, bigint>();
      for (const a of utxos.flatMap((u) => u.output.amount)) totals.set(a.unit, (totals.get(a.unit) ?? 0n) + BigInt(a.quantity));
      return [...totals.entries()]
        .filter(([unit]) => !unit.startsWith(accrue.script.hash))
        .map(([unit, balance]) => ({
          asset: rewardAsset(unit === "lovelace" ? { policyId: "", assetName: "" } : { policyId: unit.slice(0, 56), assetName: unit.slice(56) }),
          balance,
        }));
    },

    async quoteFee(amount) {
      const { fee } = await accrue.fee();
      return quoteFee(amount, fee.feeBps);
    },

    async createCampaign(input) {
      const created = await accrue.createCampaign(
        wallet(),
        {
          reward: { policyId: input.rewardAsset.policyId, assetName: input.rewardAsset.assetName },
          vestCliff: input.vestCliffMs,
          vestDuration: input.vestDurationMs,
          recoveryAfter: input.recoveryAfterMs,
          claimDeadline: input.claimDeadline,
          minClaimWindow: input.minClaimWindowMs,
        },
        input.poolAmount,
      );
      const txHash = await submit(created.built);
      if (options.defaultPlan) {
        deployment.campaigns.push({
          ...options.defaultPlan,
          id: created.campaignId,
          createTx: txHash,
          reward: { policyId: input.rewardAsset.policyId, assetName: input.rewardAsset.assetName },
        });
      }
      return { txHash, campaignId: accrue.script.hash + `00${created.campaignId}`, feeAmount: created.fee };
    },

    async publishEpoch(campaignId, epoch) {
      const id = idOf(campaignId);
      const record = plan(id);
      if (!record) throw new Error("This campaign has no epoch plan in the deployment, so its epochs can't be indexed");
      const source = new DepositSource({ api: provider, address: record.deposits.address, unit: record.deposits.unit, finalityDepth });
      const computed = await computeEpoch({ campaign: id, epoch, plan: record, source });
      if (!options.allocations.store) throw new Error("No allocation store: the file must be published before its root");
      await options.allocations.store(id, epoch, computed.text);
      return { txHash: await submit(await accrue.publishEpoch(wallet(), id, computed)) };
    },

    async claim(campaignId, participant) {
      const id = idOf(campaignId);
      const only = participant ? [credentialOf(participant)] : undefined;
      for (const shard of await accrue.shards(id)) {
        const batch = await accrue.claimBatch(wallet(), shard, await fileFor(shard), { only });
        if (!batch) continue;
        const txHash = await submit(batch.built);
        return {
          txHash,
          claimedCount: batch.claimed.length,
          claimedAmount: batch.claimed.reduce((s, a) => s + a.amount, 0n),
        };
      }
      throw new Error("Nothing left to claim");
    },

    async topUp(campaignId, amount) {
      const { built, fee } = await accrue.topUp(wallet(), idOf(campaignId), amount);
      return { txHash: await submit(built), feeAmount: fee };
    },

    async closeCampaign(campaignId) {
      const { built, returned } = await accrue.closeCampaign(wallet(), idOf(campaignId));
      return { txHash: await submit(built), returned };
    },

    async listAllocations(participant) {
      const who = credentialOf(participant);
      const { shards } = await accrue.scan();
      const out: Allocation[] = [];
      for (const shard of shards) {
        const file = await fileFor(shard).catch(() => null);
        if (!file) continue;
        for (const a of await accrue.remaining(shard, file)) {
          if (a.beneficiary.kind !== who.kind || a.beneficiary.hash !== who.hash) continue;
          out.push({
            campaignId: accrue.script.hash + `00${shard.id}`,
            rewardAsset: rewardAsset(shard.shard.reward),
            epoch: a.epoch,
            participant,
            amount: a.amount,
            vestStart: a.vestStart,
            claimDeadline: shard.shard.claimDeadline,
          });
        }
      }
      return out;
    },

    async listGrants(participant) {
      const now = await chainTime(provider);
      const list = await grants.list({ beneficiary: credentialOf(participant) });
      return Promise.all(list.map((g) => toGrant(g, now)));
    },

    async claimGrant(grantRef) {
      const { built, amount } = await grants.claim(wallet(), grantRef);
      return { txHash: await submit(built), amount };
    },

    async listRecoverableGrants(campaignId) {
      const id = idOf(campaignId);
      const c = await toCampaign(id);
      if (!c) return [];
      const now = await chainTime(provider);
      const out: RecoverableGrant[] = [];
      for (const g of await grants.list({ locker: credentialOf(c.sponsor) })) {
        if ((await grants.campaignOf(g, accrue.script.hash)) !== id) continue;
        const grant = await toGrant(g, now);
        out.push({ ...grant, remaining: grant.total - grant.claimed });
      }
      return out;
    },

    async recoverGrant(grantRef) {
      const { built, amount } = await grants.recover(wallet(), grantRef);
      return { txHash: await submit(built), amount };
    },

    async getCampaignReport(campaignId) {
      const campaign = await toCampaign(idOf(campaignId));
      if (!campaign) return null;
      const record = plan(idOf(campaignId));
      const now = await chainTime(provider);
      const vesting = (await this.listRecoverableGrants(campaignId)).reduce((s, g) => s + g.remaining, 0n);
      return {
        campaign,
        snapshots: [
          {
            epoch: campaign.epochs.at(-1)?.epoch ?? 0,
            at: now,
            unclaimed: campaign.unclaimed,
            vesting,
            paidOut: campaign.claimed - vesting,
            recovered: 0n,
          },
        ],
        activityUnit: record ? safeText(record.deposits.unit.slice(56)) : "",
      };
    },

    async fetchAllocationFile(url) {
      const res = await doFetch(url);
      if (!res.ok) throw new Error(`The allocation file returned HTTP ${res.status}.`);
      return new Uint8Array(await res.arrayBuffer());
    },
  };
}

type ApiTx = {
  inputs: { address: string; amount: { unit: string; quantity: string }[] }[];
  outputs: { address: string; amount: { unit: string; quantity: string }[]; inline_datum?: string | null }[];
};

/** An asset name as text when it is printable, else its hex. */
function safeText(hex: string): string {
  try {
    const text = hexToString(hex);
    return /^[\x20-\x7e]+$/.test(text) ? text : hex;
  } catch {
    return hex;
  }
}

export { parseTokenName, walletCredential };
