import {
  type Data,
  deserializeDatum,
  mConStr0,
  mConStr1,
  mConStr2,
  mConStr3,
} from "@meshsdk/core";
import { type Credential, credentialToData, type VestingDatum } from "@contracts-library/meshjs";
import blake from "blakejs";

// Off-chain mirror of on-chain/lib/accrue/types.ak. Field order and
// constructor indexes follow the blueprint, so the validator sees these values
// byte for byte. No Node-only imports: the frontend bundles this module.

export type { Credential };

/** The reward asset. Ada is `{ policyId: "", assetName: "" }`. */
export type Asset = { policyId: string; assetName: string };

export const ADA_ASSET: Asset = { policyId: "", assetName: "" };

/** The unit Mesh uses for an asset: "lovelace" or policy id ++ hex name. */
export function assetUnit(asset: Asset): string {
  return asset.policyId === "" ? "lovelace" : asset.policyId + asset.assetName;
}

/** Schedule fields every shard copies from its campaign. Times in POSIX ms. */
type Schedule = {
  sponsor: Credential;
  reward: Asset;
  vestCliff: number;
  vestDuration: number;
  recoveryAfter: number;
  claimDeadline: number;
};

export type Campaign = Schedule & { minClaimWindow: number };

export type Shard = Schedule & {
  /** Campaign id, 28 bytes hex. */
  campaign: string;
  epoch: number;
  shard: number;
  /** Allocation root, 32 bytes hex. */
  allocations: string;
  /** blake2b-256 of the epoch's allocation file, hex. */
  allocationsHash: string;
};

export type CampaignDatum =
  | { kind: "campaign"; campaign: Campaign }
  | { kind: "shard"; shard: Shard };

export type OutRef = { txHash: string; outputIndex: number };

const hex = (bytes: Uint8Array) => Buffer.from(bytes).toString("hex");

/** blake2b-256 of `bytes`, hex. */
export function blake2b256(bytes: Uint8Array): string {
  return hex(blake.blake2b(bytes, undefined, 32));
}

/** blake2b_224(seed tx id ++ u16_be(seed index)): the campaign id. */
export function campaignId(seed: OutRef): string {
  const bytes = Buffer.alloc(34);
  Buffer.from(seed.txHash, "hex").copy(bytes, 0);
  bytes.writeUInt16BE(seed.outputIndex, 32);
  return hex(blake.blake2b(bytes, undefined, 28));
}

export const campaignTokenName = (id: string) => `00${id}`;
export const shardTokenName = (id: string) => `01${id}`;

/** The campaign id a token name carries, and which kind of UTxO holds it. */
export function parseTokenName(name: string): { kind: "campaign" | "shard"; id: string } | null {
  if (name.length !== 58) return null;
  if (name.startsWith("00")) return { kind: "campaign", id: name.slice(2) };
  if (name.startsWith("01")) return { kind: "shard", id: name.slice(2) };
  return null;
}

const assetToData = (a: Asset): Data => [a.policyId, a.assetName];

const scheduleTail = (s: Schedule): Data[] => [
  credentialToData(s.sponsor),
  assetToData(s.reward),
  s.vestCliff,
  s.vestDuration,
  s.recoveryAfter,
  s.claimDeadline,
];

export function campaignDatumToData(datum: CampaignDatum): Data {
  if (datum.kind === "campaign") {
    const c = datum.campaign;
    return mConStr0([mConStr0([...scheduleTail(c), c.minClaimWindow])]);
  }
  const s = datum.shard;
  return mConStr1([
    mConStr0([s.campaign, s.epoch, s.shard, s.allocations, s.allocationsHash, ...scheduleTail(s)]),
  ]);
}

/** Plutus data as `deserializeDatum` returns it. */
type Json = {
  constructor?: number | bigint;
  fields?: Json[];
  list?: Json[];
  int?: number | bigint;
  bytes?: string;
};

