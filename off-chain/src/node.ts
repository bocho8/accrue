import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

import { config as loadDotenv } from "dotenv";
import {
  BlockfrostProvider,
  customNetwork,
  KoiosProvider,
  MeshWallet,
  type NetworkInput,
  YaciProvider,
} from "@meshsdk/core";

import { Accrue, type AccrueConfig } from "./campaign.js";
import type { Deployment } from "./deployment.js";
import { Grants } from "./grants.js";
import { blockfrostHistory, type ChainHistory, koiosHistory, koiosUrl } from "./history.js";
import { type AccrueProvider, chainTime, type SettingsDeployment } from "./settings.js";

export type { CampaignRecord, Deployment } from "./deployment.js";

// Node-only helpers: configuration from the environment, the deployment file,
// and a provider plus a mnemonic wallet. Frontends import the package root
// instead and bring their own wallet and provider.

const NETWORK_IDS = { preview: 0, preprod: 0, mainnet: 1 } as const;
export type Network = keyof typeof NETWORK_IDS;

// Which chain API to use. The root ../.env is the connection seam:
//   INDEXER_URL set         a local devnet (Yaci Store). YaciProvider, faucet.
//   PROVIDER=blockfrost     Blockfrost, PROVIDER_KEY is the project id.
//   PROVIDER=demeter        Demeter's Blockfrost port, PROVIDER_KEY is the port key.
//   PROVIDER=koios or unset Koios. PROVIDER_KEY is an optional bearer token.
// Koios needs no key, so it is the fallback. Transaction history (the
// indexer, claim history, the client's report) reads whichever is chosen.
export type ProviderConfig =
  | { kind: "yaci"; url: string; adminUrl?: string }
  | { kind: "blockfrost"; url: string }
  | { kind: "koios"; network: Network; token?: string };

export type AccrueEnv = {
  network: Network;
  networkId: 0 | 1;
  provider: ProviderConfig;
  mnemonic: string[];
};

export type EnvResult = { ok: true; env: AccrueEnv } | { ok: false; missing: string[] };

const blockfrostUrl = (network: Network) => `https://cardano-${network}.blockfrost.io/api/v0`;
const demeterUrl = (network: Network, key: string) =>
  `https://${key}.cardano-${network}.blockfrost-m1.demeter.run/api/v0`;

/** Pick the chain API from the environment, as described above. */
export function providerFromEnv(vars: NodeJS.ProcessEnv, network: Network): ProviderConfig {
  const indexerUrl = (vars.INDEXER_URL ?? "").trim();
  if (indexerUrl) {
    const adminUrl = (vars.YACI_ADMIN_URL ?? "").trim();
    return { kind: "yaci", url: indexerUrl, adminUrl: adminUrl || undefined };
  }
  const kind = (vars.PROVIDER ?? "").trim().toLowerCase();
  const key = (vars.PROVIDER_KEY ?? "").trim();
  if (kind === "blockfrost" && key) return { kind: "blockfrost", url: blockfrostUrl(network) + `#${key}` };
  if (kind === "demeter" && key) return { kind: "blockfrost", url: demeterUrl(network, key) };
  return { kind: "koios", network, token: kind === "koios" && key ? key : undefined };
}

/**
 * Load ../.env (connection) and .env.local (secrets) without overriding
 * anything already in process.env.
 */
export function loadEnv(envFiles = ["../.env", ".env.local", ".env"]): EnvResult {
  for (const path of envFiles) if (existsSync(path)) loadDotenv({ path, override: false });
  const network = (process.env.CARDANO_NETWORK || "preprod") as Network;
  const missing: string[] = [];
  if (!(network in NETWORK_IDS)) missing.push("CARDANO_NETWORK (preview, preprod or mainnet)");
  const mnemonic = (process.env.MNEMONIC ?? "").trim();
  if (!mnemonic) missing.push("MNEMONIC");
  if (missing.length > 0) return { ok: false, missing };
  return {
    ok: true,
    env: {
      network,
      networkId: NETWORK_IDS[network],
      provider: providerFromEnv(process.env, network),
      mnemonic: mnemonic.split(/\s+/),
    },
  };
}

export function createProvider(config: ProviderConfig): AccrueProvider & { get(path: string): Promise<any> } {
  switch (config.kind) {
    case "yaci":
      return config.adminUrl ? new YaciProvider(config.url, config.adminUrl) : new YaciProvider(config.url);
    case "blockfrost": {
      // Blockfrost proper takes the project id as a header; the "#key" suffix
      // carries it here so the URL alone describes the endpoint.
      const [url, projectId] = config.url.split("#");
      return projectId ? new BlockfrostProvider(projectId) : new BlockfrostProvider(url);
    }
    case "koios":
      // Koios names mainnet "api".
      return new KoiosProvider(config.network === "mainnet" ? "api" : config.network, config.token as string);
  }
}

