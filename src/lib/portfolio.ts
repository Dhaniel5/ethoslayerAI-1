/**
 * Wallet portfolio: every token a wallet holds, with balances and dollar values.
 *
 * Primary source: Helius "DAS" getAssetsByOwner (showFungible + showNativeBalance) which returns SOL, all
 * SPL/Token-2022 tokens, names, logos and a price in USDC in ONE call. Prices exist only for roughly the top
 * 10,000 tokens by trading volume, are cached up to ~10 minutes, and exist on MAINNET only. Anything without
 * a price is listed with its balance and is NOT counted in the total.
 *
 * Fallback (no Helius / DAS error): plain Solana RPC. Balances only, no names or prices, except that known
 * stablecoin mints are labelled.
 */
import { LAMPORTS_PER_SOL } from "@solana/web3.js";

export type Network = "mainnet-beta" | "devnet";

export interface TokenHolding {
  mint: string;
  symbol: string;
  name: string;
  image?: string;
  amount: number; // human units (already divided by 10^decimals)
  decimals: number;
  priceUsd?: number;
  valueUsd?: number;
}
export interface Portfolio {
  network: Network;
  sol: { amount: number; priceUsd?: number; valueUsd?: number };
  tokens: TokenHolding[]; // priced first (by value), then unpriced (by amount); zero balances removed
  totalUsd: number; // SOL + priced tokens only
  pricedCount: number;
  unpricedCount: number;
  source: "helius" | "rpc";
}

// Known stablecoins (used for labels in the RPC fallback only).
export const KNOWN_MINTS: Record<string, { symbol: string; name: string; pegged?: boolean; network: Network }> = {
  EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v: { symbol: "USDC", name: "USD Coin", pegged: true, network: "mainnet-beta" },
  Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB: { symbol: "USDT", name: "Tether USD", pegged: true, network: "mainnet-beta" },
  "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU": { symbol: "USDC", name: "USD Coin (devnet test)", network: "devnet" },
};

/** Derives the RPC URL for a network. Helius URLs keep their API key and just swap devnet/mainnet. */
export function rpcUrlFor(network: Network, baseUrl: string): { url: string; helius: boolean } {
  try {
    const u = new URL(baseUrl);
    if (u.hostname.endsWith("helius-rpc.com")) {
      u.hostname = `${network === "devnet" ? "devnet" : "mainnet"}.helius-rpc.com`;
      return { url: u.toString(), helius: true };
    }
  } catch {
    /* fall through */
  }
  return network === "devnet" ? { url: baseUrl, helius: false } : { url: "https://api.mainnet-beta.solana.com", helius: false };
}

// ---------------------------------------------------------------- Helius DAS parsing
interface DasAsset {
  id: string;
  interface?: string;
  burnt?: boolean;
  content?: { metadata?: { name?: string; symbol?: string }; links?: { image?: string } };
  token_info?: {
    balance?: number | string;
    decimals?: number;
    symbol?: string;
    price_info?: { price_per_token?: number; total_price?: number; currency?: string };
  };
}
interface DasResult {
  items?: DasAsset[];
  nativeBalance?: { lamports?: number; price_per_sol?: number; total_price?: number };
}

const num = (v: unknown): number | undefined => {
  const n = typeof v === "string" ? Number(v) : (v as number);
  return typeof n === "number" && Number.isFinite(n) ? n : undefined;
};

export function parseAssetsResponse(result: DasResult, network: Network): Portfolio {
  const lamports = num(result.nativeBalance?.lamports) ?? 0;
  const solAmount = lamports / LAMPORTS_PER_SOL;
  const solPrice = num(result.nativeBalance?.price_per_sol);
  const solValue = num(result.nativeBalance?.total_price) ?? (solPrice !== undefined ? solAmount * solPrice : undefined);

  const tokens: TokenHolding[] = [];
  for (const a of result.items ?? []) {
    if (a.burnt || !a.token_info) continue;
    if (a.interface && a.interface !== "FungibleToken" && a.interface !== "FungibleAsset") continue; // skip NFTs
    const decimals = num(a.token_info.decimals) ?? 0;
    const raw = num(a.token_info.balance) ?? 0;
    const amount = raw / 10 ** decimals;
    if (!(amount > 0)) continue;
    const pi = a.token_info.price_info;
    const priceUsd = num(pi?.price_per_token);
    const valueUsd = num(pi?.total_price) ?? (priceUsd !== undefined ? amount * priceUsd : undefined);
    const symbol = a.token_info.symbol || a.content?.metadata?.symbol || shortMint(a.id);
    tokens.push({
      mint: a.id,
      symbol,
      name: a.content?.metadata?.name || symbol,
      image: a.content?.links?.image,
      amount,
      decimals,
      priceUsd,
      valueUsd,
    });
  }
  return finish(network, { amount: solAmount, priceUsd: solPrice, valueUsd: solValue }, tokens, "helius");
}

