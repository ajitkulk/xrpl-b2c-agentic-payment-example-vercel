// Self-issued test RLUSD — stateless/serverless variant.
//
// The demo runs its own issuer wallet (seed held client-side) and mints a token using
// the same "RLUSD" currency code. It is NOT Ripple's official RLUSD — just a same-code
// stand-in the demo fully controls, because the official testnet faucets are gated
// (GitHub OAuth / CAPTCHA) and can't be automated.
import { RLUSD_MINT_AMOUNT } from "./config.js";
import { enableDefaultRipple, ensureTrustLine, mintIou, getIouBalance, RLUSD_HEX } from "./xrpl.js";

/** Turn a wallet into a working RLUSD issuer (DefaultRipple on). */
export async function setupIssuer(issuerWallet) {
  await enableDefaultRipple(issuerWallet);
  return issuerWallet.address;
}

export function rlusdBalance(address, issuerAddress) {
  return getIouBalance(address, issuerAddress, RLUSD_HEX);
}

/** A holder must trust the issuer to hold the token. Idempotent. */
export function ensureRlusdTrustLine(holderWallet, issuerAddress) {
  return ensureTrustLine(holderWallet, RLUSD_HEX, issuerAddress);
}

/**
 * Ensure `holderWallet` holds at least `min` test RLUSD: set the trust line and mint
 * from `issuerWallet` if short. Returns { balance, minted }.
 */
export async function ensureRlusdFunded(holderWallet, issuerWallet, min = 1) {
  const balance = await rlusdBalance(holderWallet.address, issuerWallet.address).catch(() => 0);
  if (balance >= min) return { balance, minted: 0 };
  await ensureRlusdTrustLine(holderWallet, issuerWallet.address);
  await mintIou(issuerWallet, holderWallet.address, RLUSD_HEX, RLUSD_MINT_AMOUNT);
  return { balance: Number(RLUSD_MINT_AMOUNT), minted: Number(RLUSD_MINT_AMOUNT) };
}
