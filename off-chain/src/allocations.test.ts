import { createHash } from "node:crypto";

import { serializeData } from "@meshsdk/core";
import { describe, expect, it } from "vitest";

import {
  type Allocation,
  buildEpoch,
  leafKey,
  leafValue,
  parseAllocationFile,
  proveClaims,
  shardIndex,
} from "./allocations.js";
import { blake2b256 } from "./encoding.js";

// Expected roots come from on-chain/lib/fixtures.ak, which the on-chain tests
// check against the validator's own key and value encoding.
const VEST_START = 1_700_000_000_000;
const alice: Allocation = {
  beneficiary: { kind: "key", hash: "a1000000000000000000000000000000000000000000000000000001" },
  epoch: 1,
  amount: 500n,
  vestStart: VEST_START,
};
const bob: Allocation = {
  beneficiary: { kind: "key", hash: "b0000000000000000000000000000000000000000000000000000002" },
  epoch: 1,
  amount: 300n,
  vestStart: VEST_START,
};
const script: Allocation = {
  beneficiary: { kind: "script", hash: "5c0000000000000000000000000000000000000000000000000000c5" },
  epoch: 1,
  amount: 200n,
  vestStart: VEST_START,
};
const PUBLISHED_ROOT = "016502cf18a7f05e105764deb652e08a621d6e6b6039b5b101976d080edbb7af";
const AFTER_ALICE_AND_BOB = "1b77d8c7f60501e1b0498989b6bfc5130ad37a5a5aec59e90a690b9e9384aec8";
const CAMPAIGN = "33d6de6fe660e20cac71f6a0166ca4007e8b88a2d86780d9c8deb6a8";

describe("trie leaves", () => {
  it("encodes the key as tag ++ hash ++ u64_be(epoch)", () => {
    expect(leafKey(alice.beneficiary, 1)).toBe(`00${alice.beneficiary.hash}0000000000000001`);
    expect(leafKey(script.beneficiary, 258)).toBe(`01${script.beneficiary.hash}0000000000000102`);
  });

  it("encodes the value as u64_be(amount) ++ u64_be(vest_start)", () => {
    expect(leafValue(500n, VEST_START)).toBe("00000000000001f40000018bcfe56800");
  });
});

describe("epoch roots", () => {
  it("matches the on-chain published root for a one-shard epoch", async () => {
    const epoch = await buildEpoch({ campaign: CAMPAIGN, epoch: 1, shards: 1, allocations: [alice, bob, script] });
    expect(epoch.file.shards).toHaveLength(1);
    expect(epoch.file.shards[0].root).toBe(PUBLISHED_ROOT);
    expect(epoch.file.shards[0].total).toBe("1000");
  });

  it("matches the 1000-leaf bench root", async () => {
    const big: Allocation[] = [];
    for (let i = 0; i < 1000; i++) {
      const hash = createHash("sha256").update(`participant-${i}`).digest("hex").slice(0, 56);
      big.push({ beneficiary: { kind: "key", hash }, epoch: 1 + (i % 4), amount: BigInt(1000 + i), vestStart: VEST_START });
    }
    // Leaves of four epochs in one trie: build it through proveClaims, which
    // starts from any leaf set.
    const { root, rootBefore } = await proveClaims(big, big.slice(0, 20));
    expect(rootBefore).toBe("2fb611a9589f7e5e5b18b6c97a4227040c65b0eb1b573ff071f9335b49b001ff");
    expect(root).toBe("afa2eaddfd01c103aa7c925017a436d607ac23d18e65a1a89f78accee1ae0423");
  });

  it("refuses two allocations for one participant in one epoch", async () => {
    await expect(
      buildEpoch({ campaign: CAMPAIGN, epoch: 1, shards: 1, allocations: [alice, { ...alice, amount: 1n }] }),
    ).rejects.toThrow(/twice/);
  });
});

describe("claims", () => {
  it("proves alice then bob and lands on the on-chain root", async () => {
    const { items, root } = await proveClaims([alice, bob, script], [alice, bob]);
    expect(root).toBe(AFTER_ALICE_AND_BOB);
    // Alice's proof is one Branch step with these 128 neighbor bytes.
    const cbor = serializeData(items[0].proof, "Mesh");
    expect(cbor).toContain("b22df1a126b5ba4e33c16fd6157507610e55ffce20dae7ac44cae168a463612a");
    expect(items.map((i) => i.amount)).toEqual([500n, 300n]);
  });

  it("empties the trie to 32 zero bytes", async () => {
    const { root } = await proveClaims([script], [script]);
    expect(root).toBe("00".repeat(32));
  });

  it("refuses a claim for a leaf the trie does not hold", async () => {
    await expect(proveClaims([alice], [bob])).rejects.toThrow(/not in the shard/);
  });
});

describe("shard split", () => {
  it("puts a leaf in shard floor(blake2b_256(key)[0] * K / 256)", () => {
    // blake2b_256 of alice's key starts with byte 0x...; with K = 1 every
    // leaf is in shard 0, with K = 256 the shard is that first byte.
    const key = leafKey(alice.beneficiary, 1);
    expect(shardIndex(key, 1)).toBe(0);
    const first = shardIndex(key, 256);
    expect(shardIndex(key, 2)).toBe(first >= 128 ? 1 : 0);
    expect(shardIndex(key, 4)).toBe(Math.floor((first * 4) / 256));
  });

  it("splits an epoch so each shard root covers only its own leaves", async () => {
    const many: Allocation[] = Array.from({ length: 40 }, (_, i) => ({
      beneficiary: { kind: "key" as const, hash: i.toString(16).padStart(56, "0") },
      epoch: 3,
      amount: BigInt(i + 1),
      vestStart: VEST_START,
    }));
    const epoch = await buildEpoch({ campaign: CAMPAIGN, epoch: 3, shards: 2, allocations: many });
    const [s0, s1] = epoch.file.shards;
    expect(s0.allocations.length + s1.allocations.length).toBe(40);
    expect(BigInt(s0.total) + BigInt(s1.total)).toBe(820n);
    for (const s of epoch.file.shards) {
      for (const a of s.allocations) expect(shardIndex(a.key, 2)).toBe(s.index);
    }
  });
});

describe("allocation file", () => {
  it("hashes the exact bytes it publishes, independent of input order", async () => {
    const a = await buildEpoch({ campaign: CAMPAIGN, epoch: 1, shards: 2, allocations: [alice, bob, script] });
    const b = await buildEpoch({ campaign: CAMPAIGN, epoch: 1, shards: 2, allocations: [script, alice, bob] });
    expect(a.text).toBe(b.text);
    expect(a.hash).toBe(b.hash);
    // blake2b-256 of the empty string, a published test vector, pins the hash
    // function itself.
    expect(blake2b256(new Uint8Array())).toBe("0e5751c026e543b2e8ab2eb06099daa1d1e5df47778f7787faab45cdf12fe3a8");
    expect(a.hash).toBe(blake2b256(new TextEncoder().encode(a.text)));
  });

  it("parses a published file back and checks its roots", async () => {
    const built = await buildEpoch({ campaign: CAMPAIGN, epoch: 1, shards: 2, allocations: [alice, bob, script] });
    const parsed = await parseAllocationFile(built.text);
    expect(parsed.hash).toBe(built.hash);
    expect(parsed.file).toEqual(built.file);
    const tampered = built.text.replace('"500"', '"501"');
    await expect(parseAllocationFile(tampered)).rejects.toThrow(/root/);
  });
});
