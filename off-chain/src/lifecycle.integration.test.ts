import { existsSync, writeFileSync } from "node:fs";

import { config as loadDotenv } from "dotenv";
import { type BuiltTx, deserializeAddress, MeshWallet, output, TxBuilder, YaciProvider } from "@meshsdk/core";
import { describe, expect, it } from "vitest";

import { type Allocation, buildEpoch, type EpochAllocations } from "./allocations.js";
import { hasBundledBlueprint } from "./blueprint.js";
import { Accrue } from "./campaign.js";
import { createLiveClient } from "./client.js";
import { blockfrostHistory } from "./history.js";
import { mintDemoToken } from "./demo.js";
import { type Asset, assetUnit, ADA_ASSET } from "./encoding.js";
import { Grants } from "./grants.js";
import { allocateProRata, DepositSource } from "./indexer.js";
import { resolveNetwork, waitForTx, waitUntil } from "./node.js";
import { chainTime, launchSettings } from "./settings.js";

// The full campaign lifecycle on a local Yaci devnet: Settings with a 1% fee,
// a token campaign and an ada campaign, deposits by participant wallets, the
// deposit indexer, Publish with two shards, batched claims, a partial vesting
// claim, a top-up, Close after the deadline, and recovery of a grant. It also
// measures how many claims fit in one transaction and writes the table to
// ../devnet/measurements.md.
//
// Runs only when INDEXER_URL points at a devnet (devnet `just test` sets it)
// and the blueprint is bundled. Otherwise it skips, so the unit suite stays
// green without a devnet.

for (const path of ["../.env", ".env.local"]) if (existsSync(path)) loadDotenv({ path, override: false });
const indexerUrl = (process.env.INDEXER_URL ?? "").trim();
const adminUrl = (process.env.YACI_ADMIN_URL ?? "http://localhost:10000").trim();
const canRun = indexerUrl !== "" && hasBundledBlueprint();

const PARTICIPANTS = 6;
const BENCH_LEAVES = 220;
const BENCH_SIZES = [5, 10, 15, 20, 25, 30, 35, 40, 45];

type Measurement = { n: number; ok: boolean; size?: number; mem?: bigint; steps?: bigint; fee?: bigint; error?: string };

async function freshWallet(provider: YaciProvider, ada: string[]): Promise<{ wallet: MeshWallet; address: string; keyHash: string }> {
  const brewed = MeshWallet.brew();
  const words = Array.isArray(brewed) ? brewed : String(brewed).split(" ");
  const wallet = new MeshWallet({ networkId: 0, fetcher: provider, submitter: provider, key: { type: "mnemonic", words } });
  await wallet.init();
  const address = await wallet.getChangeAddress();
  for (const amount of ada) await provider.addressTopup(address, amount);
  return { wallet, address, keyHash: deserializeAddress(address).pubKeyHash };
}

async function balance(provider: YaciProvider, address: string, unit: string): Promise<bigint> {
  const utxos = await provider.fetchAddressUTxOs(address);
  return utxos.flatMap((u) => u.output.amount).filter((a) => a.unit === unit).reduce((s, a) => s + BigInt(a.quantity), 0n);
}

