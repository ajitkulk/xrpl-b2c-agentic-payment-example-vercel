# Agentic Weather — x402 on XRPL (Vercel, serverless)

A **serverless, Vercel-native** build of the [agentic weather x402 demo](https://github.com/ajitkulk/xrpl-b2c-agentic-payment-example):
a buyer's AI agent pays a seller's weather API per request over the **x402** protocol on
**XRPL Testnet**, settling through **T54's x402 facilitator**.

This variant exists because the original Express backend can't run as-is on Vercel: it
persisted `state.json` to disk and held a long-lived XRPL WebSocket — both impossible on
serverless (read-only ephemeral FS, no long-running process).

## What's different from the original

- **Client-held state.** The browser is the source of truth: the buyer / seller / RLUSD-issuer
  wallet seeds and the seller's request log live in `localStorage` and are sent in the body of
  every request. Each `/api` route is a pure function — no server disk.
- **Express-as-one-function.** All routes live in `api/_lib/app.js`, exported by `api/index.js`.
  `vercel.json` rewrites `/api/(.*)` → `/api/index` and sets `maxDuration: 60` (faucet-funding
  three wallets + issuing RLUSD via `submitAndWait` exceeds the default).
- **In-process x402.** On Vercel the buyer agent and seller share one function, so the agent runs
  the x402 handshake against the seller in-process. The seller is also exposed as a genuine HTTP
  x402 resource at `GET /api/weather` (returns `402` + `PAYMENT-REQUIRED`, verifies + settles).
- **`dev-api.js`** at the project root runs the same Express app on `:4000` for local dev; Vite
  proxies `/api` → `:4000`. Single root `package.json`; Vite is auto-detected by Vercel.

Everything else matches the original: wallet skill (≤ 1 XRP/tx auto-sign cap), payment skill,
0.1 XRP or 0.1 self-issued test RLUSD, invoice-bound payments, T54 facilitator with a direct
on-ledger fallback + authoritative on-ledger re-verification, weather from Open-Meteo.

## Run locally

```bash
npm install
```

```bash
npm run dev:api     # Express app on :4000
```

```bash
npm run dev         # Vite on :5173 (proxies /api → :4000)
```

Open http://localhost:5173 and click **Provision wallets** once (faucet-funds the three wallets
and mints test RLUSD to the agent; ~30s). State is kept in your browser — use **reset wallets**
in the footer to start over.

## Deploy to Vercel

Import the repo; Vercel auto-detects Vite + the `api/` function. No env vars required.

> **Deploy gotcha (baked in):** a committed `package-lock.json` pins xrpl's transitive crypto
> deps to their dual-CJS versions (`@scure/base` 1.2.6, `@noble/hashes` 1.8.0, `@noble/curves`
> 1.9.7, `@scure/bip32` 1.7.0, `@scure/bip39` 1.6.0) and `vercel.json` uses `npm ci`. Without
> this, a fresh install pulls ESM-only versions that xrpl's CJS internals can't `require()` in
> Vercel's bundle → `FUNCTION_INVOCATION_FAILED` on every route.

## Stack

XRPL Testnet · xrpl.js · x402 (v2 "exact" scheme) · T54 facilitator · Express (serverless) ·
React + Vite · Open-Meteo · Vercel.

> Demo only — testnet wallet seeds are stored in the browser's localStorage for convenience.
> Not for production.
