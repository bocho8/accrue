import {
  type BuiltTx,
  type NetworkInput,
  networkConfig,
  TxBuilder,
  type TxWallet,
  type UTxO,
} from "@meshsdk/core";
import {
  cancelParts,
  claimParts,
  vestedQuantity,
  type VestingDatum,
  vestingScriptAddress,
} from "@contracts-library/meshjs";

import { type Credential, decodeVestingDatum, parseTokenName } from "./encoding.js";
import { blockfrostHistory, type ChainHistory, txDetail } from "./history.js";
import { type AccrueProvider, chainTime } from "./settings.js";

// Grants are plain ContractsLibrary linear vesting UTxOs. Taking the vested
// part and recovering after the recovery time never touch the campaign
// validator, so this module only reads the vesting address and wraps the
// library's claimParts and cancelParts.

export type GrantView = {
  utxo: UTxO;
  ref: string;
  datum: VestingDatum;
  /** What the grant holds now of its scheduled asset. */
  held: bigint;
  /** Scheduled total minus what is held: already taken. */
  taken: bigint;
};

const sameCredential = (a: Credential, b: Credential) => a.kind === b.kind && a.hash === b.hash;

export class Grants {
  readonly address: string;
  readonly history: ChainHistory;
  private readonly builder: TxBuilder;

  constructor(private readonly input: { provider: AccrueProvider; network: NetworkInput; history?: ChainHistory }) {
    this.history = input.history ?? blockfrostHistory(input.provider);
    this.address = vestingScriptAddress(networkConfig(input.network).networkId);
    this.builder = new TxBuilder({ network: input.network, provider: input.provider });
  }

  /** Every grant at the vesting address, optionally only one beneficiary's or locker's. */
  async list(filter: { beneficiary?: Credential; locker?: Credential } = {}): Promise<GrantView[]> {
    const utxos = await this.input.provider.fetchAddressUTxOs(this.address);
    const grants: GrantView[] = [];
    for (const utxo of utxos) {
      if (!utxo.output.plutusData) continue;
      let datum: VestingDatum;
      try {
        datum = decodeVestingDatum(utxo.output.plutusData);
      } catch {
        continue; // Not a vesting datum; someone sent junk to the address.
      }
      if (datum.vesting.length !== 1) continue; // Accrue grants vest one asset.
      if (filter.beneficiary && !sameCredential(filter.beneficiary, datum.beneficiary)) continue;
      if (filter.locker && !sameCredential(filter.locker, datum.locker)) continue;
      const asset = datum.vesting[0];
      const unit = asset.policyId === "" ? "lovelace" : asset.policyId + asset.assetName;
      const held = BigInt(utxo.output.amount.find((a) => a.unit === unit)?.quantity ?? "0");
      const capped = held > asset.total ? asset.total : held;
      grants.push({
        utxo,
        ref: `${utxo.input.txHash}#${utxo.input.outputIndex}`,
        datum,
        held,
        taken: asset.total - capped,
      });
    }
    return grants;
  }

  async get(ref: string): Promise<GrantView> {
    const [txHash, index] = ref.split("#");
    const grant = (await this.list()).find(
      (g) => g.utxo.input.txHash === txHash && g.utxo.input.outputIndex === Number(index),
    );
    if (!grant) throw new Error(`No grant ${ref}`);
    return grant;
  }

  /**
   * The campaign a grant came from: the id in the shard token its creating
   * transaction spent. A recovered or emptied grant's history still resolves,
   * because only the creating transaction is read.
   */
  campaignOf(grant: GrantView, campaignPolicy: string): Promise<string | null> {
    return this.campaignOfOutput(grant.utxo.input.txHash, campaignPolicy);
  }

  /** campaignOf for a grant output made by `txHash`, spent or not. */
  async campaignOfOutput(txHash: string, campaignPolicy: string): Promise<string | null> {
    // The claim that made a continuing grant may be several hops back; a
    // vesting claim's own outputs carry the same datum.
    for (let hops = 0; hops < 1000; hops++) {
      const tx = await txDetail(this.history, txHash);
      for (const i of tx.inputs) {
        for (const a of i.amount) {
          if (!a.unit.startsWith(campaignPolicy)) continue;
          const parsed = parseTokenName(a.unit.slice(56));
          if (parsed?.kind === "shard") return parsed.id;
        }
      }
      const previous = tx.inputs.find((i) => i.address === this.address);
      if (!previous) return null;
      txHash = previous.txHash;
    }
    return null;
  }

  /** What the beneficiary may take at `now`. */
  claimable(grant: GrantView, now: number): bigint {
    const { total } = grant.datum.vesting[0];
    const vested = vestedQuantity(total, grant.datum.startTime, grant.datum.endTime, now);
    return vested > grant.taken ? vested - grant.taken : 0n;
  }

  /** The beneficiary takes the vested part. The wallet must hold the beneficiary key. */
  async claim(wallet: TxWallet, ref: string): Promise<{ built: BuiltTx; amount: bigint }> {
    const grant = await this.get(ref);
    const now = await chainTime(this.input.provider);
    const validFrom = this.builder.timeAt(this.builder.slotAt(now));
    const amount = this.claimable(grant, validFrom);
    if (amount === 0n) throw new Error("Nothing has vested yet");
    const built = await this.builder.build(
      // The library's 1.5 ada floor is short for a token grant's
      // continuing output with this datum.
      claimParts({ vestingUtxo: grant.utxo, datum: grant.datum, validFrom, minUtxoLovelace: 2_000_000n }),
      { payer: wallet },
    );
    return { built, amount };
  }

  /** The locker (the sponsor) takes back what is left after the recovery time. */
  async recover(wallet: TxWallet, ref: string): Promise<{ built: BuiltTx; amount: bigint }> {
    const grant = await this.get(ref);
    const now = await chainTime(this.input.provider);
    if (now < grant.datum.recoveryTime) throw new Error("The grant's recovery time has not come yet");
    const validFrom = this.builder.timeAt(this.builder.slotAt(now));
    const built = await this.builder.build(
      cancelParts({ vestingUtxo: grant.utxo, datum: grant.datum, validFrom }),
      { payer: wallet },
    );
    return { built, amount: grant.held };
  }
}