(canRun ? describe : describe.skip)("campaign lifecycle on a Yaci devnet", () => {
  it("runs create, earn, publish, claim, vest, top up, close and recover", async () => {
    const provider = new YaciProvider(indexerUrl, adminUrl);
    const network = await resolveNetwork(
      { network: "preprod", networkId: 0, provider: { kind: "yaci", url: indexerUrl, adminUrl }, mnemonic: [] },
      provider,
    );
    const send = async (built: BuiltTx, address?: string) => {
      await built.sign();
      await built.submit();
      await waitForTx(provider, built.txHash, address);
      return built.txHash;
    };

    const sponsor = await freshWallet(provider, ["10", "20000", "20000"]);
    const protocol = await freshWallet(provider, ["10"]);
    const depositBox = await freshWallet(provider, []);
    // The faucet spends one UTxO per top-up, so parallel top-ups collide.
    // Participants get their ada from the sponsor below instead.
    const participants = [];
    for (let i = 0; i < PARTICIPANTS; i++) participants.push(await freshWallet(provider, []));
    await waitUntil(provider, Date.now() + 3000);

    // Settings: 1% to the protocol wallet.
    const launch = await launchSettings({
      provider, wallet: sponsor.wallet, network, fee: { feeBps: 100, feeAddress: protocol.address },
    });
    await send(launch.built, sponsor.address);
    const accrue = new Accrue({ provider, network, config: { settings: launch.deployment } });
    const grants = new Grants({ provider, network });
    expect((await accrue.fee()).fee.feeBps).toBe(100);
    await send(await accrue.deployReferenceScript(sponsor.wallet), sponsor.address);

    // The demo token pays the token campaign and is what participants deposit.
    const demo = await mintDemoToken({ provider, network, wallet: sponsor.wallet, amount: 10_000_000_000n });
    await send(demo.built, sponsor.address);
    const builder = new TxBuilder({ network, provider });
    await send(
      await builder.build(
        participants.flatMap((p) => [
          output({ address: p.address, value: { lovelace: 50_000_000n } }),
          output({ address: p.address, value: { lovelace: 5_000_000n } }),
          output({ address: p.address, value: { [demo.unit]: 1_000_000n } }),
        ]),
        { payer: sponsor.wallet },
      ),
      sponsor.address,
    );

    // Two campaigns sharing one schedule.
    const t0 = await chainTime(provider);
    const schedule = {
      vestCliff: 0,
      vestDuration: 240_000,
      recoveryAfter: 30_000,
      claimDeadline: t0 + 420_000,
      minClaimWindow: 60_000,
    };
    const tokenReward: Asset = { policyId: demo.policyId, assetName: demo.assetName };
    const feeBefore = await balance(provider, protocol.address, demo.unit);
    const tokenCampaign = await accrue.createCampaign(sponsor.wallet, { ...schedule, reward: tokenReward }, 2_000_000n);
    await send(tokenCampaign.built, sponsor.address);
    expect(tokenCampaign.fee).toBe(20_000n);
    expect((await balance(provider, protocol.address, demo.unit)) - feeBefore).toBe(20_000n);
    const adaCampaign = await accrue.createCampaign(sponsor.wallet, { ...schedule, reward: ADA_ASSET }, 300_000_000n);
    await send(adaCampaign.built, sponsor.address);
    expect(adaCampaign.fee).toBe(3_000_000n);

    // Earn: each participant deposits a different amount inside the window.
    const windowStart = await chainTime(provider);
    await Promise.all(
      participants.map(async (p, i) => {
        const b = await builder.build(output({ address: depositBox.address, value: { [demo.unit]: BigInt(100 * (i + 1)) } }), {
          payer: p.wallet,
        });
        await send(b, p.address);
      }),
    );
    const windowEnd = (await chainTime(provider)) + 1000;
    await waitUntil(provider, windowEnd + 4000);

    // Index the window, once its blocks are final.
    const source = new DepositSource({ history: blockfrostHistory(provider), address: depositBox.address, unit: demo.unit, finalityDepth: 2 });
    let actions = await source.actions({ from: windowStart, to: windowEnd }).catch(() => null);
    while (actions === null) {
      await waitUntil(provider, (await chainTime(provider)) + 1000);
      actions = await source.actions({ from: windowStart, to: windowEnd }).catch(() => null);
    }
    expect(actions).toHaveLength(PARTICIPANTS);
    const vestStart = windowEnd;
    const publishEpoch1 = async (id: string, budget: bigint): Promise<EpochAllocations> => {
      const allocations = allocateProRata(actions!, budget, { epoch: 1, vestStart });
      expect(allocations.reduce((s, a) => s + a.amount, 0n)).toBe(budget);
      const epoch = await buildEpoch({ campaign: id, epoch: 1, shards: 2, allocations });
      await send(await accrue.publishEpoch(sponsor.wallet, id, epoch), sponsor.address);
      return epoch;
    };
    const tokenEpoch1 = await publishEpoch1(tokenCampaign.campaignId, 210_000n);
    const adaEpoch1 = await publishEpoch1(adaCampaign.campaignId, 105_000_000n);
    expect(tokenEpoch1.file.shards.length).toBeGreaterThanOrEqual(1);
    expect((await accrue.campaign(tokenCampaign.campaignId))!.pool).toBe(2_000_000n - 210_000n);

    // Claim everything published, one batch per shard. Any wallet may submit.
    const claimAll = async (id: string, epoch: EpochAllocations, submitter: MeshWallet, address: string) => {
      for (const shard of (await accrue.shards(id)).filter((s) => s.shard.epoch === epoch.file.epoch)) {
        const batch = await accrue.claimBatch(submitter, shard, epoch.file);
        if (batch) await send(batch.built, address);
      }
    };
    await claimAll(tokenCampaign.campaignId, tokenEpoch1, participants[0].wallet, participants[0].address);
    await claimAll(adaCampaign.campaignId, adaEpoch1, sponsor.wallet, sponsor.address);
    expect(await accrue.shards(tokenCampaign.campaignId)).toHaveLength(0);
    expect(await accrue.shards(adaCampaign.campaignId)).toHaveLength(0);

    // Every participant now has one grant per campaign, on the campaign's schedule.
    const lastP = participants[PARTICIPANTS - 1];
    const lastGrants = await grants.list({ beneficiary: { kind: "key", hash: lastP.keyHash } });
    expect(lastGrants).toHaveLength(2);
    const tokenGrant = lastGrants.find((g) => g.datum.vesting[0].policyId === demo.policyId)!;
    expect(tokenGrant.datum.startTime).toBe(vestStart);
    expect(tokenGrant.datum.locker).toEqual({ kind: "key", hash: sponsor.keyHash });
    expect(await grants.campaignOf(tokenGrant, accrue.script.hash)).toBe(tokenCampaign.campaignId);

    // A participant takes the vested part mid-schedule and leaves the rest.
    await waitUntil(provider, vestStart + 20_000);
    const before = await balance(provider, lastP.address, demo.unit);
    const partial = await grants.claim(lastP.wallet, tokenGrant.ref);
    await send(partial.built, lastP.address);
    const total = tokenGrant.datum.vesting[0].total;
    expect(partial.amount).toBeGreaterThan(0n);
    expect(partial.amount).toBeLessThan(total);
    expect((await balance(provider, lastP.address, demo.unit)) - before).toBeGreaterThanOrEqual(partial.amount);
    const [continuing] = (await grants.list({ beneficiary: { kind: "key", hash: lastP.keyHash } })).filter(
      (g) => g.datum.vesting[0].policyId === demo.policyId,
    );
    expect(continuing.taken).toBeGreaterThanOrEqual(partial.amount);

    // The frontend's client reads the same campaign back from the chain.
    const files = new Map<string, string>([
      [`mem://${tokenCampaign.campaignId}/1`, tokenEpoch1.text],
      [`mem://${adaCampaign.campaignId}/1`, adaEpoch1.text],
    ]);
    const client = createLiveClient({
      provider,
      network,
      deployment: {
        network: "devnet",
        settings: launch.deployment,
        settingsNft: { policyId: accrue.settings.policyId, tokenName: accrue.settings.tokenName },
        settingsAddress: accrue.settings.address,
        campaignScriptHash: accrue.script.hash,
        campaignAddress: accrue.address,
        vestingScriptHash: "",
        vestingAddress: accrue.vestingAddress,
        campaigns: [],
      },
      allocations: { url: (id, epoch) => `mem://${id}/${epoch}` },
      fetch: (async (url: string) => new Response(files.get(url) ?? null, { status: files.has(url) ? 200 : 404 })) as typeof fetch,
    });
    expect((await client.quoteFee(1_000n)).fee).toBe(10n);
    const seen = await client.getCampaign(tokenCampaign.campaignId);
    expect(seen?.status).toBe("active");
    expect(seen?.epochs.map((e) => e.epoch)).toEqual([1]);
    expect(seen?.unclaimed).toBe(0n);
    expect(seen?.claimed).toBe(210_000n);
    expect(seen?.funded).toBe(2_000_000n);
    expect(seen?.feesPaid).toBe(20_000n);
    const clientGrants = await client.listGrants(lastP.address);
    expect(clientGrants).toHaveLength(2);
    expect(clientGrants.find((g) => g.rewardAsset.kind === "token")?.campaignId.endsWith(tokenCampaign.campaignId)).toBe(true);

    // Measure claim batches against a larger shard. Synthetic participants:
    // claims need no signature, and their vest_start lies far enough in the
    // past that their grants are recoverable right away.
    const bench: Allocation[] = Array.from({ length: BENCH_LEAVES }, (_, i) => ({
      beneficiary: { kind: "key", hash: (i + 1).toString(16).padStart(8, "0").repeat(7) },
      epoch: 2,
      amount: BigInt(1000 + i),
      vestStart: t0 - 3_600_000,
    }));
    const benchEpoch = await buildEpoch({ campaign: tokenCampaign.campaignId, epoch: 2, shards: 1, allocations: bench });
    await send(await accrue.publishEpoch(sponsor.wallet, tokenCampaign.campaignId, benchEpoch), sponsor.address);
    const measurements: Measurement[] = [];
    let remaining = bench.slice();
    for (const n of BENCH_SIZES) {
      if (remaining.length <= n) break;
      const [shard] = await accrue.shards(tokenCampaign.campaignId);
      try {
        const batch = await accrue.claimBatch(sponsor.wallet, shard, benchEpoch.file, { max: n, remaining });
        await send(batch!.built, sponsor.address);
        const b = batch!.built;
        measurements.push({ n, ok: true, size: b.tx.length / 2, mem: b.exUnits.mem, steps: b.exUnits.steps, fee: b.fee });
        const claimed = new Set(batch!.claimed.map((a) => a.beneficiary.hash));
        remaining = remaining.filter((a) => !claimed.has(a.beneficiary.hash));
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        measurements.push({ n, ok: false, error: message.split("\n")[0].slice(0, 120) });
        break;
      }
    }
    report(measurements, BENCH_LEAVES);
    expect(measurements.find((m) => m.n === 20)?.ok).toBe(true);

    // The sponsor recovers a bench grant: its recovery time has passed.
    const sponsorCred = { kind: "key" as const, hash: sponsor.keyHash };
    const nowForRecovery = await chainTime(provider);
    const recoverable = (await grants.list({ locker: sponsorCred })).filter(
      (g) => g.datum.recoveryTime <= nowForRecovery && g.datum.vesting[0].policyId === demo.policyId,
    );
    expect(recoverable.length).toBeGreaterThan(0);
    const recovered = await grants.recover(sponsor.wallet, recoverable[0].ref);
    await send(recovered.built, sponsor.address);
    expect((await grants.list({ locker: sponsorCred })).some((g) => g.ref === recoverable[0].ref)).toBe(false);
    // The client finds the Cancel in the vesting history and counts it.
    expect((await client.getCampaign(tokenCampaign.campaignId))?.recovered).toBe(recovered.amount);

    // Top up: the pool grows by the amount and the fee is paid on it.
    const poolBefore = (await accrue.campaign(tokenCampaign.campaignId))!.pool;
    const feeMid = await balance(provider, protocol.address, demo.unit);
    const top = await accrue.topUp(sponsor.wallet, tokenCampaign.campaignId, 50_001n);
    await send(top.built, sponsor.address);
    expect(top.fee).toBe(501n);
    expect((await accrue.campaign(tokenCampaign.campaignId))!.pool).toBe(poolBefore + 50_001n);
    expect((await balance(provider, protocol.address, demo.unit)) - feeMid).toBe(501n);

    // Close before the deadline fails; after it, the campaign and the bench
    // shard close in one transaction and everything returns to the sponsor.
    await expect(accrue.closeCampaign(sponsor.wallet, tokenCampaign.campaignId)).rejects.toThrow(/after the claim deadline/);
    await waitUntil(provider, schedule.claimDeadline + 2000);
    const sponsorTokens = await balance(provider, sponsor.address, demo.unit);
    const close = await accrue.closeCampaign(sponsor.wallet, tokenCampaign.campaignId);
    await send(close.built, sponsor.address);
    expect((await balance(provider, sponsor.address, demo.unit)) - sponsorTokens).toBe(close.returned);
    await send((await accrue.closeCampaign(sponsor.wallet, adaCampaign.campaignId)).built, sponsor.address);
    const left = await accrue.scan();
    expect(left.campaigns.filter((c) => [tokenCampaign.campaignId, adaCampaign.campaignId].includes(c.id))).toHaveLength(0);
    expect(left.shards.filter((s) => s.id === tokenCampaign.campaignId)).toHaveLength(0);
    expect(assetUnit(tokenReward)).toBe(demo.unit);
  }, 1_200_000);
});

