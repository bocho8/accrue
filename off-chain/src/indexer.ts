import { deserializeAddress } from "@meshsdk/core";

import { type Allocation, buildEpoch, type EpochAllocations } from "./allocations.js";
import type { Credential } from "./encoding.js";
import type { ChainHistory } from "./history.js";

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

/**
 * The demo's qualifying action: sending `unit` to `address`. The depositor is
 * the payment credential of the transaction's first input in ledger order
 * (by tx hash, then index), so every history API names the same one.
 */
export class DepositSource implements QualifyingActionSource {
  constructor(
    private readonly config: {
      history: ChainHistory;
      address: string;
      unit: string;
      /** Blocks a transaction must be buried under before it counts. */
      finalityDepth: number;
    },
  ) {}

  async actions(window: EpochWindow): Promise<QualifyingAction[]> {
    const { history, address, unit, finalityDepth } = this.config;
    const tip = await history.tip();
    if (tip.time < window.to) {
      throw new Error("The epoch window has not closed yet, so its deposits are not final");
    }
    const finalHeight = tip.height - finalityDepth;

    const inWindow = (await history.addressTxs(address)).filter((tx) => tx.blockTime >= window.from && tx.blockTime < window.to);
    const late = inWindow.find((tx) => tx.blockHeight > finalHeight);
    if (late) throw new Error(`Deposit ${late.txHash} is not final yet (${finalityDepth} blocks needed)`);

    const actions: QualifyingAction[] = [];
    for (const tx of await history.txs(inWindow.map((t) => t.txHash))) {
      const [first] = [...tx.inputs].sort((a, b) =>
        a.txHash === b.txHash ? a.outputIndex - b.outputIndex : a.txHash < b.txHash ? -1 : 1,
      );
      const sender = first?.address;
      if (!sender || sender === address) continue;
      const weight = tx.outputs
        .filter((o) => o.address === address)
        .flatMap((o) => o.amount)
        .filter((a) => a.unit === unit)
        .reduce((s, a) => s + BigInt(a.quantity), 0n);
      if (weight === 0n) continue;
      const { pubKeyHash, scriptHash } = deserializeAddress(sender);
      const participant: Credential = pubKeyHash
        ? { kind: "key", hash: pubKeyHash }
        : { kind: "script", hash: scriptHash };
      actions.push({ participant, weight, txHash: tx.txHash, time: tx.blockTime });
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
 * What the indexer counted for an epoch, saved next to its allocation file
 * as <epoch>.actions.json so anyone can recheck the split and the report can
 * show the epoch's qualifying volume.
 */
export type EpochActions = {
  version: 1;
  campaign: string;
  epoch: number;
  window: EpochWindow;
  qualifyingVolume: string;
  actions: { participant: Credential; weight: string; txHash: string; time: number }[];
};

export function epochActionsText(input: { campaign: string; epoch: number; window: EpochWindow; actions: QualifyingAction[] }): string {
  const file: EpochActions = {
    version: 1,
    campaign: input.campaign,
    epoch: input.epoch,
    window: input.window,
    qualifyingVolume: input.actions.reduce((s, a) => s + a.weight, 0n).toString(),
    actions: input.actions.map((a) => ({ participant: a.participant, weight: a.weight.toString(), txHash: a.txHash, time: a.time })),
  };
  return `${JSON.stringify(file, null, 2)}\n`;
}

/**
 * An epoch's allocation file: the source's actions in the epoch window, the
 * budget split pro rata, vesting from the window's end, over `shards` buckets.
 * Also returns the actions file that goes next to it.
 */
export async function computeEpoch(input: {
  campaign: string;
  epoch: number;
  plan: { firstEpochStart: number; epochLengthMs: number; epochBudget: string; shards: number };
  source: QualifyingActionSource;
}): Promise<EpochAllocations & { actions: QualifyingAction[]; actionsText: string }> {
  const window = epochWindow(input.plan, input.epoch);
  const actions = await input.source.actions(window);
  const allocations = allocateProRata(actions, BigInt(input.plan.epochBudget), {
    epoch: input.epoch,
    vestStart: window.to,
  });
  const built = await buildEpoch({ campaign: input.campaign, epoch: input.epoch, shards: input.plan.shards, allocations });
  return { ...built, actions, actionsText: epochActionsText({ campaign: input.campaign, epoch: input.epoch, window, actions }) };
}
