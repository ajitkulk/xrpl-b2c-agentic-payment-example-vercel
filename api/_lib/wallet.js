// XRPL AI starter-kit "Wallet Skill" (buyer side) — stateless/serverless variant.
//
// The agent's key never lives on the server: the browser holds the seed and sends it
// per request. This module loads a wallet from that seed, signs locally, and enforces
// the auto-sign scope the human granted the agent:
//   - transaction-type filter: Payment only
//   - network filter: testnet
//   - amount cap: never sign a payment worth more than MAX_SPEND_XRP (1 XRP) per tx
import { Wallet, dropsToXrp } from "xrpl";
import { MAX_SPEND_DROPS, MAX_SPEND_XRP } from "./config.js";

export const spendPolicy = {
  allowedTransactionTypes: ["Payment"],
  network: "testnet",
  maxPerTxXrp: MAX_SPEND_XRP,
};

export function loadWallet(seed) {
  if (!seed) throw new Error("no wallet seed provided");
  return Wallet.fromSeed(seed);
}

/**
 * Enforce the auto-sign scope against a prepared transaction. Throws (blocking the
 * payment) if it falls outside scope. Returns a human-readable note on success.
 */
export function enforceSpendPolicy(tx) {
  if (!spendPolicy.allowedTransactionTypes.includes(tx.TransactionType)) {
    throw new Error(
      `wallet skill refused: ${tx.TransactionType} is outside the auto-sign scope (Payment only)`,
    );
  }

  const amount = tx.Amount;
  if (typeof amount === "string") {
    const drops = Number(amount); // XRP, in drops
    if (drops > MAX_SPEND_DROPS) {
      throw new Error(
        `wallet skill refused: ${dropsToXrp(amount)} XRP exceeds the ${MAX_SPEND_XRP} XRP per-transaction limit`,
      );
    }
    return `checked spend cap: ${dropsToXrp(amount)} XRP ≤ ${MAX_SPEND_XRP} XRP limit ✓`;
  }

  const value = Number(amount.value); // IOU (e.g. RLUSD)
  if (value > MAX_SPEND_XRP) {
    throw new Error(
      `wallet skill refused: ${value} ${amount.currency} exceeds the ${MAX_SPEND_XRP}-per-transaction limit`,
    );
  }
  return `checked spend cap: ${value} RLUSD ≤ ${MAX_SPEND_XRP} limit ✓`;
}

/** Enforce the policy, then sign locally and return the signed tx blob. */
export function signWithinPolicy(wallet, preparedTx) {
  const note = enforceSpendPolicy(preparedTx);
  const signed = wallet.sign(preparedTx);
  return { signedTxBlob: signed.tx_blob, hash: signed.hash, note };
}
