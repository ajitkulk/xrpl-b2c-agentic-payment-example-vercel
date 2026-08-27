// One-time provisioning of the demo's three wallets. Idempotent: pass existing seeds
// (from client state) to reload, or omit to mint fresh funded wallets. Sets up the
// self-issued RLUSD (DefaultRipple + trust lines + an initial mint to the buyer) so
// both XRP and RLUSD work out of the box.
import { PRICE } from "./config.js";
import { fundOrLoadWallet } from "./xrpl.js";
import { setupIssuer, ensureRlusdTrustLine, ensureRlusdFunded } from "./rlusd.js";

export async function provision(state = {}) {
  // Fund/reload all three wallets (parallel to stay within the function time budget).
  const [buyer, seller, issuer] = await Promise.all([
    fundOrLoadWallet(state?.buyer?.seed),
    fundOrLoadWallet(state?.seller?.seed),
    fundOrLoadWallet(state?.issuer?.seed),
  ]);

  // Self-issued RLUSD setup.
  await setupIssuer(issuer);
  await ensureRlusdTrustLine(seller, issuer.address);
  const mint = await ensureRlusdFunded(buyer, issuer, Number(PRICE));

  return {
    buyer: { seed: buyer.seed, address: buyer.address },
    seller: { seed: seller.seed, address: seller.address },
    issuer: { seed: issuer.seed, address: issuer.address },
    sellerRequests: state?.sellerRequests ?? [],
    provisioned: true,
    minted: mint.minted,
  };
}
