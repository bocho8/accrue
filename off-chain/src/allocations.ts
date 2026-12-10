import { type Data, mConStr0, mConStr1, mConStr2 } from "@meshsdk/core";
import { Trie } from "@aiken-lang/merkle-patricia-forestry";

import { blake2b256, type ClaimItem, type Credential } from "./encoding.js";

// Allocation tries and the allocation file. A shard's root commits to its
// unclaimed allocations; Publish stores it and Claim deletes leaves with
// proofs. Leaves are fixed-width bytes (see spec/campaign.md, "Allocation
// trie") so they match on-chain/lib/accrue/allocations.ak by concatenation.
//
// The MPF library uses Node's Buffer, assert and util. A browser bundle needs
// polyfills for those (vite-plugin-node-polyfills does it).

/** What one participant earned in one epoch. */
export type Allocation = {
  beneficiary: Credential;
  epoch: number;
  amount: bigint;
  /** POSIX ms. The grant starts vesting at vestStart plus the campaign's cliff. */
  vestStart: number;
};

const u64 = (n: bigint | number) => {
  const b = Buffer.alloc(8);
  b.writeBigUInt64BE(BigInt(n));
  return b.toString("hex");
};

/** Trie key, hex: credential tag ++ 28-byte hash ++ u64_be(epoch). */
export function leafKey(beneficiary: Credential, epoch: number): string {
  return (beneficiary.kind === "key" ? "00" : "01") + beneficiary.hash + u64(epoch);
}

/** Trie value, hex: u64_be(amount) ++ u64_be(vest_start). */
export function leafValue(amount: bigint, vestStart: number): string {
  return u64(amount) + u64(vestStart);
}

/** The hash bucket a leaf falls in among K: floor(blake2b_256(key)[0] * K / 256). */
export function shardIndex(keyHex: string, shards: number): number {
  if (!(shards >= 1 && shards <= 256)) throw new Error("K must be between 1 and 256");
  const first = Number.parseInt(blake2b256(Buffer.from(keyHex, "hex")).slice(0, 2), 16);
  return Math.floor((first * shards) / 256);
}

export const EMPTY_ROOT = "00".repeat(32);

/** One allocation as the file lists it. Amounts are decimal strings. */
export type FileAllocation = {
  beneficiary: Credential;
  amount: string;
  vestStart: number;
  key: string;
  value: string;
};

export type FileShard = {
  /** Position in the Publish roots, and the shard datum's `shard` field. */
  index: number;
  root: string;
  /** Sum of the shard's amounts: what Publish funds it with. */
  total: string;
  allocations: FileAllocation[];
};

/**
 * `allocations/<campaign>/<epoch>.json`. Anyone can hash it, compare with the
 * shards' `allocations_hash`, and rebuild each root. Empty hash buckets are
 * left out, because Publish refuses an empty root.
 */
export type AllocationFile = {
  version: 1;
  campaign: string;
  epoch: number;
  /** K, the number of hash buckets leaves were split over. */
  buckets: number;
  shards: FileShard[];
};

export type EpochAllocations = {
  file: AllocationFile;
  /** The exact bytes to publish. */
  text: string;
  /** blake2b-256 of `text`: the shards' allocations_hash. */
  hash: string;
};

function toFileAllocation(a: Allocation): FileAllocation {
  return {
    beneficiary: { kind: a.beneficiary.kind, hash: a.beneficiary.hash.toLowerCase() },
    amount: a.amount.toString(),
    vestStart: a.vestStart,
    key: leafKey(a.beneficiary, a.epoch).toLowerCase(),
    value: leafValue(a.amount, a.vestStart),
  };
}

function fromFileAllocation(a: FileAllocation, epoch: number): Allocation {
  return { beneficiary: a.beneficiary, epoch, amount: BigInt(a.amount), vestStart: a.vestStart };
}

async function rootOf(leaves: { key: string; value: string }[]): Promise<string> {
  if (leaves.length === 0) return EMPTY_ROOT;
  const trie = await Trie.fromList(
    leaves.map((l) => ({ key: Buffer.from(l.key, "hex"), value: Buffer.from(l.value, "hex") })),
  );
  return trie.hash ? trie.hash.toString("hex") : EMPTY_ROOT;
}

/** Fixed key order and layout, so the same allocations always hash the same. */
function serialize(file: AllocationFile): string {
  return `${JSON.stringify(file, null, 2)}\n`;
}

/**
 * Split an epoch's allocations over K hash buckets, build each shard's trie,
 * and write the allocation file.
 */
