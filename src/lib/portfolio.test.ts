// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { fetchPortfolio, formatAmount, formatUsd, parseAssetsResponse, parseRpcBalances, rpcUrlFor } from "./portfolio";

const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const BONK = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";
const fungible = (id: string, o: Record<string, unknown>) => ({ id, interface: "FungibleToken", ...o });

// Shaped like Helius getAssetsByOwner (showFungible + showNativeBalance) responses.
const das = {
  nativeBalance: { lamports: 2_000_000_000, price_per_sol: 150, total_price: 300 },
  items: [
    fungible(USDC, { content: { metadata: { name: "USD Coin", symbol: "USDC" }, links: { image: "https://x/usdc.png" } },
      token_info: { balance: 100_000_000, decimals: 6, symbol: "USDC", price_info: { price_per_token: 1, total_price: 100, currency: "USDC" } } }),
    fungible(BONK, { content: { metadata: { name: "Bonk", symbol: "Bonk" } },
      token_info: { balance: 500_000_000_000, decimals: 5, symbol: "Bonk", price_info: { price_per_token: 0.0000198, total_price: 99, currency: "USDC" } } }),
    fungible("JunkMint1111111111111111111111111111111111", { token_info: { balance: 42_000_000, decimals: 6 } }), // no price, no metadata
    fungible("ZeroMint11111111111111111111111111111111111", { token_info: { balance: 0, decimals: 6 } }), // empty balance
    { id: "NftMint", interface: "V1_NFT", content: { metadata: { name: "Some NFT" } } }, // not a token
    fungible("BurntMint", { burnt: true, token_info: { balance: 5, decimals: 0 } }),
  ],
};

describe("parseAssetsResponse", () => {
  const p = parseAssetsResponse(das, "mainnet-beta");

  it("totals SOL plus priced tokens, in dollars", () => {
    expect(p.sol).toMatchObject({ amount: 2, priceUsd: 150, valueUsd: 300 });
    expect(p.totalUsd).toBeCloseTo(499, 6); // 300 SOL + 100 USDC + 99 BONK
    expect(p.pricedCount).toBe(3); // SOL + USDC + BONK
  });

  it("converts raw balances using decimals", () => {
    expect(p.tokens.find((t) => t.mint === USDC)?.amount).toBe(100);
    expect(p.tokens.find((t) => t.mint === BONK)?.amount).toBe(5_000_000);
  });

  it("drops NFTs, burnt assets and empty balances", () => {
    const ids = p.tokens.map((t) => t.mint);
    expect(ids).not.toContain("NftMint");
    expect(ids).not.toContain("BurntMint");
    expect(ids.some((i) => i.startsWith("ZeroMint"))).toBe(false);
  });

  it("lists priced tokens first (largest value first) and unpriced ones last, excluded from the total", () => {
    expect(p.tokens.slice(0, 2).map((t) => t.symbol)).toEqual(["USDC", "Bonk"]); // $100 before $99
    expect(p.tokens[2].mint).toMatch(/^JunkMint/);
    expect(p.tokens[2].valueUsd).toBeUndefined();
    expect(p.unpricedCount).toBe(1);
    expect(p.totalUsd).toBeCloseTo(499, 6); // the unpriced token adds nothing
  });

  it("computes a value from price when total_price is missing", () => {
    const r = parseAssetsResponse({ items: [fungible("M", { token_info: { balance: 3_000_000, decimals: 6, price_info: { price_per_token: 2 } } })] }, "mainnet-beta");
    expect(r.tokens[0].valueUsd).toBe(6);
  });

  it("handles an empty wallet", () => {
    const r = parseAssetsResponse({}, "devnet");
    expect(r).toMatchObject({ totalUsd: 0, tokens: [], pricedCount: 0, unpricedCount: 0 });
  });
});

describe("devnet never shows dollar values (seen on a real phone: devnet SOL was priced)", () => {
  it("discards prices even when the service sends them", () => {
    const p = parseAssetsResponse(das, "devnet");
    expect(p.sol).toEqual({ amount: 2 }); // the 150 USD/SOL price and 300 USD value are gone
    expect(p.tokens.every((t) => t.valueUsd === undefined && t.priceUsd === undefined)).toBe(true);
    expect(p.totalUsd).toBe(0);
    expect(p.pricedCount).toBe(0);
    expect(p.unpricedCount).toBe(3); // USDC, BONK and the junk token are all just balances now
    expect(p.tokens.find((t) => t.mint === USDC)?.amount).toBe(100); // balances are kept
  });
});

