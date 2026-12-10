import {
  type BuiltTx,
  deserializeAddress,
  mint,
  type NativeScript,
  type NetworkInput,
  resolveNativeScriptHash,
  stringToHex,
  TxBuilder,
  type TxWallet,
} from "@meshsdk/core";

import type { AccrueProvider } from "./settings.js";

// The demo token: a reward asset for the demo campaign and the asset
// participants deposit to earn. Its policy is a native script that only the
// minting wallet's key satisfies.

export const DEMO_TOKEN_NAME = stringToHex("ACCRUE");

export function demoTokenPolicy(keyHash: string): { script: NativeScript; policyId: string } {
  const script: NativeScript = { type: "sig", keyHash };
  return { script, policyId: resolveNativeScriptHash(script) };
}

/** Mint `amount` demo tokens to the wallet. Returns the UNSIGNED tx and the unit. */
export async function mintDemoToken(input: {
  provider: AccrueProvider;
  network: NetworkInput;
  wallet: TxWallet;
  amount: bigint;
}): Promise<{ built: BuiltTx; policyId: string; assetName: string; unit: string }> {
  const builder = new TxBuilder({ network: input.network, provider: input.provider });
  const { changeAddress } = await builder.readPayer(input.wallet);
  const { pubKeyHash } = deserializeAddress(changeAddress);
  const { script, policyId } = demoTokenPolicy(pubKeyHash);
  const built = await builder.build(
    mint.native({ script, assets: { [DEMO_TOKEN_NAME]: input.amount } }),
    { payer: input.wallet },
  );
  return { built, policyId, assetName: DEMO_TOKEN_NAME, unit: policyId + DEMO_TOKEN_NAME };
}
