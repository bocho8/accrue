import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";

import {
  type BuiltTx,
  deserializeAddress,
  resolveNativeScriptAddress,
} from "@meshsdk/core";

import { parseAllocationFile } from "./allocations.js";
import { hasBundledBlueprint, vestingScriptHash } from "./blueprint.js";
import { Accrue } from "./campaign.js";
import { demoTokenPolicy, mintDemoToken } from "./demo.js";
import { ADA_ASSET, type Asset } from "./encoding.js";
import { computeEpoch, DepositSource, epochWindow } from "./indexer.js";
import {
  accrueConfig,
  type AccrueEnv,
  type CampaignRecord,
  connect,
  type Deployment,
  deploymentPath,
  describeProvider,
  loadDeployment,
  loadEnv,
  saveDeployment,
  topupOnDevnet,
  waitForTx,
} from "./node.js";
import { chainTime, launchSettings, settingsRefFor } from "./settings.js";

// Command-line entry point behind the Justfile recipes. Writes public chain
// data to deployments/<network>.json and allocation files to
// allocations/<campaign>/<epoch>.json. Never prints MNEMONIC or provider keys.

const DAY = 86_400_000;
/** Blocks a deposit must be buried under before the indexer counts it. */
const FINALITY_DEPTH = Number(process.env.FINALITY_DEPTH ?? "10");

function requireEnv(): AccrueEnv {
  if (!hasBundledBlueprint()) throw new Error("No blueprint bundled. Run `just build` at the repo root first.");
  const env = loadEnv();
  if (!env.ok) throw new Error(`Missing configuration: ${env.missing.join(", ")}. See .env.example.`);
  return env.env;
}

const networkName = (env: AccrueEnv) => (env.provider.kind === "yaci" ? "devnet" : env.network);

async function session(needDeployment = true) {
  const env = requireEnv();
  const path = deploymentPath(networkName(env));
  const deployment = loadDeployment(path);
  if (needDeployment && !deployment) throw new Error(`No ${path}. Run \`just settings-init\` first.`);
  const s = await connect(env, deployment);
  const address = await s.wallet.getChangeAddress();
  const send = async (built: BuiltTx, what: string) => {
    await built.sign();
    await built.submit();
    await waitForTx(s.provider, built.txHash, address);
    console.log(`${what}: ${built.txHash}`);
    return built.txHash;
  };
  return { ...s, env, path, deployment, address, send };
}

function save(deployment: Deployment, path: string) {
  saveDeployment(deployment, path);
  console.log(`Saved ${path}`);
}

async function settingsInit(feeBps: number, feeAddress?: string) {
  const s = await session(false);
  if (await topupOnDevnet(s.provider, s.address, "20000")) console.log("Funded the wallet from the devnet faucet.");
  const launch = await launchSettings({
    provider: s.provider,
    wallet: s.wallet,
    network: s.network,
    fee: { feeBps, feeAddress: feeAddress ?? s.address },
  });
  await s.send(launch.built, "Settings launched");
  const accrue = new Accrue({ provider: s.provider, network: s.network, config: { settings: launch.deployment } });
  const refTx = await s.send(await accrue.deployReferenceScript(s.wallet), "Campaign reference script");
  const ref = settingsRefFor(launch.deployment, s.env.networkId);
  const deployment: Deployment = {
    network: networkName(s.env),
    settings: launch.deployment,
    settingsNft: { policyId: ref.policyId, tokenName: ref.tokenName },
    settingsAddress: ref.address,
    campaignScriptHash: accrue.script.hash,
    campaignAddress: accrue.address,
    vestingScriptHash: vestingScriptHash(),
    vestingAddress: accrue.vestingAddress,
    referenceScript: { txHash: refTx, outputIndex: 0 },
    campaigns: [],
  };
  save(deployment, s.path);
  return deployment;
}

/** "ada", "demo" (the deployment's demo token) or "<policyId>.<assetNameHex>". */
function parseAsset(text: string, deployment: Deployment): Asset {
  if (text === "ada") return ADA_ASSET;
  if (text === "demo") {
    if (!deployment.demoToken) throw new Error("No demo token yet. Run `just deploy-preprod` or `just mint-demo`.");
    return deployment.demoToken;
  }
  const [policyId, assetName = ""] = text.split(".");
  if (!/^[0-9a-f]{56}$/.test(policyId)) throw new Error(`Not an asset: ${text}`);
  return { policyId, assetName };
}

async function mintDemo(amount: bigint) {
  const s = await session();
  const minted = await mintDemoToken({ provider: s.provider, network: s.network, wallet: s.wallet, amount });
  await s.send(minted.built, `Minted ${amount} demo tokens`);
  s.deployment!.demoToken = { policyId: minted.policyId, assetName: minted.assetName };
  save(s.deployment!, s.path);
}

