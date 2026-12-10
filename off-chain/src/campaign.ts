import {
  type Asset as MeshAsset,
  type BuiltTx,
  type Data,
  deserializeAddress,
  getOutputMinLovelace,
  guard,
  mint,
  type NetworkInput,
  networkConfig,
  output,
  type PartEntry,
  referenceInput,
  spend,
  TxBuilder,
  type TxWallet,
  type UTxO,
  validity,
} from "@meshsdk/core";
import { vestingDatumToData, vestingScriptAddress } from "@contracts-library/meshjs";

import {
  type Allocation,
  type AllocationFile,
  EMPTY_ROOT,
  type EpochAllocations,
  proveClaims,
  shardAllocations,
} from "./allocations.js";
import { campaignScript, type CampaignScript, vestingScriptHash } from "./blueprint.js";
import { blockfrostHistory, type ChainHistory, txDetail } from "./history.js";
import {
  type Asset,
  assetUnit,
  type Campaign,
  campaignDatumToData,
  campaignId,
  campaignTokenName,
  type Credential,
  decodeCampaignDatum,
  decodeVestingDatum,
  grantDatum,
  parseTokenName,
  redeemers,
  type Shard,
  shardTokenName,
} from "./encoding.js";
import {
  type AccrueProvider,
  chainTime,
  feeDue,
  type FeeParams,
  findSettingsUtxo,
  type SettingsDeployment,
  type SettingsRef,
  settingsRefFor,
  decodeSettings,
} from "./settings.js";

// Transaction builders for the campaign validator. Every builder returns an
// UNSIGNED BuiltTx paid for by `wallet`: `await built.sign(); await
// built.submit()`. The rules each one satisfies are in spec/campaign.md,
// "Transactions" and "Off-chain requirements".

/** How long a transaction stays valid when its deadline is further away. */
export const TX_TTL_MS = 10 * 60_000;

/** What a deployment pins: the Settings instance and the campaign reference script. */
export type AccrueConfig = {
  settings: SettingsDeployment;
  /** UTxO that holds `campaign` as a reference script. Found on chain when left out. */
  referenceScript?: { txHash: string; outputIndex: number };
};

export type CampaignView = { id: string; utxo: UTxO; campaign: Campaign; pool: bigint };
export type ShardView = { id: string; utxo: UTxO; shard: Shard; pool: bigint };

export type CampaignTerms = Omit<Campaign, "sponsor"> & {
  /** Defaults to the wallet's payment key. */
  sponsor?: Credential;
};

const quantity = (utxo: UTxO, unit: string) =>
  BigInt(utxo.output.amount.find((a) => a.unit === unit)?.quantity ?? "0");

/** A Mesh value as a unit-keyed record, with `delta` added to one unit. */
function valueWith(amount: MeshAsset[], unit: string, delta: bigint): Record<string, bigint> {
  const value: Record<string, bigint> = {};
  for (const a of amount) value[a.unit] = (value[a.unit] ?? 0n) + BigInt(a.quantity);
  value[unit] = (value[unit] ?? 0n) + delta;
  if (value[unit] === 0n && unit !== "lovelace") delete value[unit];
  return value;
}

export class Accrue {
  readonly script: CampaignScript;
  readonly address: string;
  readonly vestingAddress: string;
  readonly settings: SettingsRef;
  readonly networkId: 0 | 1;
  readonly history: ChainHistory;
  private readonly builder: TxBuilder;

  constructor(
    private readonly input: {
      provider: AccrueProvider;
      network: NetworkInput;
      config: AccrueConfig;
      /** Defaults to reading the provider as a Blockfrost-style API. */
      history?: ChainHistory;
    },
  ) {
    this.history = input.history ?? blockfrostHistory(input.provider);
    this.networkId = networkConfig(input.network).networkId === 1 ? 1 : 0;
    this.settings = settingsRefFor(input.config.settings, this.networkId);
    this.script = campaignScript({
      vestingScriptHash: vestingScriptHash(),
      settingsPolicy: this.settings.policyId,
      settingsTokenName: this.settings.tokenName,
    });
    this.builder = new TxBuilder({ network: input.network, provider: input.provider });
    this.address = this.builder.scriptAddress(this.script);
    this.vestingAddress = vestingScriptAddress(this.networkId);
  }

  get provider(): AccrueProvider {
    return this.input.provider;
  }

  // ----- reads -----