function constr(value: Json | undefined): { index: number; fields: Json[] } {
  const index = value?.constructor;
  if (typeof index !== "number" && typeof index !== "bigint") throw new Error("expected a constructor");
  return { index: Number(index), fields: value?.fields ?? [] };
}
function int(value: Json | undefined): number {
  if (value?.int === undefined) throw new Error("expected an integer");
  return Number(value.int);
}
function bigInt(value: Json | undefined): bigint {
  if (value?.int === undefined) throw new Error("expected an integer");
  return BigInt(value.int);
}
function bytes(value: Json | undefined): string {
  if (typeof value?.bytes !== "string") throw new Error("expected bytes");
  return value.bytes;
}
export function decodeCredential(value: Json | undefined): Credential {
  const { index, fields } = constr(value);
  return { kind: index === 0 ? "key" : "script", hash: bytes(fields[0]) };
}
function decodeAsset(value: Json | undefined): Asset {
  const [policyId, assetName] = value?.list ?? [];
  return { policyId: bytes(policyId), assetName: bytes(assetName) };
}
function decodeSchedule(f: Json[]): Schedule {
  return {
    sponsor: decodeCredential(f[0]),
    reward: decodeAsset(f[1]),
    vestCliff: int(f[2]),
    vestDuration: int(f[3]),
    recoveryAfter: int(f[4]),
    claimDeadline: int(f[5]),
  };
}

/** Decode the inline datum (CBOR hex) of a campaign or shard UTxO. */
export function decodeCampaignDatum(cbor: string): CampaignDatum {
  const outer = constr(deserializeDatum<Json>(cbor));
  const inner = constr(outer.fields[0]);
  if (outer.index === 0) {
    const f = inner.fields;
    return { kind: "campaign", campaign: { ...decodeSchedule(f), minClaimWindow: int(f[6]) } };
  }
  const f = inner.fields;
  return {
    kind: "shard",
    shard: {
      campaign: bytes(f[0]),
      epoch: int(f[1]),
      shard: int(f[2]),
      allocations: bytes(f[3]),
      allocationsHash: bytes(f[4]),
      ...decodeSchedule(f.slice(5)),
    },
  };
}

/** One allocation being claimed, with its proof as Mesh data. */
export type ClaimItem = {
  beneficiary: Credential;
  epoch: number;
  amount: bigint;
  vestStart: number;
  proof: Data;
};

export const redeemers = {
  publish: (epoch: number, roots: string[], allocationsHash: string): Data =>
    mConStr0([epoch, roots, allocationsHash]),
  topUp: (amount: bigint): Data => mConStr1([amount]),
  claim: (claims: ClaimItem[]): Data =>
    mConStr2([
      claims.map((c) =>
        mConStr0([credentialToData(c.beneficiary), c.epoch, c.amount, c.vestStart, c.proof]),
      ),
    ]),
  close: (): Data => mConStr3([]),
  create: (seed: OutRef): Data => mConStr0([mConStr0([seed.txHash, seed.outputIndex])]),
  mintShards: (): Data => mConStr1([]),
  burn: (): Data => mConStr2([]),
};

/**
 * The vesting datum a Claim must write for an allocation, as grant.ak
 * rebuilds it: start = vest_start + cliff, end = start + duration,
 * recovery = end + recovery_after, locker = sponsor.
 */
export function grantDatum(
  schedule: Schedule,
  beneficiary: Credential,
  amount: bigint,
  vestStart: number,
): VestingDatum {
  const startTime = vestStart + schedule.vestCliff;
  const endTime = startTime + schedule.vestDuration;
  return {
    beneficiary,
    locker: schedule.sponsor,
    vesting: [{ ...schedule.reward, total: amount }],
    startTime,
    endTime,
    recoveryTime: endTime + schedule.recoveryAfter,
  };
}

/** Decode a ContractsLibrary vesting datum (CBOR hex). */
export function decodeVestingDatum(cbor: string): VestingDatum {
  const { fields: f } = constr(deserializeDatum<Json>(cbor));
  return {
    beneficiary: decodeCredential(f[0]),
    locker: decodeCredential(f[1]),
    vesting: (f[2]?.list ?? []).map((a) => {
      const { fields } = constr(a);
      return { policyId: bytes(fields[0]), assetName: bytes(fields[1]), total: bigInt(fields[2]) };
    }),
    startTime: int(f[3]),
    endTime: int(f[4]),
    recoveryTime: int(f[5]),
  };
}

/** Decode a Plutus `Address` into its payment and stake credentials. */
export function decodeAddressData(value: Json | undefined): {
  payment: Credential;
  stake: Credential | null;
} {
  const { fields } = constr(value);
  const stakeOpt = constr(fields[1]);
  let stake: Credential | null = null;
  if (stakeOpt.index === 0) {
    const inline = constr(stakeOpt.fields[0]);
    if (inline.index === 0) stake = decodeCredential(inline.fields[0]);
  }
  return { payment: decodeCredential(fields[0]), stake };
}

export { constr as decodeConstr, int as decodeInt, bytes as decodeBytes };
export type { Json as PlutusJson };
