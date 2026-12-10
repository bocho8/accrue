import { serializeData } from "@meshsdk/core";
import { vestingDatumToData } from "@contracts-library/meshjs";
import { describe, expect, it } from "vitest";

import {
  campaignDatumToData,
  campaignId,
  campaignTokenName,
  decodeCampaignDatum,
  grantDatum,
  shardTokenName,
  type Campaign,
  type Shard,
} from "./encoding.js";

// Vectors from on-chain/lib/accrue/campaign_token.ak and helpers.ak.
const SEED = { txHash: "11".repeat(32), outputIndex: 3 };
const ID = "33d6de6fe660e20cac71f6a0166ca4007e8b88a2d86780d9c8deb6a8";

const CAMPAIGN: Campaign = {
  sponsor: { kind: "key", hash: "5b00000000000000000000000000000000000000000000000000005b" },
  reward: { policyId: "4e00000000000000000000000000000000000000000000000000004e", assetName: "5052494d45" },
  vestCliff: 86_400_000,
  vestDuration: 30 * 86_400_000,
  recoveryAfter: 90 * 86_400_000,
  claimDeadline: 1_800_000_000_000,
  minClaimWindow: 7 * 86_400_000,
};

describe("campaign id and token names", () => {
  it("matches the on-chain id vector", () => {
    expect(campaignId(SEED)).toBe(ID);
  });

  it("tags the campaign token 00 and the shard token 01", () => {
    expect(campaignTokenName(ID)).toBe(`00${ID}`);
    expect(shardTokenName(ID)).toBe(`01${ID}`);
  });
});

describe("campaign datum", () => {
  it("encodes CampaignState as Constr 0 [Campaign] with the reward as a 2-list", () => {
    // Hand-written CBOR of CampaignState(Campaign { .. }) following the
    // blueprint: d8799f = Constr 0 indefinite, 9f = list.
    const cbor = serializeData(campaignDatumToData({ kind: "campaign", campaign: CAMPAIGN }), "Mesh");
    expect(cbor.startsWith("d8799fd8799fd8799f581c5b")).toBe(true);
    expect(cbor).toContain("9f581c4e00000000000000000000000000000000000000000000000000004e455052494d45ff");
  });

  it("round-trips a campaign and a shard", () => {
    const shard: Shard = {
      ...CAMPAIGN,
      campaign: ID,
      epoch: 2,
      shard: 1,
      allocations: "ab".repeat(32),
      allocationsHash: "cd".repeat(32),
    };
    delete (shard as Partial<Campaign>).minClaimWindow;
    for (const datum of [
      { kind: "campaign", campaign: CAMPAIGN } as const,
      { kind: "shard", shard } as const,
    ]) {
      const cbor = serializeData(campaignDatumToData(datum), "Mesh");
      expect(decodeCampaignDatum(cbor)).toEqual(datum);
    }
  });

  it("round-trips an ada reward and a script sponsor", () => {
    const datum = {
      kind: "campaign" as const,
      campaign: {
        ...CAMPAIGN,
        sponsor: { kind: "script" as const, hash: "5c".repeat(28) },
        reward: { policyId: "", assetName: "" },
      },
    };
    expect(decodeCampaignDatum(serializeData(campaignDatumToData(datum), "Mesh"))).toEqual(datum);
  });
});

describe("grant datum", () => {
  it("rebuilds the on-chain alice grant from a shard", () => {
    // grant.ak alice_grant_datum: vest_start 1_700_000_000_000, 1 day cliff,
    // 30 day vesting, 90 day recovery window.
    const datum = grantDatum(CAMPAIGN, { kind: "key", hash: "a1000000000000000000000000000000000000000000000000000001" }, 500n, 1_700_000_000_000);
    expect(datum.startTime).toBe(1_700_086_400_000);
    expect(datum.endTime).toBe(1_702_678_400_000);
    expect(datum.recoveryTime).toBe(1_710_454_400_000);
    expect(datum.locker).toEqual(CAMPAIGN.sponsor);
    expect(datum.vesting).toEqual([{ policyId: CAMPAIGN.reward.policyId, assetName: "5052494d45", total: 500n }]);
    expect(serializeData(vestingDatumToData(datum), "Mesh")).toMatch(/^d8799f/);
  });
});