  /** The current fee and the Settings UTxO that carries it. */
  async fee(): Promise<{ fee: FeeParams; utxo: UTxO }> {
    const utxo = await findSettingsUtxo(this.input.provider, this.settings);
    if (!utxo) throw new Error(`Settings UTxO not found at ${this.settings.address}`);
    return { fee: decodeSettings(utxo.output.plutusData!, this.networkId).state.fee, utxo };
  }

  /** Every live campaign and shard. A UTxO without its token is ignored: it can't be spent. */
  async scan(): Promise<{ campaigns: CampaignView[]; shards: ShardView[] }> {
    const utxos = await this.input.provider.fetchAddressUTxOs(this.address);
    const campaigns: CampaignView[] = [];
    const shards: ShardView[] = [];
    for (const utxo of utxos) {
      const tokens = utxo.output.amount.filter((a) => a.unit.startsWith(this.script.hash));
      if (tokens.length !== 1 || !utxo.output.plutusData) continue;
      const parsed = parseTokenName(tokens[0].unit.slice(56));
      if (!parsed) continue;
      const datum = decodeCampaignDatum(utxo.output.plutusData);
      if (parsed.kind === "campaign" && datum.kind === "campaign") {
        campaigns.push({ id: parsed.id, utxo, campaign: datum.campaign, pool: quantity(utxo, assetUnit(datum.campaign.reward)) });
      } else if (parsed.kind === "shard" && datum.kind === "shard" && datum.shard.campaign === parsed.id) {
        shards.push({ id: parsed.id, utxo, shard: datum.shard, pool: quantity(utxo, assetUnit(datum.shard.reward)) });
      }
    }
    return { campaigns, shards };
  }

  async campaign(id: string): Promise<CampaignView | null> {
    return (await this.scan()).campaigns.find((c) => c.id === id) ?? null;
  }

  async shards(id: string): Promise<ShardView[]> {
    return (await this.scan()).shards
      .filter((s) => s.id === id)
      .sort((a, b) => a.shard.epoch - b.shard.epoch || a.shard.shard - b.shard.shard);
  }

  /** The UTxO that holds the campaign script as a reference script. */
  async referenceScript(): Promise<UTxO> {
    const pinned = this.input.config.referenceScript;
    if (pinned) {
      const [utxo] = (await this.input.provider.fetchUTxOs(pinned.txHash, pinned.outputIndex));
      if (utxo) return utxo;
    }
    const utxos = await this.input.provider.fetchAddressUTxOs(this.address);
    const found = utxos.find((u) => u.output.scriptHash === this.script.hash || (u.output.scriptRef && !u.output.plutusData));
    if (!found) throw new Error("No campaign reference script on chain. Deploy one first (deployReferenceScript).");
    return found;
  }

  // ----- builders -----

  /**
   * Lock the campaign script as a reference script at its own address. It has
   * no token, so the validator never lets it be spent: the reference stays.
   */
  async deployReferenceScript(wallet: TxWallet): Promise<BuiltTx> {
    return this.builder.build(
      output({ address: this.address, value: {}, scriptRef: this.script, label: "reference" }),
      { payer: wallet },
    );
  }

  /** Create: mint the campaign token from a wallet seed, lock the pool, pay the fee. */
  async createCampaign(
    wallet: TxWallet,
    terms: CampaignTerms,
    pool: bigint,
  ): Promise<{ built: BuiltTx; campaignId: string; fee: bigint }> {
    const { utxos, changeAddress } = await this.builder.readPayer(wallet);
    const seed = utxos.find((u) => u.value.lovelace >= 5_000_000n) ?? utxos[0];
    if (!seed) throw new Error("No UTxOs in wallet");
    const id = campaignId(seed);
    const sponsor = terms.sponsor ?? walletCredential(changeAddress);
    const campaign: Campaign = { ...terms, sponsor };
    const { fee, utxo: settingsUtxo } = await this.fee();
    const due = feeDue(pool, fee.feeBps);
    const unit = assetUnit(campaign.reward);
    const now = await chainTime(this.input.provider);
    if (now >= campaign.claimDeadline) throw new Error("The claim deadline has passed");

    const token = this.script.hash + campaignTokenName(id);
    const built = await this.builder.build(
      [
        spend.pubKey({ utxo: seed, label: "seed" }),
        mint.plutus({
          script: { reference: await this.referenceScript() },
          redeemer: { data: redeemers.create(seed) },
          assets: { [campaignTokenName(id)]: 1n },
        }),
        output({
          address: this.address,
          value: unit === "lovelace" ? { lovelace: pool, [token]: 1n } : { [unit]: pool, [token]: 1n },
          datum: { type: "inline", data: campaignDatumToData({ kind: "campaign", campaign }) },
          label: "campaign",
        }),
        this.feeOutput(fee, campaign.reward, due),
        referenceInput({ utxo: settingsUtxo, label: "settings" }),
        validity({ until: Math.min(campaign.claimDeadline - 1, now + TX_TTL_MS) }),
      ],
      { payer: wallet },
    );
    return { built, campaignId: id, fee: due };
  }

