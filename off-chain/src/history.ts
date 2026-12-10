import { fromJsonToPlutusData } from "@meshsdk/core-cst";

// Chain history: what happened to an address or an asset, and what one
// transaction spent and made. Mesh providers only read the current UTxO set,
// and the two APIs that serve history disagree on shape, so both sit behind
// ChainHistory:
// - blockfrostHistory: Blockfrost, Demeter's Blockfrost port, Yaci Store.
// - koiosHistory: Koios. Preprod needs no key.
// Every list comes back oldest first. Times are POSIX ms.

export type Amount = { unit: string; quantity: string };

export type TxRef = { txHash: string; blockHeight: number; blockTime: number };

/** A spent input as the transaction saw it. Collateral and reference inputs are left out. */
export type TxInput = { txHash: string; outputIndex: number; address: string; amount: Amount[]; inlineDatum: string | null };

/** A created output. The collateral return is left out. */
export type TxOutput = { outputIndex: number; address: string; amount: Amount[]; inlineDatum: string | null };

export type TxDetail = TxRef & { inputs: TxInput[]; outputs: TxOutput[] };

/** A script run. `constructor` is the redeemer's constructor index, null when it is not a Constr. */
export type TxRedeemer = {
  purpose: "spend" | "mint" | "cert" | "reward" | "vote" | "propose";
  scriptHash: string;
  constructor: number | null;
  /** The input a spend redeemer unlocks. */
  spends?: { txHash: string; outputIndex: number };
};

export type Tip = { height: number; time: number };

export interface ChainHistory {
  tip(): Promise<Tip>;
  /** Transactions that touched `address`, from block `fromHeight` on when given. */
  addressTxs(address: string, options?: { fromHeight?: number }): Promise<TxRef[]>;
  /** Transactions that moved, minted or burned `unit` (policy id ++ asset name hex). */
  assetTxs(unit: string): Promise<TxRef[]>;
  /** Inputs and outputs of each transaction, in the order asked. */
  txs(hashes: string[]): Promise<TxDetail[]>;
  redeemers(txHash: string): Promise<TxRedeemer[]>;
}

export async function txDetail(history: ChainHistory, txHash: string): Promise<TxDetail> {
  const [tx] = await history.txs([txHash]);
  if (!tx) throw new Error(`Transaction ${txHash} not found`);
  return tx;
}

const byBlock = (a: TxRef, b: TxRef) => a.blockHeight - b.blockHeight;

function dedupe(refs: TxRef[]): TxRef[] {
  const seen = new Set<string>();
  return refs.filter((r) => (seen.has(r.txHash) ? false : (seen.add(r.txHash), true))).sort(byBlock);
}

/** The constructor index of a Plutus data value in the detailed JSON schema. */
function constructorOf(value: unknown): number | null {
  const c = (value as { constructor?: unknown } | null)?.constructor;
  return typeof c === "number" ? c : null;
}

/** Inputs in ledger order: the order spend redeemer indexes count in. */
const ledgerOrder = (a: { txHash: string; outputIndex: number }, b: { txHash: string; outputIndex: number }) =>
  a.txHash === b.txHash ? a.outputIndex - b.outputIndex : a.txHash < b.txHash ? -1 : 1;

// ----- Blockfrost, Demeter, Yaci Store -----

/** The part of a Blockfrost-compatible API this reads. Mesh's Blockfrost and Yaci providers have it. */
export type BlockfrostApi = { get(path: string): Promise<any> };

type BfRef = { tx_hash: string; block_height: number; block_time: number };
type BfIo = {
  address: string;
  amount: Amount[];
  tx_hash: string;
  output_index: number;
  inline_datum?: string | null;
  collateral?: boolean;
  reference?: boolean;
};

const bfRef = (r: BfRef): TxRef => ({ txHash: r.tx_hash, blockHeight: Number(r.block_height), blockTime: Number(r.block_time) * 1000 });

