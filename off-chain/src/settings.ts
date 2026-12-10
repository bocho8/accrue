import {
  type BuiltTx,
  type Data,
  deserializeAddress,
  deserializeDatum,
  type IFetcher,
  type ISubmitter,
  mConStr0,
  networkConfig,
  type NetworkInput,
  resolveScriptHash,
  serializeAddressObj,
  toMeshUtxo,
  TxBuilder,
  type TxWallet,
  type UTxO,
} from "@meshsdk/core";
import {
  addressToData,
  applyParts,
  launchParts,
  proposalTiming,
  proposeParts,
  SETTINGS_TOKEN_NAME,
  type SettingsDatum,
  type SettingsParams,
  settingsScriptAddress,
  settingsTypedScript,
} from "@contracts-library/meshjs";

import { decodeConstr, decodeInt, type PlutusJson } from "./encoding.js";

// The protocol's Settings instance (ContractsLibrary `settings_typed`). Its
// `current` value is ProtocolSettings { fee: FeeParams { fee_bps, fee_address } },
// which the campaign validator reads as a reference input at Create and TopUp.
// A fee change takes two transactions: propose, then apply once `applyDelay`
// has passed, which gives sponsors notice.
//
// @contracts-library/meshjs (package.json) and contracts-library-aiken
// (../on-chain/aiken.toml) ship the same Settings validator. Bump them together.

/** Reads chain state and submits. Give the wallet the same provider object. */
export type AccrueProvider = IFetcher & ISubmitter;

/** How long a propose transaction stays valid. */
export const PROPOSE_TTL_MS = 180_000;

/**
 * The chain's "now": the latest block's time (POSIX ms). Validity ranges built
 * from it never start ahead of the slot the node checks them against.
 * Blockfrost-style APIs serve `blocks/latest`; Koios serves `tip`.
 */
export async function chainTime(fetcher: IFetcher): Promise<number> {
  try {
    const block = await fetcher.get("blocks/latest");
    if (Number.isFinite(Number(block?.time))) return Number(block.time) * 1000;
  } catch {
    // Not a Blockfrost-style API; try Koios below.
  }
  const tip = await fetcher.get("tip");
  return Number(tip[0].block_time) * 1000;
}

/** Everything needed to re-derive a Settings instance. Persist it. */
export type SettingsDeployment = {
  seedUtxo: { txHash: string; outputIndex: number };
  /** Payment key hash allowed to propose and apply changes. */
  authKeyHash: string;
  /** Minimum ms between a proposal's validity window and its apply. */
  applyDelay: number;
};

/** The settings NFT and the address of the UTxO that holds it. */
export type SettingsRef = { policyId: string; tokenName: string; address: string };

export type FeeParams = { feeBps: number; feeAddress: string };

export type SettingsState = {
  fee: FeeParams;
  pending: { fee: FeeParams; applyAfter: number } | null;
};

/** The fee on `amount`: ceil(amount * bps / 10000), as fee.ak computes it. */
export function feeDue(amount: bigint, feeBps: number): bigint {
  return (amount * BigInt(feeBps) + 9_999n) / 10_000n;
}

export type FeeQuote = { amount: bigint; fee: bigint; feeBps: number; total: bigint };

export function quoteFee(amount: bigint, feeBps: number): FeeQuote {
  const fee = feeDue(amount, feeBps);
  return { amount, fee, feeBps, total: amount + fee };
}

export function settingsParams(deployment: SettingsDeployment): SettingsParams {
  const auth = { kind: "key", hash: deployment.authKeyHash } as const;
  return {
    seedUtxo: deployment.seedUtxo,
    proposeAuth: auth,
    applyAuth: auth,
    applyDelay: deployment.applyDelay,
    settingsTokenName: SETTINGS_TOKEN_NAME,
  };
}

export function settingsScriptFor(deployment: SettingsDeployment) {
  return settingsTypedScript(settingsParams(deployment));
}

export function settingsRefFor(deployment: SettingsDeployment, networkId: number): SettingsRef {
  const script = settingsScriptFor(deployment);
  return {
    policyId: resolveScriptHash(script.code, script.version),
    tokenName: SETTINGS_TOKEN_NAME,
    address: settingsScriptAddress(script, networkId),
  };
}

/** `ProtocolSettings { fee: FeeParams { fee_bps, fee_address } }`. */
export function protocolSettingsData(fee: FeeParams): Data {
  return mConStr0([mConStr0([fee.feeBps, addressToData(fee.feeAddress)])]);
}

function decodeFee(value: PlutusJson | undefined, networkId: number): FeeParams {
  const outer = decodeConstr(value);
  const inner = decodeConstr(outer.fields[0]);
  if (outer.index !== 0 || inner.index !== 0) throw new Error("Settings value is not a ProtocolSettings record");
  return {
    feeBps: decodeInt(inner.fields[0]),
    // deserializeDatum gives the same JSON shape Mesh's address objects use.
    feeAddress: serializeAddressObj(inner.fields[1] as never, networkId),
  };
}

function decodeOption(value: PlutusJson | undefined): PlutusJson | null {
  return decodeConstr(value).index === 0 ? (value?.fields?.[0] ?? null) : null;
}