function report(rows: Measurement[], leaves: number): void {
  const fmt = (n: bigint | undefined) => (n === undefined ? "" : n.toLocaleString("en-US"));
  const maxN = Math.max(...rows.filter((r) => r.ok).map((r) => r.n));
  const lines = [
    "# Claim batch measurements",
    "",
    `Measured by \`off-chain/src/lifecycle.integration.test.ts\` on a Yaci devnet (devnet \`just test\`), on ${new Date().toISOString().slice(0, 10)}.`,
    `One shard of ${leaves} allocations, token reward, campaign script by reference. Batches run in sequence, so each one proves against a smaller trie.`,
    "Limits: 16,384 bytes per transaction, 14,000,000 memory and 10,000,000,000 steps per transaction.",
    "",
    "| Claims (N) | Result | Tx size (bytes) | Memory | CPU steps | Fee (lovelace) | Memory per claim | Steps per claim |",
    "|---:|---|---:|---:|---:|---:|---:|---:|",
    ...rows.map((r) =>
      r.ok
        ? `| ${r.n} | fits | ${r.size} | ${fmt(r.mem)} | ${fmt(r.steps)} | ${fmt(r.fee)} | ${fmt(r.mem! / BigInt(r.n))} | ${fmt(r.steps! / BigInt(r.n))} |`
        : `| ${r.n} | fails: ${r.error!.replace(/\|/g, "/")} | | | | | | |`,
    ),
    "",
    `Largest batch that fit: N = ${maxN}.`,
    "",
  ];
  const text = lines.join("\n");
  console.log(`\n${text}`);
  writeFileSync("../devnet/measurements.md", text);
}
