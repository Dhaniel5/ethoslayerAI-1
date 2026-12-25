import { useState } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { ChevronDown, ChevronUp, Loader2, RefreshCw } from "lucide-react";
import { SOLANA_CLUSTER } from "@/lib/solanaConfig";
import { formatAmount, formatUsd, type Network, type TokenHolding } from "@/lib/portfolio";
import { useWalletPortfolio } from "@/hooks/useWalletPortfolio";

function TokenIcon({ image, symbol }: { image?: string; symbol: string }) {
  const [broken, setBroken] = useState(false);
  if (image && !broken) {
    return <img src={image} alt="" loading="lazy" onError={() => setBroken(true)} className="h-9 w-9 rounded-full bg-muted object-cover shrink-0" />;
  }
  return (
    <div className="h-9 w-9 rounded-full bg-primary/15 text-primary flex items-center justify-center text-xs font-semibold shrink-0">
      {symbol.slice(0, 1).toUpperCase()}
    </div>
  );
}

function Row({ icon, symbol, name, amount, valueUsd, note }: { icon?: string; symbol: string; name: string; amount: number; valueUsd?: number; note?: string }) {
  return (
    <div className="flex items-center gap-3 py-2.5">
      <TokenIcon image={icon} symbol={symbol} />
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium text-foreground truncate">{symbol}</p>
        <p className="text-xs text-muted-foreground truncate">{name}</p>
      </div>
      <div className="text-right">
        <p className="text-sm font-medium text-foreground">{valueUsd !== undefined ? formatUsd(valueUsd) : "—"}</p>
        <p className="text-xs text-muted-foreground">{formatAmount(amount)}{note ? ` · ${note}` : ""}</p>
      </div>
    </div>
  );
}

/** "Your assets": SOL and every token in the connected wallet, with a total in dollars. */
export default function PortfolioCard() {
  const { publicKey } = useWallet();
  const owner = publicKey?.toBase58() ?? null;
  const [network, setNetwork] = useState<Network>(SOLANA_CLUSTER === "mainnet-beta" ? "mainnet-beta" : "devnet");
  const [showOthers, setShowOthers] = useState(false);
  const { data: latest, loading, error, refresh } = useWalletPortfolio(owner, network);
  const data = latest && latest.network === network ? latest : null; // never show the other network's numbers
  if (!owner) return null;

  const priced = data?.tokens.filter((t) => t.valueUsd !== undefined) ?? [];
  const others: TokenHolding[] = data?.tokens.filter((t) => t.valueUsd === undefined) ?? [];
  const isMainnet = network === "mainnet-beta";

  return (
    <div className="glass-card p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-semibold text-foreground">Your assets</p>
        <div className="flex items-center gap-1">
          {(["mainnet-beta", "devnet"] as Network[]).map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => setNetwork(n)}
              className={`text-xs px-2.5 py-1 rounded-full border ${network === n ? "bg-primary/20 border-primary/50 text-foreground" : "border-border/50 text-muted-foreground"}`}
            >
              {n === "mainnet-beta" ? "Mainnet" : "Devnet"}
            </button>
          ))}
          <button type="button" onClick={refresh} aria-label="Refresh" className="p-1.5 text-muted-foreground">
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
          </button>
        </div>
      </div>

      <div>
        <p className="text-3xl font-heading font-bold text-foreground">
          {data ? (data.pricedCount > 0 ? `≈ ${formatUsd(data.totalUsd)}` : "—") : loading ? "…" : "—"}
        </p>
        <p className="text-xs text-muted-foreground">
          {isMainnet ? "Total value in US dollars (priced in USDC). Tokens without a price are not counted." : "Test network: these tokens have no real market value."}
        </p>
      </div>

      {error && (
        <div className="text-xs text-destructive">
          Couldn't load your assets ({error}).{" "}
          <button type="button" className="underline" onClick={refresh}>Try again</button>
        </div>
      )}

      {data && (
        <div className="divide-y divide-border/30">
          <Row symbol="SOL" name="Solana" amount={data.sol.amount} valueUsd={data.sol.valueUsd} />
          {priced.map((t) => (
            <Row key={t.mint} icon={t.image} symbol={t.symbol} name={t.name} amount={t.amount} valueUsd={t.valueUsd} />
          ))}
          {data.tokens.length === 0 && data.sol.amount === 0 && (
            <p className="py-3 text-xs text-muted-foreground">Nothing here yet on {isMainnet ? "mainnet" : "devnet"}.</p>
          )}
        </div>
      )}

      {data && others.length > 0 && (
        <div>
          <button type="button" onClick={() => setShowOthers((v) => !v)} className="w-full flex items-center justify-between text-xs text-muted-foreground py-1">
            <span>{others.length} other token{others.length === 1 ? "" : "s"} without a price</span>
            {showOthers ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
          </button>
          {showOthers && (
            <div className="divide-y divide-border/30">
              {others.map((t) => (
                <Row key={t.mint} icon={t.image} symbol={t.symbol} name={t.name} amount={t.amount} />
              ))}
            </div>
          )}
        </div>
      )}

      {data?.source === "rpc" && isMainnet && (
        <p className="text-xs text-amber-400">Prices and token names need the Helius connection, which isn't available here, so only balances are shown.</p>
      )}
      <p className="text-[11px] text-muted-foreground">
        Showing {isMainnet ? "mainnet" : "devnet"}{data ? ` · source: ${data.source === "helius" ? "Helius" : "basic RPC"}` : ""}. Prices can be up to 10 minutes old. Your escrows run on {SOLANA_CLUSTER === "mainnet-beta" ? "mainnet" : SOLANA_CLUSTER}.
      </p>
    </div>
  );
}
