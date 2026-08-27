// XRPL AI starter-kit "Payment Skill" (buyer side) — stateless variant.
//
// Turns a merchant's x402 PaymentRequirements into a payer-signed XRPL Payment blob:
// build (XRP drops or an RLUSD IOU amount), bind to the invoice (InvoiceID + memo),
// autofill against testnet, then sign within the wallet policy.
import { getClient } from "./xrpl.js";
import { X402_SOURCE_TAG } from "./config.js";
import { buildPaymentPayload, invoiceIdHash, invoiceMemo } from "./x402.js";
import { signWithinPolicy } from "./wallet.js";

function amountFor(requirements) {
  if (requirements.asset === "XRP") return requirements.amount; // drops string
  return {
    currency: requirements.asset,
    issuer: requirements.extra.issuer,
    value: requirements.amount,
  };
}

export async function preparePayment(wallet, requirements) {
  const client = await getClient();
  const invoiceId = requirements.extra.invoiceId;

  const tx = {
    TransactionType: "Payment",
    Account: wallet.address,
    Destination: requirements.payTo,
    Amount: amountFor(requirements),
    InvoiceID: invoiceIdHash(invoiceId),
    Memos: [invoiceMemo(invoiceId)],
    SourceTag: requirements.extra.sourceTag ?? X402_SOURCE_TAG,
  };

  const prepared = await client.autofill(tx);
  const { signedTxBlob, hash, note } = signWithinPolicy(wallet, prepared);
  return { payload: buildPaymentPayload(requirements, signedTxBlob), note, localHash: hash };
}
