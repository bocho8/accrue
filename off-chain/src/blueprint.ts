import { applyParamsToScript, type PlutusScript, resolveScriptHash } from "@meshsdk/core";
import { vestingScript } from "@contracts-library/meshjs";

import { bundledBlueprint } from "./blueprint.generated.js";

// The campaign validator from ../blueprint/plutus.json, bundled at build time
// by scripts/bundle-blueprint.mjs so browser and Node callers never load the
// file themselves. The blueprint may be absent before the on-chain build;
// only the calls that need a script throw then.

/** The fields of a CIP-57 blueprint this library reads. */
export type Blueprint = {
  validators: { title: string; compiledCode: string; [key: string]: unknown }[];
  [key: string]: unknown;
};

export { bundledBlueprint };

export function hasBundledBlueprint(): boolean {
  return bundledBlueprint !== null;
}

/** The parameters the campaign script is applied to, in blueprint order. */
export type CampaignParams = {
  vestingScriptHash: string;
  settingsPolicy: string;
  settingsTokenName: string;
};

/** The ContractsLibrary linear vesting script hash that holds every grant. */
export function vestingScriptHash(): string {
  const script = vestingScript();
  return resolveScriptHash(script.code, script.version);
}

export type CampaignScript = PlutusScript & { hash: string };

/**
 * The `campaign` script with its parameters applied. Its hash is the address
 * of every campaign and shard and the policy of their tokens.
 */
export function campaignScript(params: CampaignParams, blueprint = bundledBlueprint): CampaignScript {
  if (blueprint === null) {
    throw new Error(
      "No blueprint bundled. Build the on-chain component (just build), then the off-chain one.",
    );
  }
  const validator = blueprint.validators.find((v) => v.title === "campaign.campaign.spend");
  if (!validator) throw new Error("campaign.campaign.spend is not in the blueprint");
  const code = applyParamsToScript(validator.compiledCode, [
    params.vestingScriptHash,
    params.settingsPolicy,
    params.settingsTokenName,
  ]);
  return { code, version: "V3", hash: resolveScriptHash(code, "V3") };
}