  /** TopUp: add `amount` to the pool and pay the fee on it. Anyone may. */
  async topUp(wallet: TxWallet, id: string, amount: bigint): Promise<{ built: BuiltTx; fee: bigint }> {
    const view = await this.requireCampaign(id);
    const { fee, utxo: settingsUtxo } = await this.fee();
    const due = feeDue(amount, fee.feeBps);
    const unit = assetUnit(view.campaign.reward);
    const built = await this.builder.build(
      [
        spend.plutus({
          utxo: view.utxo,
          script: { reference: await this.referenceScript() },
          redeemer: { data: redeemers.topUp(amount) },
          datum: "inline",
        }),
        output({
          address: this.address,
          value: valueWith(view.utxo.output.amount, unit, amount),
          datum: { type: "inline", data: campaignDatumToData({ kind: "campaign", campaign: view.campaign }) },
          label: "campaign",
        }),
        this.feeOutput(fee, view.campaign.reward, due),
        referenceInput({ utxo: settingsUtxo, label: "settings" }),
      ],
      { payer: wallet },
    );
    return { built, fee: due };
  }

  /**
   * Publish: move each shard's leaf total out of the pool into a new shard
   * UTxO with its root. The sponsor's wallet must sign.
   */
  async publishEpoch(wallet: TxWallet, id: string, epoch: EpochAllocations): Promise<BuiltTx> {
    const view = await this.requireCampaign(id);
    const c = view.campaign;
    if (epoch.file.campaign !== id) throw new Error("The allocation file is for another campaign");
    if (epoch.file.shards.length === 0) throw new Error("Nothing to publish: the epoch has no allocations");
    const unit = assetUnit(c.reward);
    const shardToken = this.script.hash + shardTokenName(id);
    const funded = epoch.file.shards.reduce((s, sh) => s + BigInt(sh.total), 0n);
    if (funded > view.pool) throw new Error(`The pool holds ${view.pool}, the epoch needs ${funded}. Top up first.`);
    const latest = c.claimDeadline - c.minClaimWindow;
    const now = await chainTime(this.input.provider);
    if (now >= latest) throw new Error("Too late to publish: less than min_claim_window before the deadline");

    const shardOutputs = epoch.file.shards.map((sh) => {
      const datum = campaignDatumToData({
        kind: "shard",
        shard: {
          campaign: id,
          epoch: epoch.file.epoch,
          shard: sh.index,
          allocations: sh.root,
          allocationsHash: epoch.hash,
          sponsor: c.sponsor,
          reward: c.reward,
          vestCliff: c.vestCliff,
          vestDuration: c.vestDuration,
          recoveryAfter: c.recoveryAfter,
          claimDeadline: c.claimDeadline,
        },
      });
      const total = BigInt(sh.total);
      if (unit === "lovelace") {
        const min = this.minLovelace(this.address, { lovelace: total, [shardToken]: 1n }, datum);
        if (total < min) throw new Error(`Shard ${sh.index} would hold ${total} lovelace, below the ${min} an output needs`);
      }
      return output({
        address: this.address,
        value: unit === "lovelace" ? { lovelace: total, [shardToken]: 1n } : { [unit]: total, [shardToken]: 1n },
        datum: { type: "inline", data: datum },
        label: `shard-${sh.index}`,
      });
    });

    return this.builder.build(
      [
        spend.plutus({
          utxo: view.utxo,
          script: { reference: await this.referenceScript() },
          redeemer: { data: redeemers.publish(epoch.file.epoch, epoch.file.shards.map((s) => s.root), epoch.hash) },
          datum: "inline",
        }),
        mint.plutus({
          script: { reference: await this.referenceScript() },
          redeemer: { data: redeemers.mintShards() },
          assets: { [shardTokenName(id)]: BigInt(epoch.file.shards.length) },
        }),
        output({
          address: this.address,
          value: valueWith(view.utxo.output.amount, unit, -funded),
          datum: { type: "inline", data: campaignDatumToData({ kind: "campaign", campaign: c }) },
          label: "campaign",
        }),
        ...shardOutputs,
        this.authorize(c.sponsor),
        validity({ until: Math.min(latest, now + TX_TTL_MS) }),
      ],
      { payer: wallet },
    );
  }

