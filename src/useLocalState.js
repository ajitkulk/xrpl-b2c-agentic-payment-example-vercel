import { useCallback, useEffect, useRef, useState } from "react";

const KEY = "xrpl-x402-weather:state";

const EMPTY = { provisioned: false, buyer: null, seller: null, issuer: null, sellerRequests: [] };

/** Persist the client-held demo state (wallet seeds + seller log) in localStorage. */
export function useLocalState() {
  const [state, setStateRaw] = useState(() => {
    try {
      const raw = localStorage.getItem(KEY);
      return raw ? { ...EMPTY, ...JSON.parse(raw) } : EMPTY;
    } catch {
      return EMPTY;
    }
  });

  const stateRef = useRef(state);
  stateRef.current = state;

  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch {
      /* ignore quota errors */
    }
  }, [state]);

  // Functional setter that always sees the latest state.
  const setState = useCallback((patchOrFn) => {
    setStateRaw((prev) => (typeof patchOrFn === "function" ? patchOrFn(prev) : { ...prev, ...patchOrFn }));
  }, []);

  const reset = useCallback(() => setStateRaw(EMPTY), []);

  return { state, setState, reset, stateRef };
}
