import { describe, expect, it } from "vitest";

import { pubKeyAddress, serializeAddressObj } from "@meshsdk/core";

import type { ChainHistory, TxDetail, TxRef } from "./history.js";
import { allocateProRata, DepositSource, epochActionsText, type QualifyingAction } from "./indexer.js";

const cred = (n: number) => ({ kind: "key" as const, hash: n.toString(16).padStart(56, "0") });
const action = (n: number, weight: bigint): QualifyingAction => ({
  participant: cred(n),
  weight,
  txHash: `${n}`.padStart(64, "0"),
  time: 0,
});

const amounts = (as: { beneficiary: { hash: string }; amount: bigint }[]) =>
  Object.fromEntries(as.map((a) => [Number.parseInt(a.beneficiary.hash, 16), a.amount]));

describe("pro-rata allocation", () => {
  it("splits exactly when the budget divides", () => {
    const out = allocateProRata([action(1, 3n), action(2, 7n)], 1000n, { epoch: 1, vestStart: 5 });
    expect(amounts(out)).toEqual({ 1: 300n, 2: 700n });
    expect(out[0]).toMatchObject({ epoch: 1, vestStart: 5 });
  });

  it("floors every share and gives the remainder to the largest depositor", () => {
    // 100 * 2/7 = 28.57, 100 * 5/7 = 71.43: floors 28 + 71 = 99, the 1 left
    // goes to participant 2.
    const out = allocateProRata([action(1, 2n), action(2, 5n)], 100n, { epoch: 1, vestStart: 0 });
    expect(amounts(out)).toEqual({ 1: 28n, 2: 72n });
  });

  it("breaks a tie for largest by the lowest key bytes", () => {
    const out = allocateProRata([action(3, 1n), action(2, 1n), action(1, 1n)], 100n, { epoch: 1, vestStart: 0 });
    expect(amounts(out)).toEqual({ 1: 34n, 2: 33n, 3: 33n });
  });

  it("ranks script credentials after key credentials with the same hash", () => {
    const script = { ...action(1, 1n), participant: { kind: "script" as const, hash: cred(1).hash } };
    const out = allocateProRata([script, action(1, 1n)], 3n, { epoch: 1, vestStart: 0 });
    expect(out.find((a) => a.beneficiary.kind === "key")!.amount).toBe(2n);
  });

  it("adds up several actions of one participant", () => {
    const out = allocateProRata([action(1, 1n), action(1, 1n), action(2, 2n)], 10n, { epoch: 1, vestStart: 0 });
    expect(amounts(out)).toEqual({ 1: 5n, 2: 5n });
  });

  it("drops participants whose share floors to zero, and always spends the budget", () => {
    const out = allocateProRata([action(1, 1n), action(2, 1000n)], 10n, { epoch: 1, vestStart: 0 });
    expect(amounts(out)).toEqual({ 2: 10n });
  });

  it("allocates nothing without actions", () => {
    expect(allocateProRata([], 10n, { epoch: 1, vestStart: 0 })).toEqual([]);
  });
});

// Blockfrost-shaped answers for a deposit address with three transactions.
const DEPOSIT = "addr_test1wdeposit";
const UNIT = `${"ab".repeat(28)}44454d4f`;
const ALICE_ADDR = "addr_test1vzs3qqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqml0hy6";
const BOB_ADDR = serializeAddressObj(pubKeyAddress("b0b0".padEnd(56, "0")), 0);

/** A ChainHistory holding four transactions to the deposit address. */
function fakeHistory(tipHeight: number): ChainHistory {
  const at = (txHash: string, blockHeight: number, blockTime: number): TxRef => ({ txHash, blockHeight, blockTime });
  const refs = [at("a1", 10, 100_000), at("a2", 11, 150_000), at("a3", 19, 190_000), at("a4", 20, 300_000)];
  const input = (address: string, txHash = "00".repeat(32)) => ({ txHash, outputIndex: 0, address, amount: [], inlineDatum: null });
  const out = (address: string, amount: { unit: string; quantity: string }[]) => ({ outputIndex: 0, address, amount, inlineDatum: null });
  const details: Record<string, Pick<TxDetail, "inputs" | "outputs">> = {
    a1: {
      inputs: [input(ALICE_ADDR)],
      outputs: [
        out(DEPOSIT, [{ unit: "lovelace", quantity: "2000000" }, { unit: UNIT, quantity: "40" }]),
        out(ALICE_ADDR, [{ unit: UNIT, quantity: "60" }]),
      ],
    },
    // Pays ada only: not a deposit of the token.
    a2: { inputs: [input(ALICE_ADDR)], outputs: [out(DEPOSIT, [{ unit: "lovelace", quantity: "2000000" }])] },
    // Two inputs: the depositor is the one first in ledger order, wherever the API lists it.
    a3: {
      inputs: [input(BOB_ADDR, "ff".repeat(32)), input(ALICE_ADDR, "01".repeat(32))],
      outputs: [out(DEPOSIT, [{ unit: UNIT, quantity: "5" }])],
    },
    a4: { inputs: [input(ALICE_ADDR)], outputs: [out(DEPOSIT, [{ unit: UNIT, quantity: "7" }])] },
  };
  return {
    tip: async () => ({ height: tipHeight, time: 400_000 }),
    addressTxs: async (address) => (address === DEPOSIT ? refs : []),
    assetTxs: async () => [],
    txs: async (hashes) => hashes.map((h) => ({ ...refs.find((r) => r.txHash === h)!, ...details[h] })),
    redeemers: async () => [],
  };
}

describe("deposit source", () => {
  it("reads token deposits inside the window from final blocks", async () => {
    const source = new DepositSource({ history: fakeHistory(21), address: DEPOSIT, unit: UNIT, finalityDepth: 2 });
    const actions = await source.actions({ from: 100_000, to: 300_000 });
    // a1 (40) and a3 (5); a2 holds no token; a4 is outside the window.
    expect(actions.map((a) => [a.txHash, a.weight])).toEqual([
      ["a1", 40n],
      ["a3", 5n],
    ]);
    expect(actions[0].participant).toEqual({ kind: "key", hash: "a1100000000000000000000000000000000000000000000000000000" });
    expect(actions[1].participant).toEqual(actions[0].participant);
  });

  it("refuses to index a window whose blocks are not final yet", async () => {
    const source = new DepositSource({ history: fakeHistory(20), address: DEPOSIT, unit: UNIT, finalityDepth: 2 });
    await expect(source.actions({ from: 100_000, to: 300_000 })).rejects.toThrow(/final/);
  });
});

describe("epoch actions file", () => {
  it("records the window, each action and the qualifying volume", () => {
    const actions: QualifyingAction[] = [
      { participant: { kind: "key", hash: "aa" }, weight: 40n, txHash: "a1", time: 100_000 },
      { participant: { kind: "key", hash: "bb" }, weight: 5n, txHash: "a3", time: 190_000 },
    ];
    const parsed = JSON.parse(epochActionsText({ campaign: "c0", epoch: 1, window: { from: 100_000, to: 300_000 }, actions }));
    expect(parsed).toEqual({
      version: 1,
      campaign: "c0",
      epoch: 1,
      window: { from: 100_000, to: 300_000 },
      qualifyingVolume: "45",
      actions: [
        { participant: { kind: "key", hash: "aa" }, weight: "40", txHash: "a1", time: 100_000 },
        { participant: { kind: "key", hash: "bb" }, weight: "5", txHash: "a3", time: 190_000 },
      ],
    });
  });
});
