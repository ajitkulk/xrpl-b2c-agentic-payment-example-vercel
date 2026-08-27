// The Seller: a weather API protected by x402 — stateless/serverless variant.
//
// The seller identity (its XRPL address + the RLUSD issuer) is passed in per call
// (client-held state). The seller never signs during payment: it only advertises a
// price, then verifies + settles the payer-signed blob and re-checks it on-ledger.
import { xrpToDrops } from "xrpl";
import { X402_NETWORK, PRICE, X402_SOURCE_TAG } from "./config.js";
import {
  buildPaymentRequirements,
  newInvoiceId,
  invoiceIdHash,
  X402_VERSION,
} from "./x402.js";
import { getTransaction, RLUSD_HEX } from "./xrpl.js";
import { settlePayment } from "./facilitator.js";
import { getWeatherText } from "./weather.js";

const XRP_PRICE_DROPS = xrpToDrops(PRICE); // "0.1" XRP -> "100000"

/** Amount + asset fields the seller advertises for a chosen asset. */
export function requirementFields(asset, issuerAddress) {
  if (asset === "RLUSD") {
    return { asset: RLUSD_HEX, amount: PRICE, issuer: issuerAddress };
  }
  return { asset: "XRP", amount: XRP_PRICE_DROPS, issuer: undefined };
}

/** Build the x402 402 challenge the seller returns for a request. */
export function buildChallenge({ asset, city, sellerAddress, issuerAddress, invoiceId = newInvoiceId() }) {
  const f = requirementFields(asset, issuerAddress);
  const requirements = buildPaymentRequirements({
    network: X402_NETWORK,
    asset: f.asset,
    payTo: sellerAddress,
    amount: f.amount,
    issuer: f.issuer,
    invoiceId,
    sourceTag: X402_SOURCE_TAG,
    description: `Current weather for ${city}`,
    resource: `/weather?city=${encodeURIComponent(city)}`,
    maxTimeoutSeconds: 120,
  });
  return { requirements, invoiceId };
}

/** Authoritative re-verification: read the settled tx on-ledger and confirm it pays us. */
async function verifyOnLedger(txHash, { invoiceId, asset, sellerAddress, issuerAddress }) {
  const tx = await getTransaction(txHash);
  const meta = tx.meta || tx.metaData;
  const code = typeof meta === "object" ? meta.TransactionResult : meta;
  const json = tx.tx_json || tx;
  const okResult = code === "tesSUCCESS";
  const okDest = json.Destination === sellerAddress;
  const okInvoice = (json.InvoiceID || "").toUpperCase() === invoiceIdHash(invoiceId);
  // rippled API v2 reports the delivered amount as DeliverMax (falls back to Amount).
  const amt = json.DeliverMax ?? json.Amount;
  let okAmount = false;
  if (asset === "XRP") {
    okAmount = String(amt) === String(XRP_PRICE_DROPS);
  } else {
    okAmount =
      amt?.currency === RLUSD_HEX &&
      amt?.issuer === issuerAddress &&
      Number(amt?.value) === Number(PRICE);
  }
  return {
    valid: okResult && okDest && okInvoice && okAmount,
    okResult,
    okDest,
    okInvoice,
    okAmount,
    payer: json.Account,
  };
}

/**
 * Given a payer-signed x402 payload, verify + settle via the facilitator (direct
 * fallback), re-verify on-ledger, and return the weather. Pure function — no state.
 */
export async function settleAndServe({ payload, asset, city, sellerAddress, issuerAddress }) {
  const accepted = payload.accepted || {};
  const invoiceId = accepted.extra?.invoiceId;

  const expected = requirementFields(asset, issuerAddress);
  const mismatch =
    accepted.payTo !== sellerAddress ||
    accepted.asset !== expected.asset ||
    String(accepted.amount) !== String(expected.amount);
  if (!invoiceId || mismatch) {
    return { ok: false, status: 402, error: "payment does not satisfy the requirements" };
  }

  const settlement = await settlePayment({ paymentPayload: payload, paymentRequirements: accepted });
  if (!settlement.success) {
    return { ok: false, status: 402, error: "settlement failed", settlement };
  }

  let onLedger;
  try {
    onLedger = await verifyOnLedger(settlement.txHash, { invoiceId, asset, sellerAddress, issuerAddress });
  } catch (err) {
    onLedger = { valid: false, error: String(err?.message || err) };
  }
  if (!onLedger.valid) {
    return { ok: false, status: 402, error: "on-ledger verification failed", onLedger, settlement };
  }

  let weather;
  try {
    weather = await getWeatherText(city);
  } catch (err) {
    return { ok: false, status: 502, error: `weather source error: ${err.message}`, paid: true, settlement };
  }

  return {
    ok: true,
    status: 200,
    weather,
    payment: { txHash: settlement.txHash, via: settlement.via, asset, amount: accepted.amount },
    settlement: {
      success: true,
      x402Version: X402_VERSION,
      network: X402_NETWORK,
      via: settlement.via,
      txHash: settlement.txHash,
      facilitatorReachable: settlement.facilitatorReachable,
      facilitatorReason: settlement.facilitatorReason,
      payer: onLedger.payer,
    },
  };
}
