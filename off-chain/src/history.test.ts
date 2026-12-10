import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { decodeCampaignDatum, decodeVestingDatum } from "./encoding.js";
import { koiosHistory } from "./history.js";

// Responses recorded from https://preprod.koios.rest/api/v1 on 2026-12-10,
// with reference script bytes and collateral cut to keep them small.
const fixture = (name: string) => readFileSync(new URL(`./fixtures/koios/${name}.json`, import.meta.url), "utf-8");

const CAMPAIGN_POLICY = "bcc9f2bf1528d59b89faaa5a0c0ea94c85c23e83187cdaad8a294762";
const CAMPAIGN_ID = "550cb8cedfbb6ab4cdde255bc00ed050ba484dbba65f4d96a974556c";
const CREATE_TX = "2649bbbf4897611ef090090827d3df3a4585aa32953b22b771fe5cda2070606d";
const CANCEL_TX = "503496b19d05e204e83e12dafc77b818347586749fc8720ae4ecba6f5ccc6ffc";
const VESTING_HASH = "22de5b9b3db7c2e9f7cef943d5c8a6e667193114328c9676276a8bb1";

type Call = { path: string; body: any };

/** A fetch that answers Koios paths from `routes` and records each call. */
function fakeKoios(routes: (call: Call) => string | undefined) {
  const calls: Call[] = [];
  const doFetch = (async (url: string, init?: RequestInit) => {
    const call = { path: url.replace("https://koios.test/", ""), body: init?.body ? JSON.parse(String(init.body)) : undefined };
    calls.push(call);
    const text = routes(call);
    return new Response(text ?? "[]", { status: text === undefined ? 404 : 200 });
  }) as typeof fetch;
  return { history: koiosHistory({ url: "https://koios.test", fetch: doFetch }), calls };
}

const txInfoRoute = (call: Call) => {
  if (!call.path.startsWith("tx_info")) return undefined;
  const hashes: string[] = call.body._tx_hashes;
  const all = [...JSON.parse(fixture("tx_info_create")), ...JSON.parse(fixture("tx_info_cancel"))];
  return JSON.stringify(all.filter((t) => hashes.includes(t.tx_hash)));
};

describe("koiosHistory", () => {
  it("reads the tip's height and time in ms", async () => {
    const { history } = fakeKoios((c) => (c.path === "tip" ? fixture("tip") : undefined));
    expect(await history.tip()).toEqual({ height: 5513639, time: 1796928361000 });
  });

  it("lists an asset's transactions with _history so spent ones count", async () => {
    const { history, calls } = fakeKoios((c) => (c.path.startsWith("asset_txs") ? fixture("asset_txs") : undefined));
    const refs = await history.assetTxs(`${CAMPAIGN_POLICY}00${CAMPAIGN_ID}`);
    expect(refs).toEqual([{ txHash: CREATE_TX, blockHeight: 5513602, blockTime: 1796927601000 }]);
    expect(calls[0].path).toBe(
      `asset_txs?_asset_policy=${CAMPAIGN_POLICY}&_asset_name=00${CAMPAIGN_ID}&_history=true&offset=0&limit=1000`,
    );
  });

  it("lists an address's transactions oldest first, from a block height", async () => {
    const { history, calls } = fakeKoios((c) => (c.path.startsWith("address_txs") ? fixture("address_txs") : undefined));
    const refs = await history.addressTxs("addr_test1wz7vnu4lz55dtxufl2495rqw49xgts37svv8ek4d3g55wcs5mpva7", { fromHeight: 5513000 });
    expect(refs.map((r) => r.blockHeight)).toEqual([5513599, 5513602]);
    expect(calls[0].body).toEqual({
      _addresses: ["addr_test1wz7vnu4lz55dtxufl2495rqw49xgts37svv8ek4d3g55wcs5mpva7"],
      _after_block_height: 5513000,
    });
  });

  it("pages until a short page", async () => {
    const full = Array.from({ length: 1000 }, (_, i) => ({ tx_hash: i.toString(16).padStart(64, "0"), block_height: i, block_time: i }));
    const { history, calls } = fakeKoios((c) =>
      c.path.includes("offset=0&") ? JSON.stringify(full) : JSON.stringify([{ tx_hash: "ff".repeat(32), block_height: 2000, block_time: 2000 }]),
    );
    expect(await history.addressTxs("addr_test1x")).toHaveLength(1001);
    expect(calls.map((c) => c.path)).toEqual(["address_txs?offset=0&limit=1000", "address_txs?offset=1000&limit=1000"]);
  });

  it("turns tx_info into inputs and outputs with CBOR inline datums", async () => {
    const { history } = fakeKoios(txInfoRoute);
    const [tx] = await history.txs([CREATE_TX]);
    expect(tx.blockTime).toBe(1796927601000);
    expect(tx.inputs).toHaveLength(1);
    expect(tx.inputs[0]).toMatchObject({
      txHash: "fc322a732cf5786eb09b74d8d262d60fcec9e2084021519b7a6a05e3d418d052",
      outputIndex: 0,
      inlineDatum: null,
    });
    expect(tx.outputs.map((o) => o.outputIndex)).toEqual([0, 1, 2]);
    const campaignOut = tx.outputs[0];
    expect(campaignOut.amount).toContainEqual({ unit: `${CAMPAIGN_POLICY}00${CAMPAIGN_ID}`, quantity: "1" });
    expect(campaignOut.amount[0].unit).toBe("lovelace");
    // Koios sent this datum as JSON only; it comes back as CBOR the decoders read.
    const datum = decodeCampaignDatum(campaignOut.inlineDatum!);
    expect(datum.kind).toBe("campaign");
    if (datum.kind === "campaign") {
      expect(datum.campaign.reward).toEqual({ policyId: "7397b80b23f2913ae4b3d44846896b23c47ce7735202259cf7904067", assetName: "414343525545" });
    }
  });

  it("reads a vesting Cancel redeemer and the grant it spent", async () => {
    const { history } = fakeKoios(txInfoRoute);
    const redeemers = await history.redeemers(CANCEL_TX);
    const cancel = redeemers.find((r) => r.scriptHash === VESTING_HASH)!;
    expect(cancel).toEqual({
      purpose: "spend",
      scriptHash: VESTING_HASH,
      constructor: 1,
      spends: { txHash: "b893015f88538dd39aadcc530506bc1ff776d33498b4656e7fefdee50b0f06ac", outputIndex: 0 },
    });
    const [tx] = await history.txs([CANCEL_TX]);
    expect(decodeVestingDatum(tx.inputs[0].inlineDatum!).vesting).toHaveLength(1);
  });

  it("asks tx_info once per transaction", async () => {
    const { history, calls } = fakeKoios(txInfoRoute);
    await history.txs([CREATE_TX, CANCEL_TX]);
    await history.redeemers(CANCEL_TX);
    await history.txs([CREATE_TX]);
    expect(calls).toHaveLength(1);
    expect(calls[0].body).toMatchObject({ _tx_hashes: [CREATE_TX, CANCEL_TX], _inputs: true, _scripts: true });
  });
});
