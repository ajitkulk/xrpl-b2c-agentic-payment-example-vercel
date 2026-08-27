// Central configuration for the serverless XRPL x402 weather demo (testnet).

export const XRPL_WS = "wss://s.altnet.rippletest.net:51233";

// CAIP-2 network identifier used by x402. xrpl:1 = testnet.
export const X402_NETWORK = "xrpl:1";

// T54's public x402 facilitator for XRPL testnet (best-effort, no SLA).
export const FACILITATOR_URL =
  process.env.XRPL_FACILITATOR_URL || "https://xrpl-facilitator-testnet.t54.ai";

// RLUSD currency code (encoded to 40-char hex where the ledger needs it).
export const RLUSD_CURRENCY = "RLUSD";

// Ripple's official RLUSD testnet issuer — reference only. Its faucets are gated
// (GitHub OAuth / CAPTCHA), so this demo self-issues a same-code test token from its
// own issuer wallet instead.
export const OFFICIAL_RLUSD_ISSUER = "rQhWct2fv4Vc4KRjRgMrxa8xPN9Zx9iLKV";

// How much test RLUSD the demo issuer mints to the buyer agent on provisioning.
export const RLUSD_MINT_AMOUNT = "1000";

// The seller charges this per weather lookup.
export const PRICE = "0.1";

// x402 SourceTag T54 uses to attribute XRPL x402 flows.
export const X402_SOURCE_TAG = 804681468;

// Wallet-skill guardrail: never sign a payment larger than this per transaction.
export const MAX_SPEND_XRP = 1;
export const MAX_SPEND_DROPS = 1_000_000;