  /**
   * The allocations a shard still holds. Starts from the epoch's file and
   * removes the beneficiaries of every grant the shard's claim transactions
   * made, walking back from the live shard UTxO to its Publish. Checks the
   * result against the on-chain root.
   */
  async remaining(shard: ShardView, file: AllocationFile): Promise<Allocation[]> {
    const all = shardAllocations(file, shard.shard.shard);
    if (shard.shard.allocations === EMPTY_ROOT) return [];
    const { rootBefore } = await proveClaims(all, []);
    if (rootBefore === shard.shard.allocations) return all;

    const claimed = new Set<string>();
    const shardUnit = this.script.hash + shardTokenName(shard.id);
    const campaignUnit = this.script.hash + campaignTokenName(shard.id);
    let txHash = shard.utxo.input.txHash;
    for (let hops = 0; hops < 10_000; hops++) {
      const tx = await txDetail(this.history, txHash);
      if (tx.inputs.some((i) => i.amount.some((a) => a.unit === campaignUnit))) break;
      for (const o of tx.outputs) {
        if (o.address !== this.vestingAddress || !o.inlineDatum) continue;
        claimed.add(decodeVestingDatum(o.inlineDatum).beneficiary.hash);
      }
      const previous = tx.inputs.find((i) => i.amount.some((a) => a.unit === shardUnit));
      if (!previous) throw new Error(`Lost the shard's history at ${txHash}`);
      txHash = previous.txHash;
    }
    const left = all.filter((a) => !claimed.has(a.beneficiary.hash));
    const { rootBefore: check } = await proveClaims(left, []);
    if (check !== shard.shard.allocations) {
      throw new Error("The shard's claim history does not rebuild its on-chain root");
    }
    return left;
  }

  /**
   * Claim: turn up to `max` of a shard's remaining allocations into grants.
   * With `only`, claims just those participants'. Needs no signature: the
   * wallet only pays the fee and the grants' min-ada.
   */
  async claimBatch(
    wallet: TxWallet,
    shard: ShardView,
    file: AllocationFile,
    options: { max?: number; only?: Credential[]; remaining?: Allocation[] } = {},
  ): Promise<{ built: BuiltTx; claimed: Allocation[] } | null> {
    const remaining = options.remaining ?? (await this.remaining(shard, file));
    const wanted = options.only
      ? remaining.filter((a) => options.only!.some((c) => c.kind === a.beneficiary.kind && c.hash === a.beneficiary.hash))
      : remaining;
    const picked = wanted.slice(0, options.max ?? MAX_CLAIMS_PER_TX);
    if (picked.length === 0) return null;
    const { items, root } = await proveClaims(remaining, picked);
    const s = shard.shard;
    const unit = assetUnit(s.reward);
    const claimedTotal = picked.reduce((sum, a) => sum + a.amount, 0n);
    const now = await chainTime(this.input.provider);
    if (now >= s.claimDeadline) throw new Error("The claim deadline has passed");
    const ref = await this.referenceScript();
    const emptied = root === EMPTY_ROOT;

    const parts: PartEntry[] = [
      spend.plutus({
        utxo: shard.utxo,
        script: { reference: ref },
        redeemer: { data: redeemers.claim(items) },
        datum: "inline",
      }),
    ];
    if (emptied) {
      parts.push(
        mint.plutus({
          script: { reference: ref },
          redeemer: { data: redeemers.burn() },
          assets: { [shardTokenName(shard.id)]: -1n },
        }),
      );
    } else {
      const datum = campaignDatumToData({ kind: "shard", shard: { ...s, allocations: root } });
      const value = valueWith(shard.utxo.output.amount, unit, -claimedTotal);
      if (unit === "lovelace") {
        // Below min-ada the submitter tops the shard up; the validator allows more.
        const min = this.minLovelace(this.address, value, datum);
        if (value.lovelace < min) value.lovelace = min;
      }
      parts.push(output({ address: this.address, value, datum: { type: "inline", data: datum }, label: "shard" }));
    }
    picked.forEach((a, i) => {
      const datum = vestingDatumToData(grantDatum(s, a.beneficiary, a.amount, a.vestStart));
      let value: Record<string, bigint>;
      if (unit === "lovelace") {
        const min = this.minLovelace(this.vestingAddress, { lovelace: a.amount }, datum);
        value = { lovelace: a.amount > min ? a.amount : min };
      } else {
        value = { [unit]: a.amount };
      }
      parts.push(output({ address: this.vestingAddress, value, datum: { type: "inline", data: datum }, label: `grant-${i}` }));
    });
    parts.push(validity({ until: Math.min(s.claimDeadline - 1, now + TX_TTL_MS) }));
    return { built: await this.builder.build(parts, { payer: wallet }), claimed: picked };
  }

