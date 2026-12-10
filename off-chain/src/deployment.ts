import type { SettingsDeployment } from "./settings.js";

// What a deployment pins, as written to deployments/<network>.json by the
// CLI. Public chain data only. Kept free of Node imports so a frontend can
// read the same file.

/** A campaign this deployment created, with the off-chain plan the indexer follows. */
export type CampaignRecord = {
  id: string;
  /** "demo" marks the campaign `just demo-preprod` runs. */
  label?: string;
  createTx: string;
  reward: { policyId: string; assetName: string };
  /** The demo's qualifying action: deposits of `unit` to `address`. */
  deposits: { address: string; unit: string };
  firstEpochStart: number;
  epochLengthMs: number;
  /** Reward published per epoch. */
  epochBudget: string;
  shards: number;
  /** Every transaction the CLI sent for this campaign, oldest first. */
  txs?: { step: string; txHash: string }[];
};

/** Ticker and decimals per asset unit (policy id ++ asset name hex). The chain has neither. */
export type TokenRegistry = Record<string, { ticker: string; decimals: number }>;

/** The allocation file of an epoch under a base URL; its actions file sits next to it. */
export const allocationFileUrl = (base: string, campaign: string, epoch: number) =>
  `${base.replace(/\/$/, "")}/${campaign}/${epoch}.json`;
export const actionsFileUrl = (allocationUrl: string) => allocationUrl.replace(/\.json$/, ".actions.json");

/** What `deploy-preprod` and `settings-init` write. Public chain data only. */
export type Deployment = {
  network: string;
  settings: SettingsDeployment;
  settingsNft: { policyId: string; tokenName: string };
  settingsAddress: string;
  campaignScriptHash: string;
  campaignAddress: string;
  vestingScriptHash: string;
  vestingAddress: string;
  referenceScript?: { txHash: string; outputIndex: number };
  demoToken?: { policyId: string; assetName: string };
  /** Base URL of the published allocation files: <base>/<campaign>/<epoch>.json. */
  allocationsUrl?: string;
  /** URL of the TokenRegistry file. */
  tokensUrl?: string;
  /** The demo's participant wallets: accounts of the deployer's mnemonic. */
  demoParticipants?: { account: number; address: string }[];
  /** The transaction that gave the participants ada and demo tokens. */
  demoFundTx?: string;
  campaigns: CampaignRecord[];
};

