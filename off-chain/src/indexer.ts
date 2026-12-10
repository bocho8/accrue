import { deserializeAddress } from "@meshsdk/core";

import { type Allocation, buildEpoch, type EpochAllocations } from "./allocations.js";
import type { Credential } from "./encoding.js";

// Turns qualifying actions into an epoch's allocations. The source of actions
// sits behind QualifyingActionSource so a DEX event reader can replace the
// demo deposit reader without touching the allocation maths.

/** One qualifying action: `weight` counts toward the participant's share. */
export type QualifyingAction = {
  participant: Credential;
  weight: bigint;
  txHash: string;
  /** POSIX ms of the block that holds it. */
  time: number;
};

/** An epoch's window, POSIX ms, `from` inclusive and `to` exclusive. */
export type EpochWindow = { from: number; to: number };

export interface QualifyingActionSource {
  /** Every final action in the window. Throws while the window can still change. */
  actions(window: EpochWindow): Promise<QualifyingAction[]>;
}

/** Credential tag then hash: the order of the trie keys within one epoch. */
const keyBytes = (c: Credential) => (c.kind === "key" ? "00" : "01") + c.hash.toLowerCase();

/**
 * Split `budget` pro rata by weight. Each share is floored; the remainder
 * goes to the participant with the largest weight, ties to the lowest key
 * bytes, so anyone recomputing gets the same numbers. Participants whose share
 * floors to zero get no allocation, because a leaf must be positive.
 */
export function allocateProRata(
  actions: QualifyingAction[],
  budget: bigint,
  at: { epoch: number; vestStart: number },
): Allocation[] {
  const weights = new Map<string, { participant: Credential; weight: bigint }>();
  for (const a of actions) {
    if (a.weight <= 0n) continue;
    const k = keyBytes(a.participant);
    const entry = weights.get(k) ?? { participant: a.participant, weight: 0n };
    entry.weight += a.weight;
    weights.set(k, entry);
  }
  const total = [...weights.values()].reduce((s, e) => s + e.weight, 0n);
  if (total === 0n || budget <= 0n) return [];

  const ranked = [...weights.entries()]
    .sort(([ka, a], [kb, b]) => (a.weight !== b.weight ? (a.weight > b.weight ? -1 : 1) : ka < kb ? -1 : 1))
    .map(([, e]) => ({ ...e, amount: (budget * e.weight) / total }));
  const spent = ranked.reduce((s, e) => s + e.amount, 0n);
  ranked[0].amount += budget - spent;

  return ranked
    .filter((e) => e.amount > 0n)
    .sort((a, b) => (keyBytes(a.participant) < keyBytes(b.participant) ? -1 : 1))
    .map((e) => ({ beneficiary: e.participant, epoch: at.epoch, amount: e.amount, vestStart: at.vestStart }));
}

/** The part of a Blockfrost-compatible API the deposit source reads. Mesh providers have it. */
export type BlockfrostApi = { get(path: string): Promise<any> };

type AddressTx = { tx_hash: string; block_height: number; block_time: number };
type TxUtxos = {
  inputs: { address: string }[];
  outputs: { address: string; amount: { unit: string; quantity: string }[] }[];
};

/**
 * The demo's qualifying action: sending `unit` to `address`. The depositor is
 * the payment credential of the transaction's first input. Reads Blockfrost,
 * Demeter's Blockfrost port, or Yaci Store. Koios does not serve these paths.
 */
export class DepositSource implements QualifyingActionSource {
  constructor(
    private readonly config: {
      api: BlockfrostApi;
      address: string;
      unit: string;
      /** Blocks a transaction must be buried under before it counts. */
      finalityDepth: number;
    },
  ) {}

  async actions(window: EpochWindow): Promise<QualifyingAction[]> {
    const { api, address, unit, finalityDepth } = this.config;
    const tip = await api.get("blocks/latest");
    if (Number(tip.time) * 1000 < window.to) {
      throw new Error("The epoch window has not closed yet, so its deposits are not final");
    }
    const finalHeight = Number(tip.height) - finalityDepth;

    const txs: AddressTx[] = [];
    for (let page = 1; ; page++) {
      const batch: AddressTx[] = await api.get(
        `addresses/${address}/transactions?page=${page}&count=100&order=asc`,
      );
      txs.push(...batch);
      if (batch.length < 100) break;
    }

    const actions: QualifyingAction[] = [];
    for (const tx of txs) {
      const time = tx.block_time * 1000;
      if (time < window.from || time >= window.to) continue;
      if (tx.block_height > finalHeight) {
        throw new Error(`Deposit ${tx.tx_hash} is not final yet (${finalityDepth} blocks needed)`);
      }
      const utxos: TxUtxos = await api.get(`txs/${tx.tx_hash}/utxos`);
      const sender = utxos.inputs[0]?.address;
      if (!sender || sender === address) continue;
      const weight = utxos.outputs
        .filter((o) => o.address === address)
        .flatMap((o) => o.amount)
        .filter((a) => a.unit === unit)
        .reduce((s, a) => s + BigInt(a.quantity), 0n);
      if (weight === 0n) continue;
      const { pubKeyHash, scriptHash } = deserializeAddress(sender);
      const participant: Credential = pubKeyHash
        ? { kind: "key", hash: pubKeyHash }
        : { kind: "script", hash: scriptHash };
      actions.push({ participant, weight, txHash: tx.tx_hash, time });
    }
    return actions;
  }
}

/** The window of epoch `epoch` (from 1) of a campaign plan. */
export function epochWindow(plan: { firstEpochStart: number; epochLengthMs: number }, epoch: number): EpochWindow {
  const from = plan.firstEpochStart + (epoch - 1) * plan.epochLengthMs;
  return { from, to: from + plan.epochLengthMs };
}

/**
 * An epoch's allocation file: the source's actions in the epoch window, the
 * budget split pro rata, vesting from the window's end, over `shards` buckets.
 */
export async function computeEpoch(input: {
  campaign: string;
  epoch: number;
  plan: { firstEpochStart: number; epochLengthMs: number; epochBudget: string; shards: number };
  source: QualifyingActionSource;
}): Promise<EpochAllocations> {
  const window = epochWindow(input.plan, input.epoch);
  const actions = await input.source.actions(window);
  const allocations = allocateProRata(actions, BigInt(input.plan.epochBudget), {
    epoch: input.epoch,
    vestStart: window.to,
  });
  return buildEpoch({ campaign: input.campaign, epoch: input.epoch, shards: input.plan.shards, allocations });
}