  /**
   * Close: after the deadline, spend the campaign (if still live) and every
   * shard, burn their tokens, and return everything to the sponsor's wallet.
   */
  async closeCampaign(wallet: TxWallet, id: string): Promise<{ built: BuiltTx; returned: bigint }> {
    const { campaigns, shards: allShards } = await this.scan();
    const view = campaigns.find((c) => c.id === id);
    const shards = allShards.filter((s) => s.id === id);
    const first = view?.campaign ?? shards[0]?.shard;
    if (!first) throw new Error(`Campaign ${id} has nothing left to close`);
    const now = await chainTime(this.input.provider);
    if (now <= first.claimDeadline) throw new Error("Close only works after the claim deadline");
    const ref = await this.referenceScript();
    const burn: Record<string, bigint> = {};
    if (view) burn[campaignTokenName(id)] = -1n;
    if (shards.length > 0) burn[shardTokenName(id)] = -BigInt(shards.length);
    const spends = [...(view ? [view.utxo] : []), ...shards.map((s) => s.utxo)].map((utxo) =>
      spend.plutus({ utxo, script: { reference: ref }, redeemer: { data: redeemers.close() }, datum: "inline" }),
    );
    const built = await this.builder.build(
      [
        ...spends,
        mint.plutus({ script: { reference: ref }, redeemer: { data: redeemers.burn() }, assets: burn }),
        this.authorize(first.sponsor),
        validity({ from: first.claimDeadline + 1 }),
      ],
      { payer: wallet },
    );
    const returned = (view?.pool ?? 0n) + shards.reduce((s, sh) => s + sh.pool, 0n);
    return { built, returned };
  }

  // ----- helpers -----

  private async requireCampaign(id: string): Promise<CampaignView> {
    const view = await this.campaign(id);
    if (!view) throw new Error(`No live campaign ${id}`);
    return view;
  }

  private feeOutput(fee: FeeParams, reward: Asset, due: bigint) {
    const unit = assetUnit(reward);
    if (unit !== "lovelace") return output({ address: fee.feeAddress, value: { [unit]: due }, label: "fee" });
    const min = this.minLovelace(fee.feeAddress, { lovelace: due });
    return output({ address: fee.feeAddress, value: { lovelace: due > min ? due : min }, label: "fee" });
  }

  /** A key sponsor signs. Script sponsors need a withdraw-0 the caller adds. */
  private authorize(sponsor: Credential) {
    if (sponsor.kind !== "key") throw new Error("Script sponsors are not supported by these builders yet");
    return guard.pubKey({ keyHash: sponsor.hash });
  }

  private minLovelace(address: string, value: Record<string, bigint>, datum?: Data): bigint {
    const amount = Object.entries(value).map(([unit, q]) => ({ unit, quantity: q.toString() }));
    if (!amount.some((a) => a.unit === "lovelace")) amount.unshift({ unit: "lovelace", quantity: "0" });
    return getOutputMinLovelace({
      address,
      amount,
      datum: datum === undefined ? undefined : { type: "Inline", data: { type: "Mesh", content: datum } },
    });
  }
}

/**
 * Claims per transaction. The devnet measurement (devnet/measurements.md) fit
 * 25 against a 170-leaf trie before the 16 KB size limit; proofs grow with
 * the trie, so the default keeps a margin.
 */
export const MAX_CLAIMS_PER_TX = 20;

/** The payment key credential of an address. */
export function walletCredential(address: string): Credential {
  const hash = paymentKeyHashOf(address);
  return { kind: "key", hash };
}

function paymentKeyHashOf(address: string): string {
  const { pubKeyHash } = deserializeAddress(address);
  if (!pubKeyHash) throw new Error(`${address} has no payment key`);
  return pubKeyHash;
}
