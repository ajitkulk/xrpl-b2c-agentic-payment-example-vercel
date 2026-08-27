// The Express app served both by Vercel (api/index.js) and the local dev server
// (dev-api.js). Every route is a pure function over client-held state: the browser
// owns the wallet seeds + seller log and sends them in each request body.
import express from "express";
import cors from "cors";
import { FACILITATOR_URL, PRICE, MAX_SPEND_XRP, X402_NETWORK } from "./config.js";
import { getXrpBalance } from "./xrpl.js";
import { rlusdBalance } from "./rlusd.js";
import { getSupported } from "./facilitator.js";
import { provision } from "./provision.js";
import { runWeatherRequest } from "./buyer-agent.js";
import {
  HEADER_REQUIRED,
  HEADER_SIGNATURE,
  HEADER_RESPONSE,
  X402_VERSION,
  encodeHeader,
  decodeHeader,
} from "./x402.js";
import { buildChallenge, settleAndServe } from "./seller.js";

const app = express();
app.use(cors());
app.use(express.json({ limit: "1mb" }));

const wrap = (fn) => (req, res) =>
  Promise.resolve(fn(req, res)).catch((err) => {
    console.error("route error:", err);
    res.status(500).json({ error: String(err?.message || err) });
  });

// --- health / info -------------------------------------------------------
app.get("/api/health", (_req, res) => res.json({ ok: true }));

app.get(
  "/api/info",
  wrap(async (_req, res) => {
    const supported = await getSupported();
    res.json({
      network: "XRPL Testnet",
      facilitator: FACILITATOR_URL,
      facilitatorReachable: !!supported,
      price: PRICE,
      maxSpendXrp: MAX_SPEND_XRP,
      rlusd: { selfIssued: true },
    });
  }),
);

// --- provisioning: create/reload the three wallets + self-issued RLUSD ----
app.post(
  "/api/provision",
  wrap(async (req, res) => {
    const state = await provision(req.body?.state || {});
    res.json({ state });
  }),
);

// --- live balances (chain read; not persisted) ---------------------------
app.post(
  "/api/balances",
  wrap(async (req, res) => {
    const { buyer, seller, issuer } = req.body || {};
    const issuerAddr = issuer?.address || issuer;
    async function bal(addr) {
      if (!addr) return { xrp: 0, rlusd: 0 };
      const [xrp, rlusd] = await Promise.all([
        getXrpBalance(addr),
        issuerAddr ? rlusdBalance(addr, issuerAddr).catch(() => 0) : 0,
      ]);
      return { xrp, rlusd };
    }
    const [b, s] = await Promise.all([
      bal(buyer?.address || buyer),
      bal(seller?.address || seller),
    ]);
    res.json({ buyer: b, seller: s });
  }),
);

// --- buyer agent: run a full weather request (pays over x402) -------------
app.post(
  "/api/ask",
  wrap(async (req, res) => {
    const { state, prompt, city, asset } = req.body || {};
    if (!state?.buyer?.seed) return res.status(400).json({ ok: false, error: "not provisioned" });
    const result = await runWeatherRequest({ state, prompt, city, asset });
    res.json(result);
  }),
);

// --- the seller as a genuine x402 HTTP resource (stateless) ---------------
// Callable directly. The seller identity is supplied via query params (all public).
app.get(
  "/api/weather",
  wrap(async (req, res) => {
    const city = (req.query.city || "").trim();
    const asset = req.query.asset === "RLUSD" ? "RLUSD" : "XRP";
    const sellerAddress = req.query.payTo;
    const issuerAddress = req.query.issuer;
    if (!city || !sellerAddress) return res.status(400).json({ error: "missing ?city= or ?payTo=" });

    const signatureHeader = req.get(HEADER_SIGNATURE);
    if (!signatureHeader) {
      const { requirements } = buildChallenge({ asset, city, sellerAddress, issuerAddress });
      res.set(HEADER_REQUIRED, encodeHeader(requirements));
      return res.status(402).json({ x402Version: X402_VERSION, error: "payment required", accepts: [requirements] });
    }

    let payload;
    try {
      payload = decodeHeader(signatureHeader);
    } catch {
      return res.status(400).json({ error: "malformed PAYMENT-SIGNATURE header" });
    }
    const result = await settleAndServe({ payload, asset, city, sellerAddress, issuerAddress });
    if (!result.ok) return res.status(result.status).json({ error: result.error, ...result });
    res.set(HEADER_RESPONSE, encodeHeader(result.settlement));
    return res.status(200).json({ city, weather: result.weather, payment: result.payment });
  }),
);

export default app;
