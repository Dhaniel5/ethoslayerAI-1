# "Your assets" — tokens, balances and dollar value

The Wallet screen shows, for the connected wallet (Phantom, Solflare or the email wallet): SOL and every
token it holds, each with its balance and value in US dollars, plus a total at the top.

## How it works
One request to Helius (`getAssetsByOwner` with `showFungible` and `showNativeBalance`) returns SOL, all
SPL / Token-2022 tokens, their names and logos, and a price in USDC (treated as dollars). If Helius is not
available the card falls back to plain Solana RPC: balances only, no names or prices (mainnet USDC/USDT are
labelled and valued at $1).

## Limits (please read)
- **Prices exist on mainnet only, and only for roughly the top 10,000 tokens by trading volume.** Smaller
  tokens are listed under "other tokens without a price" and are **not** counted in the total.
- **Prices can be up to 10 minutes old** (Helius caches them).
- **Devnet has no market**: the Devnet view shows balances only, and the total shows "—".
- The Mainnet / Devnet buttons only change what is *shown*. Escrows still run on the app's own network.
  The same wallet address exists on both, so you can view real holdings without switching the app.
- NFTs are not shown.
- **API key exposure:** the card calls Helius straight from the app, using the same key that is already in the
  public repo's `.env`. Before real users, restrict that key in the Helius dashboard (allowed domains) or move
  the call behind a server function. Anyone can currently copy the key and use up its quota.
- To hide the card entirely: `VITE_PORTFOLIO=false` and rebuild.
- Not yet verified against the live Helius service: tests use sample data shaped like Helius's documented
  responses. The first phone test is the real check.

## Try it on a phone
Connect a wallet that holds real tokens (for example your Phantom), open **Wallet**, tap **Mainnet**.
You should see SOL and your tokens with prices and a total. Tap **Devnet** to see the test tokens.
