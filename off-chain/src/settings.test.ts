import { serializeData } from "@meshsdk/core";
import { settingsDatumToData } from "@contracts-library/meshjs";
import { describe, expect, it } from "vitest";

import {
  decodeSettings,
  feeDue,
  protocolSettingsData,
  quoteFee,
  type SettingsDeployment,
  settingsRefFor,
} from "./settings.js";

const DEPLOYMENT: SettingsDeployment = {
  seedUtxo: { txHash: "00".repeat(32), outputIndex: 0 },
  authKeyHash: "00".repeat(28),
  applyDelay: 0,
};
const FEE_ADDRESS = "addr_test1vqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqqd9tg5t";

describe("fee", () => {
  // Same cases as on-chain/lib/accrue/fee.ak.
  it("is 1% of round amounts at 100 bps", () => {
    expect(feeDue(1_000_000n, 100)).toBe(10_000n);
  });

  it("rounds any fraction up", () => {
    expect([1n, 199n, 200n, 201n].map((a) => feeDue(a, 100))).toEqual([1n, 2n, 2n, 3n]);
  });

  it("is zero for a zero amount or rate", () => {
    expect(feeDue(0n, 100)).toBe(0n);
    expect(feeDue(5_000n, 0)).toBe(0n);
  });

  it("quotes the total that leaves the sponsor's wallet", () => {
    expect(quoteFee(1_234_567n, 100)).toEqual({ amount: 1_234_567n, fee: 12_346n, feeBps: 100, total: 1_246_913n });
  });
});

describe("settings datum", () => {
  it("derives the settings NFT and address from a deployment", () => {
    const ref = settingsRefFor(DEPLOYMENT, 0);
    expect(ref.policyId).toMatch(/^[0-9a-f]{56}$/);
    expect(ref.tokenName).toBe("73657474696e6773");
    expect(ref.address.startsWith("addr_test")).toBe(true);
  });

  it("encodes ProtocolSettings as Constr 0 [Constr 0 [bps, address]]", () => {
    const cbor = serializeData(protocolSettingsData({ feeBps: 100, feeAddress: FEE_ADDRESS }), "Mesh");
    // d8799f d8799f 1864 (100) d8799f d8799f 581c 00..00 ff d87a80 ff ff ff
    expect(cbor).toBe(`d8799fd8799f1864d8799fd8799f581c${"00".repeat(28)}ffd87a80ffffff`);
  });

  it("round-trips the fee and a pending change", () => {
    const cbor = serializeData(
      settingsDatumToData({
        current: protocolSettingsData({ feeBps: 100, feeAddress: FEE_ADDRESS }),
        next: protocolSettingsData({ feeBps: 50, feeAddress: FEE_ADDRESS }),
        nextApply: 1_700_000_000_000,
      }),
      "Mesh",
    );
    expect(decodeSettings(cbor, 0).state).toEqual({
      fee: { feeBps: 100, feeAddress: FEE_ADDRESS },
      pending: { fee: { feeBps: 50, feeAddress: FEE_ADDRESS }, applyAfter: 1_700_000_000_000 },
    });
  });
});
