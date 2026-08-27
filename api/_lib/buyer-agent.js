// The Buyer Agent — stateless/serverless variant.
//
// Given the client-held wallet state and a prompt, it runs the full x402 handshake
// against the seller (in-process on Vercel, since both live in one function) and pays
// autonomously with its Wallet + Payment skills. Every step is recorded for the UI.
import { FACILITATOR_URL, MAX_SPEND_XRP, PRICE } from "./config.js";
import { loadWallet } from "./wallet.js";
import { preparePayment } from "./payment.js";
import { buildChallenge, settleAndServe } from "./seller.js";
import { ensureRlusdFunded, rlusdBalance } from "./rlusd.js";

export function parseCity(prompt) {
  if (!prompt) return "";
  const m = prompt.match(/weather\s+(?:in|for|at|of)\s+(.+)/i);
  let city = (m ? m[1] : prompt).trim();
  return city.replace(/[?.!]+$/g, "").replace(/^["']|["']$/g, "").trim();
}

function stepper() {
  const steps = [];
  return {
    steps,
    add(actor, title, detail, status = "done") {
      steps.push({ n: steps.length + 1, actor, title, detail, status });
    },
  };
}

export async function runWeatherRequest({ state, prompt, city: cityArg, asset = "XRP" }) {
  const { steps, add } = stepper();
  const city = (cityArg || parseCity(prompt)).trim();

  const buyer = loadWallet(state?.buyer?.seed);
  const sellerAddress = state?.seller?.address;
  const issuerAddress = state?.issuer?.address;

  add("agent", "Prompt received", `Parsed city: "${city}" · paying in ${asset}`);
  if (!city) {
    add("agent", "Could not parse a city", 'Try e.g. "weather in Tokyo"', "error");
    return { ok: false, error: "no city in prompt", steps };
  }

  add(
    "wallet",
    "Wallet skill ready",
    `Agent wallet ${buyer.address} · auto-sign scope: Payment only, ≤ ${MAX_SPEND_XRP} XRP/tx (testnet)`,
  );

  if (asset === "RLUSD") {
    try {
      const issuer = loadWallet(state?.issuer?.seed);
      const { balance, minted } = await ensureRlusdFunded(buyer, issuer, Number(PRICE));
      add(
        "wallet",
        minted > 0 ? "Provisioned test RLUSD" : "RLUSD ready",
        minted > 0
          ? `Demo issuer minted ${minted} RLUSD to the agent (trust line set)`
          : `Agent holds ${balance} test RLUSD (trusts demo issuer)`,
      );
    } catch (err) {
      add("wallet", "RLUSD provisioning failed", String(err.message || err), "error");
      return { ok: false, error: `Could not provision test RLUSD: ${String(err.message || err)}`, steps };
    }
  }

  // --- 1. Seller issues the x402 challenge ---
  add("agent", "Requesting weather", `GET /weather?city=${encodeURIComponent(city)}&asset=${asset}`);
  const { requirements } = buildChallenge({ asset, city, sellerAddress, issuerAddress });
  const displayAmount =
    requirements.asset === "XRP"
      ? `${Number(requirements.amount) / 1_000_000} XRP`
      : `${requirements.amount} RLUSD`;
  add(
    "seller",
    "402 Payment Required (x402)",
    `Pay ${displayAmount} to ${requirements.payTo} · invoice ${requirements.extra.invoiceId.slice(0, 8)}… · facilitator ${FACILITATOR_URL}`,
  );

  // --- 2. Payment skill builds + Wallet skill signs within policy ---
  let prepared;
  try {
    add("payment", "Building payment", `${displayAmount} → seller, bound to invoice (InvoiceID + memo)`);
    prepared = await preparePayment(buyer, requirements);
    add("wallet", "Signed within policy", prepared.note);
  } catch (err) {
    add("wallet", "Payment blocked by wallet skill", String(err.message || err), "error");
    return { ok: false, error: String(err.message || err), steps };
  }

  // --- 3. Seller settles via the facilitator (direct fallback) + serves ---
  add("agent", "Sending payment", "Presenting PAYMENT-SIGNATURE to the seller");
  const result = await settleAndServe({
    payload: prepared.payload,
    asset,
    city,
    sellerAddress,
    issuerAddress,
  });

  if (!result.ok) {
    add("seller", "Payment not accepted", result.error, "error");
    return { ok: false, error: result.error, steps, settlement: result.settlement };
  }

  const s = result.settlement;
  if (s.via === "facilitator") {
    add("seller", "Settled via T54 facilitator", `x402 facilitator settled the payment · tx ${s.txHash}`);
  } else {
    const why = s.facilitatorReason ? `T54 facilitator declined (${s.facilitatorReason})` : "T54 facilitator unavailable";
    add("seller", "Settled on XRPL (facilitator fallback)", `${why} → submitted the payer-signed blob directly · tx ${s.txHash}`);
  }
  add("seller", "Weather delivered", result.weather.text);

  return {
    ok: true,
    city,
    asset,
    answer: result.weather.text,
    weather: result.weather,
    payment: result.payment,
    settlement: s,
    agentAddress: buyer.address,
    // The client appends this to its own (client-held) seller request log.
    sellerRequest: {
      id: requirements.extra.invoiceId,
      ts: new Date().toISOString(),
      city,
      asset,
      amount: requirements.amount,
      status: "paid",
      txHash: s.txHash,
      via: s.via,
      facilitatorReason: s.facilitatorReason,
      buyer: buyer.address,
    },
    steps,
  };
}