export function blockfrostHistory(api: BlockfrostApi): ChainHistory {
  async function pages(path: string): Promise<BfRef[]> {
    const out: BfRef[] = [];
    const sep = path.includes("?") ? "&" : "?";
    for (let page = 1; ; page++) {
      const batch: BfRef[] = await api.get(`${path}${sep}order=asc&count=100&page=${page}`);
      out.push(...batch);
      if (batch.length < 100) return out;
    }
  }
  const history: ChainHistory = {
    async tip() {
      const block = await api.get("blocks/latest");
      return { height: Number(block.height), time: Number(block.time) * 1000 };
    },
    async addressTxs(address, options = {}) {
      const from = options.fromHeight !== undefined ? `?from=${options.fromHeight}` : "";
      return dedupe((await pages(`addresses/${address}/transactions${from}`)).map(bfRef));
    },
    async assetTxs(unit) {
      return dedupe((await pages(`assets/${unit}/transactions`)).map(bfRef));
    },
    async txs(hashes) {
      const out: TxDetail[] = [];
      for (const hash of hashes) {
        const [tx, utxos] = await Promise.all([api.get(`txs/${hash}`), api.get(`txs/${hash}/utxos`)]);
        out.push({
          txHash: hash,
          blockHeight: Number(tx.block_height),
          blockTime: Number(tx.block_time) * 1000,
          inputs: (utxos.inputs as BfIo[])
            .filter((i) => !i.collateral && !i.reference)
            .map((i) => ({ txHash: i.tx_hash, outputIndex: i.output_index, address: i.address, amount: i.amount, inlineDatum: i.inline_datum ?? null })),
          outputs: (utxos.outputs as BfIo[])
            .filter((o) => !o.collateral)
            .map((o) => ({ outputIndex: o.output_index, address: o.address, amount: o.amount, inlineDatum: o.inline_datum ?? null })),
        });
      }
      return out;
    },
    async redeemers(txHash) {
      const list: { tx_index: number; purpose: TxRedeemer["purpose"]; script_hash: string; redeemer_data_hash: string }[] =
        await api.get(`txs/${txHash}/redeemers`);
      const spent = list.some((r) => r.purpose === "spend")
        ? (await txDetail(history, txHash)).inputs.map((i) => ({ txHash: i.txHash, outputIndex: i.outputIndex })).sort(ledgerOrder)
        : [];
      return Promise.all(
        list.map(async (r) => {
          const datum = await api.get(`scripts/datum/${r.redeemer_data_hash}`).catch(() => null);
          return {
            purpose: r.purpose,
            scriptHash: r.script_hash,
            constructor: constructorOf(datum?.json_value),
            spends: r.purpose === "spend" ? spent[r.tx_index] : undefined,
          };
        }),
      );
    },
  };
  return history;
}

// ----- Koios -----

export const koiosUrl = (network: "preprod" | "preview" | "mainnet") =>
  `https://${network === "mainnet" ? "api" : network}.koios.rest/api/v1`;

type KoiosRef = { tx_hash: string; block_height: number; block_time: number };
type KoiosIo = {
  payment_addr: { bech32: string };
  tx_hash: string;
  tx_index: number;
  value: string;
  asset_list: { policy_id: string; asset_name: string | null; quantity: string }[];
  inline_datum: { bytes: string | null; value: unknown } | null;
};
type KoiosTx = {
  tx_hash: string;
  block_height: number;
  tx_timestamp: number;
  inputs: KoiosIo[];
  outputs: KoiosIo[];
  plutus_contracts:
    | {
        script_hash: string;
        spends_input: { tx_hash: string; tx_index: number } | null;
        input: { redeemer: { purpose: TxRedeemer["purpose"]; datum: { value: unknown } } };
      }[]
    | null;
};

/** Koios's max rows per response. */
const KOIOS_PAGE = 1000;
/** Transactions per tx_info call, well under Koios's request size limit. */
const KOIOS_TX_BATCH = 50;

const koiosRef = (r: KoiosRef): TxRef => ({ txHash: r.tx_hash, blockHeight: Number(r.block_height), blockTime: Number(r.block_time) * 1000 });

const koiosAmount = (io: KoiosIo): Amount[] => [
  { unit: "lovelace", quantity: String(io.value) },
  ...(io.asset_list ?? []).map((a) => ({ unit: a.policy_id + (a.asset_name ?? ""), quantity: String(a.quantity) })),
];

/** Koios gives inline datums as CBOR, or only as JSON; the decoders take CBOR. */
function koiosDatum(d: KoiosIo["inline_datum"]): string | null {
  if (!d) return null;
  if (d.bytes) return d.bytes;
  return d.value === null || d.value === undefined ? null : fromJsonToPlutusData(d.value as object).toCbor();
}

