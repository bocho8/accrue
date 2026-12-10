import type { SettingsDeployment } from "./settings.js";

// What a deployment pins, as written to deployments/<network>.json by the
// CLI. Public chain data only. Kept free of Node imports so a frontend can
// read the same file.

/** A campaign this deployment created, with the off-chain plan the indexer follows. */
export type CampaignRecord = {
  id: string;
  createTx: string;
  reward: { policyId: string; assetName: string };
  /** The demo's qualifying action: deposits of `unit` to `address`. */
  deposits: { address: string; unit: string };
  firstEpochStart: number;
  epochLengthMs: number;
  /** Reward published per epoch. */
  epochBudget: string;
  shards: number;
};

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
  campaigns: CampaignRecord[];
};