type CreateOptions = {
  asset: string;
  pool: bigint;
  epochBudget?: bigint;
  shards?: number;
  epochLengthMs?: number;
  deadlineMs?: number;
};

async function create(o: CreateOptions) {
  const s = await session();
  const deployment = s.deployment!;
  const reward = parseAsset(o.asset, deployment);
  const now = await chainTime(s.provider);
  const epochLengthMs = o.epochLengthMs ?? DAY;
  const created = await s.accrue!.createCampaign(
    s.wallet,
    {
      reward,
      vestCliff: 0,
      vestDuration: 30 * DAY,
      recoveryAfter: 30 * DAY,
      claimDeadline: now + (o.deadlineMs ?? 60 * DAY),
      minClaimWindow: 7 * DAY,
    },
    o.pool,
  );
  const txHash = await s.send(created.built, `Campaign ${created.campaignId} created, fee ${created.fee}`);
  // Deposits of the demo token to an address only the sponsor's key can
  // spend are the demo's qualifying action.
  const keyHash = deserializeAddress(s.address).pubKeyHash;
  const depositAddress = resolveNativeScriptAddress(demoTokenPolicy(keyHash).script, s.env.networkId);
  const record: CampaignRecord = {
    id: created.campaignId,
    createTx: txHash,
    reward,
    deposits: {
      address: depositAddress,
      unit: deployment.demoToken ? deployment.demoToken.policyId + deployment.demoToken.assetName : "",
    },
    firstEpochStart: now,
    epochLengthMs,
    epochBudget: (o.epochBudget ?? o.pool / 10n).toString(),
    shards: o.shards ?? 2,
  };
  deployment.campaigns.push(record);
  save(deployment, s.path);
  return record;
}

function record(deployment: Deployment, id: string): CampaignRecord {
  const r = deployment.campaigns.find((c) => c.id === id || id.endsWith(c.id));
  if (!r) throw new Error(`Campaign ${id} is not in this deployment`);
  return r;
}

const filePath = (id: string, epoch: number) => `allocations/${id}/${epoch}.json`;

async function publishEpoch(id: string, epoch: number) {
  const s = await session();
  const r = record(s.deployment!, id);
  if (s.env.provider.kind === "koios") {
    throw new Error("The deposit indexer reads a Blockfrost-style API. Set PROVIDER=blockfrost or demeter.");
  }
  const window = epochWindow(r, epoch);
  console.log(`Epoch ${epoch}: ${new Date(window.from).toISOString()} to ${new Date(window.to).toISOString()}`);
  const source = new DepositSource({ api: s.provider, address: r.deposits.address, unit: r.deposits.unit, finalityDepth: FINALITY_DEPTH });
  const computed = await computeEpoch({ campaign: r.id, epoch, plan: r, source });
  const participants = computed.file.shards.reduce((n, sh) => n + sh.allocations.length, 0);
  if (participants === 0) throw new Error("No qualifying deposits in this epoch");
  mkdirSync(`allocations/${r.id}`, { recursive: true });
  writeFileSync(filePath(r.id, epoch), computed.text);
  console.log(`Wrote ${filePath(r.id, epoch)}: ${participants} allocations, hash ${computed.hash}`);
  await s.send(await s.accrue!.publishEpoch(s.wallet, r.id, computed), "Published");
}

async function claimAll(id: string) {
  const s = await session();
  const r = record(s.deployment!, id);
  let txs = 0;
  for (;;) {
    const shards = await s.accrue!.shards(r.id);
    if (shards.length === 0) break;
    const shard = shards[0];
    const path = filePath(r.id, shard.shard.epoch);
    if (!existsSync(path)) throw new Error(`Missing ${path}; it was written by publish-epoch`);
    const { file, hash } = await parseAllocationFile(readFileSync(path, "utf-8"));
    if (hash !== shard.shard.allocationsHash) throw new Error(`${path} does not match the shard's allocations_hash`);
    const batch = await s.accrue!.claimBatch(s.wallet, shard, file);
    if (!batch) break;
    await s.send(batch.built, `Claimed ${batch.claimed.length} allocations (epoch ${shard.shard.epoch}, shard ${shard.shard.shard})`);
    txs++;
  }
  console.log(txs === 0 ? "Nothing to claim." : `Done in ${txs} transactions.`);
}

async function topUp(id: string, amount: bigint) {
  const s = await session();
  const { built, fee } = await s.accrue!.topUp(s.wallet, record(s.deployment!, id).id, amount);
  await s.send(built, `Topped up ${amount}, fee ${fee}`);
}

async function close(id: string) {
  const s = await session();
  const { built, returned } = await s.accrue!.closeCampaign(s.wallet, record(s.deployment!, id).id);
  await s.send(built, `Closed, ${returned} returned`);
}

