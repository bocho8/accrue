import { describe, expect, it } from "vitest";

import { allocateProRata, DepositSource, type QualifyingAction } from "./indexer.js";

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
function fakeApi(tipHeight: number) {
  const txs = [
    { tx_hash: "a1", block_height: 10, block_time: 100 },
    { tx_hash: "a2", block_height: 11, block_time: 150 },
    { tx_hash: "a3", block_height: 19, block_time: 190 },
    { tx_hash: "a4", block_height: 20, block_time: 300 },
  ];
  const utxos: Record<string, unknown> = {
    a1: {
      inputs: [{ address: ALICE_ADDR, amount: [] }],
      outputs: [
        { address: DEPOSIT, amount: [{ unit: "lovelace", quantity: "2000000" }, { unit: UNIT, quantity: "40" }] },
        { address: ALICE_ADDR, amount: [{ unit: UNIT, quantity: "60" }] },
      ],
    },
    a2: {
      // Pays ada only: not a deposit of the token.
      inputs: [{ address: ALICE_ADDR, amount: [] }],
      outputs: [{ address: DEPOSIT, amount: [{ unit: "lovelace", quantity: "2000000" }] }],
    },
    a3: {
      inputs: [{ address: ALICE_ADDR, amount: [] }],
      outputs: [{ address: DEPOSIT, amount: [{ unit: UNIT, quantity: "5" }] }],
    },
    a4: {
      inputs: [{ address: ALICE_ADDR, amount: [] }],
      outputs: [{ address: DEPOSIT, amount: [{ unit: UNIT, quantity: "7" }] }],
    },
  };
  return {
    async get(path: string) {
      if (path === "blocks/latest") return { height: tipHeight, time: 400 };
      if (path.startsWith(`addresses/${DEPOSIT}/transactions`)) {
        return path.includes("page=1") ? txs : [];
      }
      const m = /^txs\/(\w+)\/utxos$/.exec(path);
      if (m) return utxos[m[1]];
      throw new Error(`unexpected ${path}`);
    },
  };
}

describe("deposit source", () => {
  it("reads token deposits inside the window from final blocks", async () => {
    const source = new DepositSource({ api: fakeApi(21), address: DEPOSIT, unit: UNIT, finalityDepth: 2 });
    const actions = await source.actions({ from: 100_000, to: 300_000 });
    // a1 (40) and a3 (5); a2 holds no token; a4 is outside the window.
    expect(actions.map((a) => [a.txHash, a.weight])).toEqual([
      ["a1", 40n],
      ["a3", 5n],
    ]);
    expect(actions[0].participant).toEqual({ kind: "key", hash: "a1100000000000000000000000000000000000000000000000000000" });
  });

  it("refuses to index a window whose blocks are not final yet", async () => {
    const source = new DepositSource({ api: fakeApi(20), address: DEPOSIT, unit: UNIT, finalityDepth: 2 });
    await expect(source.actions({ from: 100_000, to: 300_000 })).rejects.toThrow(/final/);
  });
});