export function koiosHistory(options: { url: string; token?: string; fetch?: typeof fetch }): ChainHistory {
  const doFetch = options.fetch ?? fetch;
  const headers: Record<string, string> = { accept: "application/json", "content-type": "application/json" };
  if (options.token) headers.authorization = `Bearer ${options.token}`;
  // Confirmed transactions don't change, so tx_info answers are kept.
  const txCache = new Map<string, KoiosTx>();

  async function call<T>(path: string, body?: object): Promise<T> {
    const res = await doFetch(`${options.url}/${path}`, {
      method: body ? "POST" : "GET",
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!res.ok) throw new Error(`Koios ${path.split("?")[0]} returned HTTP ${res.status}`);
    return (await res.json()) as T;
  }
  async function pages(path: string, body?: object): Promise<KoiosRef[]> {
    const out: KoiosRef[] = [];
    const sep = path.includes("?") ? "&" : "?";
    for (let offset = 0; ; offset += KOIOS_PAGE) {
      const batch = await call<KoiosRef[]>(`${path}${sep}offset=${offset}&limit=${KOIOS_PAGE}`, body);
      out.push(...batch);
      if (batch.length < KOIOS_PAGE) return out;
    }
  }
  async function txInfo(hashes: string[]): Promise<KoiosTx[]> {
    const missing = [...new Set(hashes.filter((h) => !txCache.has(h)))];
    for (let i = 0; i < missing.length; i += KOIOS_TX_BATCH) {
      const found = await call<KoiosTx[]>("tx_info", {
        _tx_hashes: missing.slice(i, i + KOIOS_TX_BATCH),
        _inputs: true,
        _assets: true,
        _scripts: true,
        _bytecode: false,
        _metadata: false,
        _withdrawals: false,
        _certs: false,
        _governance: false,
      });
      for (const tx of found) txCache.set(tx.tx_hash, tx);
    }
    return hashes.map((h) => {
      const tx = txCache.get(h);
      if (!tx) throw new Error(`Transaction ${h} not found`);
      return tx;
    });
  }

  return {
    async tip() {
      const [tip] = await call<{ block_height?: number; block_no?: number; block_time: number }[]>("tip");
      return { height: Number(tip.block_height ?? tip.block_no), time: Number(tip.block_time) * 1000 };
    },
    async addressTxs(address, opts = {}) {
      const body: Record<string, unknown> = { _addresses: [address] };
      if (opts.fromHeight !== undefined) body._after_block_height = opts.fromHeight;
      return dedupe((await pages("address_txs", body)).map(koiosRef));
    },
    async assetTxs(unit) {
      const query = `asset_txs?_asset_policy=${unit.slice(0, 56)}&_asset_name=${unit.slice(56)}&_history=true`;
      return dedupe((await pages(query)).map(koiosRef));
    },
    async txs(hashes) {
      return (await txInfo(hashes)).map((tx) => ({
        txHash: tx.tx_hash,
        blockHeight: Number(tx.block_height),
        blockTime: Number(tx.tx_timestamp) * 1000,
        inputs: tx.inputs.map((i) => ({
          txHash: i.tx_hash,
          outputIndex: i.tx_index,
          address: i.payment_addr.bech32,
          amount: koiosAmount(i),
          inlineDatum: koiosDatum(i.inline_datum),
        })),
        outputs: tx.outputs
          .map((o) => ({ outputIndex: o.tx_index, address: o.payment_addr.bech32, amount: koiosAmount(o), inlineDatum: koiosDatum(o.inline_datum) }))
          .sort((a, b) => a.outputIndex - b.outputIndex),
      }));
    },
    async redeemers(txHash) {
      const [tx] = await txInfo([txHash]);
      return (tx.plutus_contracts ?? []).map((c) => ({
        purpose: c.input.redeemer.purpose,
        scriptHash: c.script_hash,
        constructor: constructorOf(c.input.redeemer.datum?.value),
        spends: c.spends_input ? { txHash: c.spends_input.tx_hash, outputIndex: c.spends_input.tx_index } : undefined,
      }));
    },
  };
}