async function deployPreprod() {
  const env = requireEnv();
  if (env.provider.kind === "yaci") throw new Error("INDEXER_URL points at a devnet. Clear it to deploy to preprod.");
  if (env.network !== "preprod") throw new Error("Set CARDANO_NETWORK=preprod");
  console.log(`Provider: ${describeProvider(env.provider)}`);
  let deployment = loadDeployment(deploymentPath("preprod"));
  if (!deployment) deployment = await settingsInit(100);
  if (!deployment.demoToken) await mintDemo(1_000_000_000_000n);
  deployment = loadDeployment(deploymentPath("preprod"))!;
  if (deployment.campaigns.length === 0) {
    await create({ asset: "demo", pool: 100_000_000_000n, epochBudget: 10_000_000_000n, shards: 2 });
    deployment = loadDeployment(deploymentPath("preprod"))!;
  }
  printDeployment(deployment);
}

function printDeployment(d: Deployment) {
  const rows: [string, string][] = [
    ["Network", d.network],
    ["Campaign script hash (address and token policy)", d.campaignScriptHash],
    ["Campaign address", d.campaignAddress],
    ["Campaign reference script", d.referenceScript ? `${d.referenceScript.txHash}#${d.referenceScript.outputIndex}` : "none"],
    ["Settings NFT", `${d.settingsNft.policyId}.${d.settingsNft.tokenName}`],
    ["Settings address", d.settingsAddress],
    ["Vesting script hash (ContractsLibrary)", d.vestingScriptHash],
    ["Vesting address", d.vestingAddress],
    ["Demo token", d.demoToken ? `${d.demoToken.policyId}.${d.demoToken.assetName}` : "none"],
    ...d.campaigns.map((c): [string, string] => [`Campaign ${c.id}`, `created in ${c.createTx}, deposits to ${c.deposits.address}`]),
  ];
  console.log("\n| Item | Value |\n|---|---|");
  for (const [k, v] of rows) console.log(`| ${k} | \`${v}\` |`);
}

async function status() {
  if (!hasBundledBlueprint()) {
    console.log("No blueprint bundled. Run `just build` at the repo root.");
    return;
  }
  const env = loadEnv();
  if (!env.ok) {
    console.log(`Set ${env.missing.join(", ")} (see .env.example) to submit transactions.`);
    return;
  }
  console.log(`Provider: ${describeProvider(env.env.provider)}`);
  const s = await session(false);
  const balance = (await s.provider.fetchAddressUTxOs(s.address))
    .flatMap((u) => u.output.amount)
    .filter((a) => a.unit === "lovelace")
    .reduce((sum, a) => sum + BigInt(a.quantity), 0n);
  console.log(`Wallet: ${s.address} holds ${balance} lovelace`);
  if (!s.deployment) {
    console.log(`No ${s.path} yet.`);
    return;
  }
  const accrue = new Accrue({ provider: s.provider, network: s.network, config: accrueConfig(s.deployment) });
  const { fee } = await accrue.fee();
  console.log(`Fee: ${fee.feeBps} bps to ${fee.feeAddress}`);
  const { campaigns, shards } = await accrue.scan();
  for (const c of campaigns) {
    console.log(`Campaign ${c.id}: pool ${c.pool}, ${shards.filter((sh) => sh.id === c.id).length} live shards`);
  }
}

const big = (v: string | undefined, name: string) => {
  if (!v || !/^\d+$/.test(v)) throw new Error(`${name} must be a whole number`);
  return BigInt(v);
};

async function main() {
  const [command, ...args] = process.argv.slice(2);
  switch (command) {
    case undefined:
    case "status":
      return status();
    case "settings-init":
      return void (await settingsInit(Number(args[0] ?? "100"), args[1]));
    case "mint-demo":
      return mintDemo(big(args[0] ?? "1000000000000", "amount"));
    case "create":
      return void (await create({
        asset: args[0] ?? "demo",
        pool: big(args[1], "pool"),
        epochBudget: args[2] ? big(args[2], "epoch budget") : undefined,
        shards: args[3] ? Number(args[3]) : undefined,
        epochLengthMs: args[4] ? Number(args[4]) : undefined,
      }));
    case "publish-epoch":
      return publishEpoch(args[0] ?? "", Number(args[1]));
    case "claim-all":
      return claimAll(args[0] ?? "");
    case "top-up":
      return topUp(args[0] ?? "", big(args[1], "amount"));
    case "close":
      return close(args[0] ?? "");
    case "deploy-preprod":
      return deployPreprod();
    case "show":
      return printDeployment(loadDeployment(deploymentPath(requireEnv().network)) ?? (() => { throw new Error("No deployment"); })());
    default:
      throw new Error(
        `Unknown command "${command}". Use status, settings-init, mint-demo, create, publish-epoch, claim-all, top-up, close, deploy-preprod or show.`,
      );
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
