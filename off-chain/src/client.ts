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
import {
  actionsFileUrl,
  allocationFileUrl,
  type CampaignRecord,
  type Deployment,
  type TokenRegistry,
} from "./deployment.js";
import {
  type Asset,
  assetUnit,
  type Credential,
  decodeCampaignDatum,
  decodeVestingDatum,
  parseTokenName,
} from "./encoding.js";
import { type GrantView, Grants } from "./grants.js";
import { blockfrostHistory, type ChainHistory } from "./history.js";
import { computeEpoch, DepositSource, type EpochActions, epochWindow } from "./indexer.js";
import { type AccrueProvider, chainTime, feeDue, quoteFee } from "./settings.js";

// An adapter that gives the frontend's AccrueClient interface
// (frontend/src/accrue/client.ts) over this library. The types below repeat
// that interface's shapes so the frontend can pass the result where it
// expects an AccrueClient without this package importing the frontend.
//
// What the chain cannot give, and how this adapter fills it:
// - Token ticker and decimals: from the deployment's token registry
//   (tokensUrl), else the asset name as text and 0 decimals.
// - Epoch windows and budgets: from the deployment's campaign plan, which is
//   off-chain. Campaigns created through this client get a default plan.
// - Allocation files and the indexer's actions files: read from
//   `allocations`, by default the deployment's allocationsUrl.
// - funded, feesPaid, published epochs and recovered come from transaction
//   history through a ChainHistory (Koios or a Blockfrost-style API).
// - The report has one snapshot, taken now.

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

/** Where allocation files live. The CLI writes them under deployments/<network>/allocations/<campaign>/<epoch>.json. */
export interface AllocationStore {
  url(campaignId: string, epoch: number): string;
  /** The indexer's actions file for the epoch. Defaults to <epoch>.actions.json next to the allocation file. */
  actionsUrl?(campaignId: string, epoch: number): string;
  /** Publish both files; the allocation file must be readable at `url` before the Publish tx goes out. */
  store?(campaignId: string, epoch: number, files: { allocations: string; actions: string }): Promise<void>;
}

/** Files served under one base URL, as the deployment's allocationsUrl describes. */
export const urlAllocationStore = (base: string): AllocationStore => ({
  url: (campaignId, epoch) => allocationFileUrl(base, campaignId, epoch),
});