function finish(network: Network, solIn: Portfolio["sol"], tokensIn: TokenHolding[], source: Portfolio["source"]): Portfolio {
  // Test networks have no market. Helius can still attach a MAINNET price to devnet SOL, so on devnet we
  // discard every price and show balances only.
  const sol = network === "devnet" ? { amount: solIn.amount } : solIn;
  const tokens = network === "devnet" ? tokensIn.map((t) => ({ ...t, priceUsd: undefined, valueUsd: undefined })) : tokensIn;
  const priced = tokens.filter((t) => t.valueUsd !== undefined).sort((a, b) => b.valueUsd! - a.valueUsd!);
  const unpriced = tokens.filter((t) => t.valueUsd === undefined).sort((a, b) => b.amount - a.amount);
  const totalUsd = (sol.valueUsd ?? 0) + priced.reduce((s, t) => s + (t.valueUsd ?? 0), 0);
  return {
    network,
    sol,
    tokens: [...priced, ...unpriced],
    totalUsd,
    pricedCount: priced.length + (sol.valueUsd !== undefined ? 1 : 0),
    unpricedCount: unpriced.length,
    source,
  };
}

// ---------------------------------------------------------------- RPC fallback parsing
interface ParsedTokenAccounts {
  value?: { account?: { data?: { parsed?: { info?: { mint?: string; tokenAmount?: { uiAmount?: number | null; decimals?: number } } } } } }[];
}
export function parseRpcBalances(lamports: number, accounts: ParsedTokenAccounts[], network: Network): Portfolio {
  const byMint = new Map<string, TokenHolding>();
  for (const group of accounts) {
    for (const v of group.value ?? []) {
      const info = v.account?.data?.parsed?.info;
      const amount = info?.tokenAmount?.uiAmount ?? 0;
      if (!info?.mint || !(amount > 0)) continue;
      const known = KNOWN_MINTS[info.mint];
      const prev = byMint.get(info.mint);
      byMint.set(info.mint, {
        mint: info.mint,
        symbol: known?.symbol ?? shortMint(info.mint),
        name: known?.name ?? shortMint(info.mint),
        amount: (prev?.amount ?? 0) + amount,
        decimals: info.tokenAmount?.decimals ?? 0,
        // only label a stablecoin as worth $1 on the network where it is the real thing
        priceUsd: known?.pegged && known.network === network ? 1 : undefined,
      });
    }
  }
  const tokens = [...byMint.values()].map((t) => ({ ...t, valueUsd: t.priceUsd !== undefined ? t.amount * t.priceUsd : undefined }));
  return finish(network, { amount: lamports / LAMPORTS_PER_SOL }, tokens, "rpc");
}

// ---------------------------------------------------------------- fetching
async function rpc<T>(url: string, method: string, params: unknown, signal?: AbortSignal): Promise<T> {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: "portfolio", method, params }),
    signal,
  });
  if (!res.ok) throw new Error(`RPC ${method} failed (HTTP ${res.status})`);
  const json = await res.json();
  if (json.error) throw new Error(json.error.message ?? `RPC ${method} error`);
  return json.result as T;
}

const TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
const TOKEN_2022_PROGRAM = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";

export async function fetchPortfolio(owner: string, network: Network, baseRpcUrl: string, signal?: AbortSignal): Promise<Portfolio> {
  const { url, helius } = rpcUrlFor(network, baseRpcUrl);
  if (helius) {
    try {
      const items: DasAsset[] = [];
      let nativeBalance: DasResult["nativeBalance"];
      for (let page = 1; page <= 5; page++) {
        const r = await rpc<DasResult>(url, "getAssetsByOwner", {
          ownerAddress: owner,
          page,
          limit: 1000,
          options: { showFungible: true, showNativeBalance: true },
        }, signal);
        items.push(...(r.items ?? []));
        nativeBalance = nativeBalance ?? r.nativeBalance;
        if ((r.items?.length ?? 0) < 1000) break;
      }
      return parseAssetsResponse({ items, nativeBalance }, network);
    } catch (e) {
      if (signal?.aborted) throw e;
      console.warn("[portfolio] Helius lookup failed, falling back to plain RPC (balances only):", e);
    }
  }
  const [bal, a, b] = await Promise.all([
    rpc<{ value: number }>(url, "getBalance", [owner, { commitment: "confirmed" }], signal),
    rpc<ParsedTokenAccounts>(url, "getTokenAccountsByOwner", [owner, { programId: TOKEN_PROGRAM }, { encoding: "jsonParsed" }], signal),
    rpc<ParsedTokenAccounts>(url, "getTokenAccountsByOwner", [owner, { programId: TOKEN_2022_PROGRAM }, { encoding: "jsonParsed" }], signal).catch(() => ({ value: [] })),
  ]);
  return parseRpcBalances(bal.value, [a, b], network);
}

// ---------------------------------------------------------------- formatting
export function shortMint(m: string): string {
  return m.length > 10 ? `${m.slice(0, 4)}…${m.slice(-4)}` : m;
}
export function formatUsd(n: number): string {
  if (n === 0) return "$0.00";
  if (n > 0 && n < 0.01) return "<$0.01";
  return n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 2 });
}
export function formatAmount(n: number): string {
  if (n >= 1000) return n.toLocaleString("en-US", { maximumFractionDigits: 2 });
  if (n >= 1) return n.toLocaleString("en-US", { maximumFractionDigits: 4 });
  return n.toLocaleString("en-US", { maximumSignificantDigits: 4 });
}