/** Decode the Settings UTxO's inline datum. */
export function decodeSettings(
  datumCbor: string,
  networkId: number,
): { state: SettingsState; datum: SettingsDatum } {
  const json = deserializeDatum<PlutusJson>(datumCbor);
  const [current, next, nextApply] = json.fields ?? [];
  const fee = decodeFee(current, networkId);
  const nextValue = decodeOption(next);
  const nextApplyValue = decodeOption(nextApply);
  const pending =
    nextValue && nextApplyValue?.int !== undefined
      ? { fee: decodeFee(nextValue, networkId), applyAfter: Number(nextApplyValue.int) }
      : null;
  return {
    state: { fee, pending },
    datum: {
      current: protocolSettingsData(fee),
      next: pending ? protocolSettingsData(pending.fee) : null,
      nextApply: pending ? pending.applyAfter : null,
    },
  };
}

/** The UTxO holding the settings NFT, or undefined if it isn't on chain. */
export async function findSettingsUtxo(fetcher: IFetcher, ref: SettingsRef): Promise<UTxO | undefined> {
  const utxos = await fetcher.fetchAddressUTxOs(ref.address, ref.policyId + ref.tokenName);
  return utxos.find((u) => u.output.plutusData !== undefined);
}

function paymentKeyHash(address: string): string {
  const { pubKeyHash } = deserializeAddress(address);
  if (!pubKeyHash) throw new Error("The wallet's change address has no payment key");
  return pubKeyHash;
}

export type SettingsInput = {
  provider: AccrueProvider;
  wallet: TxWallet;
  network: NetworkInput;
};

/**
 * Build the transaction that launches a Settings instance owned by the
 * wallet's key, holding `fee`. Returns the UNSIGNED transaction and the
 * deployment to persist once it lands.
 */
export async function launchSettings(
  input: SettingsInput & { fee: FeeParams; applyDelay?: number },
): Promise<{ built: BuiltTx; deployment: SettingsDeployment }> {
  const builder = new TxBuilder({ network: input.network, provider: input.provider });
  const { utxos, changeAddress } = await builder.readPayer(input.wallet);
  const seed = utxos[0];
  if (seed === undefined) throw new Error("No UTxOs found in wallet");
  const authKeyHash = paymentKeyHash(changeAddress);
  const deployment: SettingsDeployment = {
    seedUtxo: { txHash: seed.txHash, outputIndex: seed.outputIndex },
    authKeyHash,
    applyDelay: input.applyDelay ?? 0,
  };
  const parts = launchParts({
    script: settingsScriptFor(deployment),
    seedUtxo: toMeshUtxo(seed),
    datum: { current: protocolSettingsData(input.fee), next: null, nextApply: null },
    applyAuth: { kind: "key", hash: authKeyHash },
    networkId: networkConfig(input.network).networkId === 1 ? 1 : 0,
    // The library's 1.5 ada default is short of min-ada once the datum holds
    // an address, and a pending proposal doubles the datum.
    minUtxoLovelace: 3_000_000n,
  });
  const built = await builder.build(parts, { payer: input.wallet });
  return { built, deployment };
}

/** A launched Settings instance: read the fee, propose a change, apply it. */
export class ProtocolSettings {
  readonly ref: SettingsRef;
  private readonly networkId: number;
  private readonly builder: TxBuilder;

  constructor(
    private readonly input: SettingsInput & { deployment: SettingsDeployment },
  ) {
    this.networkId = networkConfig(input.network).networkId;
    this.ref = settingsRefFor(input.deployment, this.networkId);
    this.builder = new TxBuilder({ network: input.network, provider: input.provider });
  }

  async fetch(): Promise<{ utxo: UTxO; state: SettingsState; datum: SettingsDatum }> {
    const utxo = await findSettingsUtxo(this.input.provider, this.ref);
    if (utxo === undefined) {
      throw new Error(`Settings UTxO not found at ${this.ref.address}. Launch it first (just settings-init).`);
    }
    return { utxo, ...decodeSettings(utxo.output.plutusData!, this.networkId) };
  }

  async read(): Promise<SettingsState> {
    return (await this.fetch()).state;
  }

  /** Propose a new fee. Returns the UNSIGNED transaction and when it can apply. */
  async proposeFee(fee: FeeParams, now?: number): Promise<{ built: BuiltTx; applyAfter: number }> {
    const validFrom = now ?? (await chainTime(this.input.provider));
    const { utxo, datum } = await this.fetch();
    const timing = { validFrom, applyDelay: this.input.deployment.applyDelay, ttlMs: PROPOSE_TTL_MS };
    const parts = proposeParts({
      ...timing,
      script: settingsScriptFor(this.input.deployment),
      settingsUtxo: utxo,
      datum,
      newValue: protocolSettingsData(fee),
      proposeAuth: { kind: "key", hash: this.input.deployment.authKeyHash },
    });
    const built = await this.builder.build(parts, { payer: this.input.wallet });
    return { built, applyAfter: proposalTiming(timing).nextApply };
  }

  /** Make the pending proposal current. Returns the UNSIGNED transaction. */
  async apply(now?: number): Promise<BuiltTx> {
    const validFrom = now ?? (await chainTime(this.input.provider));
    const { utxo, datum } = await this.fetch();
    const parts = applyParts({
      script: settingsScriptFor(this.input.deployment),
      settingsUtxo: utxo,
      datum,
      validFrom,
      applyAuth: { kind: "key", hash: this.input.deployment.authKeyHash },
    });
    return this.builder.build(parts, { payer: this.input.wallet });
  }
}