/** Transaction history from the same API as the provider. */
export function createHistory(config: ProviderConfig, provider: AccrueProvider & { get(path: string): Promise<any> }): ChainHistory {
  return config.kind === "koios"
    ? koiosHistory({ url: koiosUrl(config.network), token: config.token })
    : blockfrostHistory(provider);
}

/** Human-readable provider name, without any key. */
export function describeProvider(config: ProviderConfig): string {
  if (config.kind === "yaci") return `devnet at ${config.url}`;
  if (config.kind === "koios") return `Koios ${config.network}`;
  return config.url.includes("demeter") ? "Demeter Blockfrost port" : "Blockfrost";
}

/**
 * The network to build for. A devnet restarts with a new genesis, so its slot
 * clock comes from the indexer's /genesis and latest block.
 */
export async function resolveNetwork(env: AccrueEnv, provider: AccrueProvider): Promise<NetworkInput> {
  if (env.provider.kind !== "yaci") return env.network;
  let slotLengthMs = 1000;
  let epochLength = 432000;
  let magic: number | undefined;
  try {
    const genesis = await provider.get("genesis");
    if (Number(genesis?.slot_length) > 0) slotLengthMs = Number(genesis.slot_length) * 1000;
    if (Number(genesis?.epoch_length) > 0) epochLength = Number(genesis.epoch_length);
    if (Number.isSafeInteger(genesis?.network_magic)) magic = genesis.network_magic;
  } catch {
    // No genesis endpoint: keep 1 s slots.
  }
  const block = await provider.get("blocks/latest");
  const slot = Number(block?.slot);
  const time = Number(block?.time);
  if (!Number.isFinite(slot) || !Number.isFinite(time)) throw new Error("The devnet returned no latest block");
  return customNetwork({ name: "devnet", magic, systemStart: time * 1000 - slot * slotLengthMs, slotLengthMs, epochLength });
}

export const deploymentPath = (network: string) => `deployments/${network}.json`;

export function loadDeployment(path: string): Deployment | null {
  return existsSync(path) ? (JSON.parse(readFileSync(path, "utf-8")) as Deployment) : null;
}

export function saveDeployment(deployment: Deployment, path: string): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(deployment, null, 2)}\n`);
}

export function accrueConfig(deployment: Deployment): AccrueConfig {
  return { settings: deployment.settings, referenceScript: deployment.referenceScript };
}

/** A mnemonic wallet sharing the provider object, so a submit clears the UTxO cache it reads. */
export async function createWallet(
  env: Pick<AccrueEnv, "networkId">,
  provider: AccrueProvider,
  words: string[],
  /** BIP-44 account. The demo's participants are accounts 1 and up of the deployer's mnemonic. */
  accountIndex = 0,
): Promise<MeshWallet> {
  const wallet = new MeshWallet({
    networkId: env.networkId,
    fetcher: provider,
    submitter: provider,
    key: { type: "mnemonic", words },
    accountIndex,
  });
  await wallet.init();
  return wallet;
}

/** Provider, network, wallet and the Accrue and Grants modules for a deployment. */
export async function connect(env: AccrueEnv, deployment: Deployment | null) {
  const provider = createProvider(env.provider);
  const history = createHistory(env.provider, provider);
  const network = await resolveNetwork(env, provider);
  const wallet = await createWallet(env, provider, env.mnemonic);
  const accrue = deployment ? new Accrue({ provider, network, config: accrueConfig(deployment), history }) : null;
  const grants = new Grants({ provider, network, history });
  return { provider, history, network, wallet, accrue, grants };
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Wait until a submitted tx's outputs are queryable (and listed at `address`, if given). */
export async function waitForTx(
  provider: AccrueProvider,
  txHash: string,
  address?: string,
  timeoutMs = 240_000,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      if (
        (await provider.fetchUTxOs(txHash)).length > 0 &&
        (address === undefined || (await provider.fetchAddressUTxOs(address)).some((u) => u.input.txHash === txHash))
      )
        return;
    } catch {
      // not indexed yet
    }
    await wait(2000);
  }
  throw new Error(`tx ${txHash} was not confirmed in time`);
}

/** Wait until the chain's latest block reaches `time` (POSIX ms). */
export async function waitUntil(provider: AccrueProvider, time: number, timeoutMs = 900_000): Promise<void> {
  const ms = time - Date.now();
  if (ms > 0) await wait(Math.min(ms, timeoutMs));
  const deadline = Date.now() + timeoutMs;
  while ((await chainTime(provider)) < time) {
    if (Date.now() > deadline) throw new Error("the chain did not advance in time");
    await wait(1000);
  }
}

/** Fund an address from the Yaci faucet. `ada` is in ada. No-op elsewhere. */
export async function topupOnDevnet(provider: AccrueProvider, address: string, ada: string): Promise<boolean> {
  if (provider instanceof YaciProvider) {
    await provider.addressTopup(address, ada);
    return true;
  }
  return false;
}