export type LiveClientOptions = {
  provider: AccrueProvider;
  network: NetworkInput;
  deployment: Deployment;
  /** Defaults to the deployment's allocationsUrl. */
  allocations?: AllocationStore;
  /** Transaction history. Defaults to reading the provider as a Blockfrost-style API. */
  history?: ChainHistory;
  /** Ticker and decimals per unit. Read from the deployment's tokensUrl when left out. */
  tokens?: TokenRegistry;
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
  const chain = options.history ?? blockfrostHistory(provider);
  const accrue = new Accrue({
    provider,
    network,
    config: { settings: deployment.settings, referenceScript: deployment.referenceScript },
    history: chain,
  });
  const grants = new Grants({ provider, network, history: chain });
  const doFetch = options.fetch ?? fetch;
  const store: AllocationStore =
    options.allocations ??
    (deployment.allocationsUrl
      ? urlAllocationStore(deployment.allocationsUrl)
      : { url: () => { throw new Error("The deployment has no allocationsUrl"); } });
  const actionsUrl = (id: string, epoch: number) => store.actionsUrl?.(id, epoch) ?? actionsFileUrl(store.url(id, epoch));

  let registry: Promise<TokenRegistry> | null = options.tokens ? Promise.resolve(options.tokens) : null;
  const tokens = () => {
    if (!registry) {
      const url = deployment.tokensUrl;
      registry = url
        ? doFetch(url)
            .then((r) => (r.ok ? (r.json() as Promise<TokenRegistry>) : {}))
            .catch(() => ({}))
        : Promise.resolve({});
    }
    return registry;
  };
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
  const rewardAsset = async (a: Asset): Promise<RewardAsset> => {
    if (a.policyId === "") return { kind: "ada", policyId: "", assetName: "", ticker: "₳", decimals: 6 };
    const known = (await tokens())[a.policyId + a.assetName];
    return {
      kind: "token",
      policyId: a.policyId,
      assetName: a.assetName,
      ticker: known?.ticker ?? safeText(a.assetName),
      decimals: known?.decimals ?? 0,
    };
  };
  const plan = (id: string) => deployment.campaigns.find((c) => c.id === id) ?? null;

  const fileCache = new Map<string, AllocationFile>();
  async function loadFile(id: string, epoch: number, hash: string): Promise<AllocationFile> {
    const key = `${id}/${epoch}`;
    const cached = fileCache.get(key);
    if (cached) return cached;
    const res = await doFetch(store.url(id, epoch));
    if (!res.ok) throw new Error(`Allocation file for epoch ${epoch} returned HTTP ${res.status}`);
    const parsed = await parseAllocationFile(await res.text());
    if (parsed.hash !== hash) throw new Error(`Allocation file for epoch ${epoch} does not match its on-chain hash`);
    fileCache.set(key, parsed.file);
    return parsed.file;
  }
  const fileFor = (s: ShardView) => loadFile(s.id, s.shard.epoch, s.shard.allocationsHash);

  /** Funding, fees and published epochs from the campaign token's history. */
  async function timeline(id: string) {
    const unit = accrue.script.hash + `00${id}`;
    const shardUnit = accrue.script.hash + `01${id}`;
    const fundings: bigint[] = [];
    let feesPaid = 0n;
    let createdAt = 0;
    let createdHeight = 0;
    const published = new Map<number, { txHash: string; at: number; hash: string; shards: { index: number; root: string; allocated: bigint }[] }>();
    const fee = await accrue.fee().catch(() => null);
    const refs = await chain.assetTxs(unit);
    for (const tx of await chain.txs(refs.map((r) => r.txHash))) {
      const campaignIn = tx.inputs.find((i) => i.amount.some((a) => a.unit === unit));
      const campaignOut = tx.outputs.find((o) => o.amount.some((a) => a.unit === unit));
      const reward = campaignOut?.inlineDatum ? decodeCampaignDatum(campaignOut.inlineDatum) : null;
      if (reward?.kind !== "campaign") continue;
      const rewardUnit = assetUnit(reward.campaign.reward);
      const before = campaignIn ? quantityOf(campaignIn.amount, rewardUnit) : 0n;
      const after = quantityOf(campaignOut!.amount, rewardUnit);
      if (!campaignIn) {
        createdAt = tx.blockTime;
        createdHeight = tx.blockHeight;
      }
      if (after > before) {
        fundings.push(after - before);
        // The validator wants an output to the fee address holding at least
        // the fee. Count the fee, not the output: when the sponsor is the fee
        // address its change lands there too.
        if (fee) {
          const due = feeDue(after - before, fee.fee.feeBps);
          if (tx.outputs.some((o) => o.address === fee.fee.feeAddress && quantityOf(o.amount, rewardUnit) >= due)) feesPaid += due;
        }
      }
      if (!campaignIn) continue;
      for (const o of tx.outputs.filter((o) => o.amount.some((a) => a.unit === shardUnit))) {
        const d = decodeCampaignDatum(o.inlineDatum!);
        if (d.kind !== "shard") continue;
        const entry = published.get(d.shard.epoch) ?? { txHash: tx.txHash, at: tx.blockTime, hash: d.shard.allocationsHash, shards: [] };
        entry.shards.push({ index: d.shard.shard, root: d.shard.allocations, allocated: quantityOf(o.amount, rewardUnit) });
        published.set(d.shard.epoch, entry);
      }
    }
    return { fundings, feesPaid, createdAt, createdHeight, published };
  }

  /**
   * What the sponsor took back from this campaign's grants: the reward held
   * by each grant a vesting Cancel spent. Reads the vesting address from the
   * campaign's creation on; other users of the vesting script share it, so
   * grants are matched by locker, asset and the claim that made them.
   */
  async function recoveredOf(id: string, sponsor: Credential, reward: Asset, fromHeight: number): Promise<bigint> {
    const rewardUnit = assetUnit(reward);
    const vestingHash = deserializeAddress(accrue.vestingAddress).scriptHash;
    const refs = await chain.addressTxs(accrue.vestingAddress, { fromHeight: Math.max(0, fromHeight - 1) });
    let total = 0n;
    for (const tx of await chain.txs(refs.map((r) => r.txHash))) {
      const ours = tx.inputs.filter((i) => {
        if (i.address !== accrue.vestingAddress || !i.inlineDatum) return false;
        try {
          const d = decodeVestingDatum(i.inlineDatum);
          return sameCredential(d.locker, sponsor) && d.vesting.length === 1 && assetUnit(d.vesting[0]) === rewardUnit;
        } catch {
          return false;
        }
      });
      if (ours.length === 0) continue;
      const cancels = (await chain.redeemers(tx.txHash)).filter(
        (r) => r.purpose === "spend" && r.scriptHash === vestingHash && r.constructor === VESTING_CANCEL && r.spends,
      );
      for (const input of ours) {
        if (!cancels.some((c) => c.spends!.txHash === input.txHash && c.spends!.outputIndex === input.outputIndex)) continue;
        if ((await grants.campaignOfOutput(input.txHash, accrue.script.hash)) !== id) continue;
        total += quantityOf(input.amount, rewardUnit);
      }
    }
    return total;
  }

  /** The indexer's qualifying volume for an epoch, from its actions file. */
  async function qualifyingVolume(id: string, epoch: number): Promise<bigint> {
    try {
      const res = await doFetch(actionsUrl(id, epoch));
      if (!res.ok) return 0n;
      const file = (await res.json()) as EpochActions;
      return file.campaign === id && file.epoch === epoch ? BigInt(file.qualifyingVolume) : 0n;
    } catch {
      return 0n;
    }
  }

  async function toCampaign(id: string): Promise<Campaign | null> {
    const { campaigns, shards } = await accrue.scan();
    const live = campaigns.find((c) => c.id === id);
    const liveShards = shards.filter((s) => s.id === id);
    const h = await timeline(id);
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
        qualifyingVolume: await qualifyingVolume(id, epoch),
        allocationsHash: p.hash,
        allocationsRoot: p.shards[0]?.root,
        allocationsUrl: store.url(id, epoch),
      });
    }
    const funded = h.fundings.reduce((s, f) => s + f, 0n);
    return {
      id: accrue.script.hash + `00${id}`,
      sponsor: addressOf(terms.sponsor),
      rewardAsset: await rewardAsset(terms.reward),
      pool: live?.pool ?? 0n,
      funded,
      unclaimed,
      unclaimedCount,
      claimed: publishedTotal - unclaimed,
      feesPaid: h.feesPaid,
      recovered: await recoveredOf(id, terms.sponsor, terms.reward, h.createdHeight).catch(() => 0n),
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
      rewardAsset: await rewardAsset(asset),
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
      return Promise.all(
        [...totals.entries()]
          .filter(([unit]) => !unit.startsWith(accrue.script.hash))
          .map(async ([unit, balance]) => ({
            asset: await rewardAsset(unit === "lovelace" ? { policyId: "", assetName: "" } : { policyId: unit.slice(0, 56), assetName: unit.slice(56) }),
            balance,
          })),
      );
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
      const source = new DepositSource({ history: chain, address: record.deposits.address, unit: record.deposits.unit, finalityDepth });
      const computed = await computeEpoch({ campaign: id, epoch, plan: record, source });
      if (!store.store) throw new Error("No allocation store: the file must be published before its root");
      await store.store(id, epoch, { allocations: computed.text, actions: computed.actionsText });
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
            rewardAsset: await rewardAsset(shard.shard.reward),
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
            recovered: campaign.recovered,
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

/** The vesting validator's Cancel redeemer is Constr 1 []. */
const VESTING_CANCEL = 1;

const quantityOf = (amount: { unit: string; quantity: string }[], unit: string) =>
  amount.filter((a) => a.unit === unit).reduce((s, a) => s + BigInt(a.quantity), 0n);

const sameCredential = (a: Credential, b: Credential) => a.kind === b.kind && a.hash === b.hash;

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
