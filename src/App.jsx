import React, { useEffect, useRef, useState } from "react";
import { api } from "./api.js";
import { useLocalState } from "./useLocalState.js";
import BuyerPanel from "./BuyerPanel.jsx";
import SellerPanel from "./SellerPanel.jsx";

export default function App() {
  const { state, setState, reset, stateRef } = useLocalState();
  const [info, setInfo] = useState(null);
  const [balances, setBalances] = useState({ buyer: { xrp: 0, rlusd: 0 }, seller: { xrp: 0, rlusd: 0 } });
  const [provisioning, setProvisioning] = useState(false);
  const [error, setError] = useState(null);
  const pollRef = useRef(null);

  useEffect(() => {
    api.info().then(setInfo).catch(() => {});
  }, []);

  async function refreshBalances() {
    const s = stateRef.current;
    if (!s.provisioned) return;
    try {
      setBalances(await api.balances({ buyer: s.buyer, seller: s.seller, issuer: s.issuer }));
    } catch {
      /* transient */
    }
  }

  useEffect(() => {
    if (!state.provisioned) return;
    refreshBalances();
    pollRef.current = setInterval(refreshBalances, 4000);
    return () => clearInterval(pollRef.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.provisioned]);

  async function provision() {
    setProvisioning(true);
    setError(null);
    try {
      const { state: next, error: e } = await api.provision(stateRef.current);
      if (e) throw new Error(e);
      setState(next);
    } catch (err) {
      setError(String(err.message || err));
    } finally {
      setProvisioning(false);
    }
  }

  function addSellerRequest(req) {
    setState((prev) => ({ ...prev, sellerRequests: [req, ...(prev.sellerRequests || [])].slice(0, 50) }));
  }
  function clearLog() {
    setState((prev) => ({ ...prev, sellerRequests: [] }));
  }

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <span className="dot" />
          B2B Agentic Treasury — Weather-as-a-Service
        </div>
        <div className="meta">
          {info && (
            <>
              <span className="tag">{info.network}</span>
              <span className="tag">x402</span>
              <span className="tag">serverless · Vercel</span>
              <span className={`tag ${info.facilitatorReachable ? "ok" : "warn"}`}>
                T54 facilitator {info.facilitatorReachable ? "online" : "best-effort"}
              </span>
              <span className="tag">{info.price} per lookup</span>
            </>
          )}
        </div>
      </header>

      {!state.provisioned ? (
        <div className="provision">
          <h2>Provision testnet wallets</h2>
          <p>
            This serverless demo keeps all state in your browser. Click below to faucet-fund a
            buyer agent wallet, a seller wallet, and a demo RLUSD issuer (which mints test RLUSD to
            the agent). Seeds are stored only in your browser's localStorage.
          </p>
          <button className="primary" onClick={provision} disabled={provisioning}>
            {provisioning ? "Provisioning on XRPL testnet… (~30s)" : "Provision wallets"}
          </button>
          {error && <div className="prov-error">{error}</div>}
        </div>
      ) : (
        <main className="columns">
          <BuyerPanel
            state={state}
            balances={balances.buyer}
            policyMax={info?.maxSpendXrp ?? 1}
            onResult={(req) => {
              if (req) addSellerRequest(req);
              refreshBalances();
            }}
          />
          <SellerPanel
            address={state.seller?.address}
            balance={balances.seller}
            requests={state.sellerRequests}
            onClear={clearLog}
          />
        </main>
      )}

      <footer className="footnote">
        Buyer agent uses the XRPL AI starter-kit <b>wallet skill</b> (≤ {info?.maxSpendXrp ?? 1}{" "}
        XRP/tx cap) and <b>payment skill</b>. Payment settles over the <b>x402</b> protocol via
        T54's facilitator on XRPL Testnet. Weather from Open-Meteo. RLUSD is a self-issued test
        token. Serverless (Vercel) with client-held state.{" "}
        {state.provisioned && (
          <a className="reset-link" onClick={reset}>
            reset wallets
          </a>
        )}
      </footer>
    </div>
  );
}