export async function buildEpoch(input: {
  campaign: string;
  epoch: number;
  shards: number;
  allocations: Allocation[];
}): Promise<EpochAllocations> {
  const buckets: FileAllocation[][] = Array.from({ length: input.shards }, () => []);
  const seen = new Set<string>();
  for (const a of input.allocations) {
    if (a.epoch !== input.epoch) throw new Error(`allocation for epoch ${a.epoch} in epoch ${input.epoch}`);
    if (a.amount <= 0n) throw new Error("allocation amounts must be positive");
    const entry = toFileAllocation(a);
    if (seen.has(entry.key)) throw new Error(`${a.beneficiary.hash} appears twice in epoch ${a.epoch}`);
    seen.add(entry.key);
    buckets[shardIndex(entry.key, input.shards)].push(entry);
  }
  const shards: FileShard[] = [];
  for (const bucket of buckets) {
    if (bucket.length === 0) continue;
    bucket.sort((x, y) => (x.key < y.key ? -1 : 1));
    shards.push({
      index: shards.length,
      root: await rootOf(bucket),
      total: bucket.reduce((s, a) => s + BigInt(a.amount), 0n).toString(),
      allocations: bucket,
    });
  }
  const file: AllocationFile = {
    version: 1,
    campaign: input.campaign,
    epoch: input.epoch,
    buckets: input.shards,
    shards,
  };
  const text = serialize(file);
  return { file, text, hash: blake2b256(new TextEncoder().encode(text)) };
}

/** Read a published allocation file, hash it, and check every root. */
export async function parseAllocationFile(text: string): Promise<EpochAllocations> {
  const file = JSON.parse(text) as AllocationFile;
  for (const shard of file.shards) {
    for (const a of shard.allocations) {
      if (a.key !== leafKey(a.beneficiary, file.epoch) || a.value !== leafValue(BigInt(a.amount), a.vestStart)) {
        throw new Error(`allocation ${a.key} does not match its fields, so its root would not either`);
      }
    }
    if ((await rootOf(shard.allocations)) !== shard.root) {
      throw new Error(`shard ${shard.index}: allocations do not rebuild the published root`);
    }
  }
  return { file, text, hash: blake2b256(new TextEncoder().encode(text)) };
}

/** The allocations of one shard of a file. */
export function shardAllocations(file: AllocationFile, index: number): Allocation[] {
  const shard = file.shards.find((s) => s.index === index);
  if (!shard) throw new Error(`no shard ${index} in epoch ${file.epoch}`);
  return shard.allocations.map((a) => fromFileAllocation(a, file.epoch));
}

/** An MPF proof (the library's JSON form) as the on-chain `Proof` data. */
function proofToData(steps: ProofStepJson[]): Data {
  return steps.map((step) => {
    switch (step.type) {
      case "branch":
        return mConStr0([step.skip, step.neighbors]);
      case "fork":
        return mConStr1([
          step.skip,
          mConStr0([step.neighbor.nibble, step.neighbor.prefix, step.neighbor.root]),
        ]);
      case "leaf":
        return mConStr2([step.skip, step.neighbor.key, step.neighbor.value]);
    }
  });
}

type ProofStepJson =
  | { type: "branch"; skip: number; neighbors: string }
  | { type: "fork"; skip: number; neighbor: { nibble: number; prefix: string; root: string } }
  | { type: "leaf"; skip: number; neighbor: { key: string; value: string } };

/**
 * Claim items for `claims`, in order, against a shard that still holds
 * `remaining`. Each proof is against the root the previous item leaves, as
 * the validator checks them. Returns the root before and after.
 */
export async function proveClaims(
  remaining: Allocation[],
  claims: Allocation[],
): Promise<{ items: ClaimItem[]; rootBefore: string; root: string }> {
  const trie = await Trie.fromList(
    remaining.map((a) => ({
      key: Buffer.from(leafKey(a.beneficiary, a.epoch), "hex"),
      value: Buffer.from(leafValue(a.amount, a.vestStart), "hex"),
    })),
  );
  const rootBefore = trie.hash ? trie.hash.toString("hex") : EMPTY_ROOT;
  const items: ClaimItem[] = [];
  for (const a of claims) {
    const key = Buffer.from(leafKey(a.beneficiary, a.epoch), "hex");
    const held = await trie.get(key);
    if (held === undefined || held.toString("hex") !== leafValue(a.amount, a.vestStart)) {
      throw new Error(`allocation ${key.toString("hex")} is not in the shard`);
    }
    const proof = await trie.prove(key);
    items.push({
      beneficiary: a.beneficiary,
      epoch: a.epoch,
      amount: a.amount,
      vestStart: a.vestStart,
      proof: proofToData(proof.toJSON() as ProofStepJson[]),
    });
    await trie.delete(key);
  }
  return { items, rootBefore, root: trie.hash ? trie.hash.toString("hex") : EMPTY_ROOT };
}
