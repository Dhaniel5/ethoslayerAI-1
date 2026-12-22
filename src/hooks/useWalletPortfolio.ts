import { useCallback, useEffect, useRef, useState } from "react";
import { SOLANA_RPC_URL } from "@/lib/solanaConfig";
import { fetchPortfolio, type Network, type Portfolio } from "@/lib/portfolio";

const REFRESH_MS = 60_000; // Helius prices are cached ~10 min anyway; no point polling faster

/** Loads (and refreshes every minute) the tokens, balances and dollar values of a wallet on one network. */
export function useWalletPortfolio(owner: string | null, network: Network) {
  const [data, setData] = useState<Portfolio | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = useRef(0); // ignore answers that arrive after the wallet or network changed

  const load = useCallback(async (signal?: AbortSignal) => {
    if (!owner) return;
    const id = ++run.current;
    setLoading(true);
    try {
      const p = await fetchPortfolio(owner, network, SOLANA_RPC_URL, signal);
      if (id !== run.current) return;
      setData(p);
      setError(null);
    } catch (e) {
      if (signal?.aborted || id !== run.current) return;
      setError(e instanceof Error ? e.message : "Couldn't load your assets.");
    } finally {
      if (id === run.current) setLoading(false);
    }
  }, [owner, network]);

  useEffect(() => {
    setData(null);
    setError(null);
    if (!owner) return;
    const ac = new AbortController();
    load(ac.signal);
    const timer = setInterval(() => load(), REFRESH_MS);
    return () => {
      ac.abort();
      clearInterval(timer);
    };
  }, [owner, network, load]);

  return { data, loading, error, refresh: () => load() };
}