describe("parseRpcBalances (fallback: balances only)", () => {
  const acct = (mint: string, ui: number) => ({ account: { data: { parsed: { info: { mint, tokenAmount: { uiAmount: ui, decimals: 6 } } } } } });
  it("labels mainnet USDC and values it at $1, and merges duplicate accounts", () => {
    const r = parseRpcBalances(1_000_000_000, [{ value: [acct(USDC, 10), acct(USDC, 5)] }], "mainnet-beta");
    expect(r.tokens).toHaveLength(1);
    expect(r.tokens[0]).toMatchObject({ symbol: "USDC", amount: 15, valueUsd: 15 });
    expect(r.totalUsd).toBe(15); // SOL has no price in fallback mode
  });
  it("never gives devnet test USDC a dollar value", () => {
    const r = parseRpcBalances(0, [{ value: [acct("4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU", 20)] }], "devnet");
    expect(r.tokens[0]).toMatchObject({ symbol: "USDC", amount: 20 });
    expect(r.tokens[0].valueUsd).toBeUndefined();
    expect(r.totalUsd).toBe(0);
  });
});

describe("rpcUrlFor", () => {
  it("keeps the Helius key and swaps the network", () => {
    expect(rpcUrlFor("mainnet-beta", "https://devnet.helius-rpc.com/?api-key=K")).toEqual({ url: "https://mainnet.helius-rpc.com/?api-key=K", helius: true });
    expect(rpcUrlFor("devnet", "https://mainnet.helius-rpc.com/?api-key=K").url).toBe("https://devnet.helius-rpc.com/?api-key=K");
  });
  it("uses the public mainnet RPC (no prices) for non-Helius providers", () => {
    expect(rpcUrlFor("mainnet-beta", "https://api.devnet.solana.com")).toEqual({ url: "https://api.mainnet-beta.solana.com", helius: false });
    expect(rpcUrlFor("devnet", "https://api.devnet.solana.com").url).toBe("https://api.devnet.solana.com");
  });
});

describe("fetchPortfolio", () => {
  afterEach(() => vi.unstubAllGlobals());
  const reply = (result: unknown) => ({ ok: true, status: 200, json: async () => ({ result }) });

  it("asks Helius for fungible tokens + native balance on the right network", async () => {
    const calls: { url: string; body: any }[] = [];
    vi.stubGlobal("fetch", async (url: string, init: any) => { calls.push({ url, body: JSON.parse(init.body) }); return reply(das); });
    const p = await fetchPortfolio("Owner111", "mainnet-beta", "https://devnet.helius-rpc.com/?api-key=K");
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe("https://mainnet.helius-rpc.com/?api-key=K");
    expect(calls[0].body.method).toBe("getAssetsByOwner");
    expect(calls[0].body.params.options).toEqual({ showFungible: true, showNativeBalance: true });
    expect(p.source).toBe("helius");
    expect(p.totalUsd).toBeCloseTo(499, 6);
  });

  it("falls back to plain RPC balances if the Helius call fails", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    vi.stubGlobal("fetch", async (_u: string, init: any) => {
      const { method } = JSON.parse(init.body);
      if (method === "getAssetsByOwner") return { ok: false, status: 500, json: async () => ({}) };
      if (method === "getBalance") return reply({ value: 3_000_000_000 });
      return reply({ value: [] });
    });
    const p = await fetchPortfolio("Owner111", "mainnet-beta", "https://devnet.helius-rpc.com/?api-key=K");
    expect(p.source).toBe("rpc");
    expect(p.sol.amount).toBe(3);
  });
});

describe("formatting", () => {
  it("formats dollars and amounts sensibly", () => {
    expect(formatUsd(1234.5)).toBe("$1,234.50");
    expect(formatUsd(0)).toBe("$0.00");
    expect(formatUsd(0.004)).toBe("<$0.01");
    expect(formatAmount(5_000_000)).toBe("5,000,000");
    expect(formatAmount(0.00012345)).toBe("0.0001235");
  });
});
