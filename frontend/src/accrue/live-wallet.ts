// The connected browser wallet, shared with the live client. WalletProvider
// sets it on connect and clears it on disconnect. The live client reads it
// when it builds a transaction, so reads never need a wallet.

import type { BrowserWallet } from "@meshsdk/core"

let current: BrowserWallet | null = null

export function setLiveWallet(wallet: BrowserWallet | null): void {
  current = wallet
}

export function liveWallet(): BrowserWallet {
  if (!current) throw new Error("Connect a wallet first.")
  return current
}

/**
 * A wallet for the off-chain library that forwards to whichever wallet is
 * connected now. Signing goes through the CIP-30 wallet in the browser.
 */
export const walletBridge = {
  getChangeAddress: () => liveWallet().getChangeAddress(),
  getUtxos: () => liveWallet().getUtxos(),
  getNetworkId: () => liveWallet().getNetworkId(),
  signTx: (tx: string, partialSign?: boolean) => liveWallet().signTx(tx, partialSign),
}
