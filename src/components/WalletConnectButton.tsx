import { useCallback, useEffect, useState } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import { WalletReadyState, type WalletName } from "@solana/wallet-adapter-base";
import { Wallet, LogOut, Copy, ExternalLink, Smartphone, Mail } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
  DropdownMenuSeparator, DropdownMenuLabel,
} from "@/components/ui/dropdown-menu";
import { explorerAddrUrl, INAPP_WALLET_ENABLED } from "@/lib/solanaConfig";
import { EMAIL_WALLET_NAME } from "@/lib/inAppWallet";
import { useToast } from "@/hooks/use-toast";
import { isNative } from "@/lib/native";
import { PUBLIC_APP_URL } from "@/lib/deeplinkWallet";

export function shortPubkey(pk: string) {
  return pk.length > 12 ? `${pk.slice(0, 4)}…${pk.slice(-4)}` : pk;
}

const PUBLIC_APP_ORIGIN = PUBLIC_APP_URL;

function getPhantomProvider() {
  if (typeof window === "undefined") return null;
  const phantom = (window as any).phantom?.solana;
  const solana = (window as any).solana;
  if (phantom?.isPhantom) return phantom;
  if (solana?.isPhantom) return solana;
  return null;
}

function getSolflareProvider() {
  if (typeof window === "undefined") return null;
  const sf = (window as any).solflare;
  return sf?.isSolflare ? sf : null;
}

function isMobileBrowser() {
  if (typeof navigator === "undefined") return false;
  if (isNative()) return true;
  return (
    /Android|iPhone|iPad|iPod|Opera Mini|IEMobile|Mobile/i.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
  );
}

/**
 * The deeplink target must be a URL the wallet's in-app browser can load on its own.
 * Inside the Lovable preview iframe `window.location.href` is a sandboxed preview URL,
 * so fall back to the published origin with the same path.
 */
function deeplinkTargetUrl() {
  const path = `${window.location.pathname}${window.location.search}${window.location.hash}`;
  const isFramed = window.self !== window.top;
  const isPreviewHost = /lovableproject\.com|id-preview/.test(window.location.hostname);
  // Inside the installed app the location is capacitor://localhost, which a
  // wallet's in-app browser cannot load — always hand over the public origin.
  if (isNative() || isFramed || isPreviewHost) return `${PUBLIC_APP_ORIGIN}${path}`;
  return window.location.href;
}

function phantomDeeplink() {
  const target = encodeURIComponent(deeplinkTargetUrl());
  const ref = encodeURIComponent(new URL(deeplinkTargetUrl()).origin);
  return `https://phantom.app/ul/browse/${target}?ref=${ref}`;
}

function solflareDeeplink() {
  const target = encodeURIComponent(deeplinkTargetUrl());
  const ref = encodeURIComponent(new URL(deeplinkTargetUrl()).origin);
  return `https://solflare.com/ul/v1/browse/${target}?ref=${ref}`;
}

interface Props {
  size?: "sm" | "default";
  variant?: "default" | "ghost" | "outline";
}

export default function WalletConnectButton({ size = "sm", variant = "outline" }: Props) {
  const { publicKey, disconnect, connecting, wallet, wallets, select, connect } = useWallet();
  const { setVisible } = useWalletModal();
  const { toast } = useToast();
  const [pendingWallet, setPendingWallet] = useState<WalletName | null>(null);
  const [injected, setInjected] = useState(() => ({
    phantom: Boolean(getPhantomProvider()),
    solflare: Boolean(getSolflareProvider()),
  }));

  const isMobile = isMobileBrowser();

  // Wallet in-app browsers inject their provider slightly after first paint.
  // Poll briefly so the button doesn't wrongly think "no wallet installed".
  useEffect(() => {
    if (injected.phantom && injected.solflare) return;
    let tries = 0;
    const id = window.setInterval(() => {
      tries += 1;
      const next = {
        phantom: Boolean(getPhantomProvider()),
        solflare: Boolean(getSolflareProvider()),
      };
      setInjected((prev) =>
        prev.phantom === next.phantom && prev.solflare === next.solflare ? prev : next,
      );
      if ((next.phantom && next.solflare) || tries > 20) window.clearInterval(id);
    }, 250);
    return () => window.clearInterval(id);
  }, [injected.phantom, injected.solflare]);

  const findWallet = useCallback(
    (name: string) =>
      wallets.find(
        (w) =>
          w.adapter.name === name &&
          (w.readyState === WalletReadyState.Installed ||
            w.readyState === WalletReadyState.Loadable),
      ),
    [wallets],
  );

  const phantomWallet = findWallet("Phantom");
  const solflareWallet = findWallet("Solflare");
  const phantomReady = injected.phantom || Boolean(phantomWallet);
  const solflareReady = injected.solflare || Boolean(solflareWallet);
  const mobileWalletAdapter = wallets.find((w) => w.adapter.name.includes("Mobile Wallet Adapter"));

  useEffect(() => {
    if (!pendingWallet || !wallet || wallet.adapter.name !== pendingWallet || publicKey) return;

    let cancelled = false;
    connect()
      .catch((err) => {
        if (cancelled) return;
        const message = err instanceof Error ? err.message : "The wallet did not approve the connection.";
        toast({
          title: "Wallet connection failed",
          description: message,
          variant: "destructive",
        });
      })
      .finally(() => {
        if (!cancelled) setPendingWallet(null);
      });

    return () => {
      cancelled = true;
    };
  }, [connect, pendingWallet, publicKey, toast, wallet]);

  const connectNamed = (name?: string) => {
    const entry = name ? wallets.find((w) => w.adapter.name === name) : undefined;
    if (!entry) return false;
    const walletName = entry.adapter.name as WalletName;
    select(walletName);
    setPendingWallet(walletName);
    return true;
  };

  const handlePhantomConnect = () => {
    if (connectNamed("Phantom")) return;
    setVisible(true);
  };

  const handleSolflareConnect = () => {
    if (connectNamed("Solflare")) return;
    setVisible(true);
  };


  if (!publicKey) {
    return (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button size={size} variant={variant} disabled={connecting} className="gap-1.5">
            <Wallet className="h-3.5 w-3.5" />
            {connecting ? "Connecting…" : "Connect Wallet"}
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-64 bg-popover z-50">
          {INAPP_WALLET_ENABLED && (
            <>
              <DropdownMenuItem className="gap-2 cursor-pointer" onSelect={() => connectNamed(EMAIL_WALLET_NAME)}>
                <Mail className="h-3.5 w-3.5" />
                <span className="flex-1">Create a wallet (email)</span>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
            </>
          )}
          <DropdownMenuLabel className="text-xs text-muted-foreground">
            Choose a wallet
          </DropdownMenuLabel>
          {isMobile && !isNative() && !injected.phantom ? (
            <DropdownMenuItem asChild className="gap-2 cursor-pointer">
              <a href={phantomDeeplink()} target="_top">
                <Wallet className="h-3.5 w-3.5" />
                <span className="flex-1">Phantom</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem className="gap-2 cursor-pointer" onSelect={handlePhantomConnect}>
              <Wallet className="h-3.5 w-3.5" />
              <span className="flex-1">Phantom</span>
            </DropdownMenuItem>
          )}
          {isMobile && !isNative() && !injected.solflare ? (
            <DropdownMenuItem asChild className="gap-2 cursor-pointer">
              <a href={solflareDeeplink()} target="_top">
                <Wallet className="h-3.5 w-3.5" />
                <span className="flex-1">Solflare</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem className="gap-2 cursor-pointer" onSelect={handleSolflareConnect}>
              <Wallet className="h-3.5 w-3.5" />
              <span className="flex-1">Solflare</span>
            </DropdownMenuItem>
          )}
          {mobileWalletAdapter && (
            <DropdownMenuItem
              className="gap-2 cursor-pointer"
              onSelect={() => connectNamed(mobileWalletAdapter.adapter.name)}
            >
              <Smartphone className="h-3.5 w-3.5" /> Other installed wallet
            </DropdownMenuItem>
          )}
          {isMobile && !phantomReady && !solflareReady && (
            <>
              <DropdownMenuSeparator />
              <p className="px-2 py-1.5 text-[11px] leading-snug text-muted-foreground">
                Selecting Phantom or Solflare opens EthosLayer securely inside that wallet app.
              </p>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    );
  }


  const addr = publicKey.toBase58();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button size={size} variant={variant} className="gap-1.5 font-mono">
          <Wallet className="h-3.5 w-3.5" />
          {shortPubkey(addr)}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <div className="px-2 py-1.5 text-xs text-muted-foreground">
          <p>Connected via {wallet?.adapter.name}</p>
          <p className="font-mono mt-0.5 break-all">{addr}</p>
        </div>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onClick={() => {
            navigator.clipboard.writeText(addr);
            toast({ title: "Address copied" });
          }}
          className="gap-2 cursor-pointer"
        >
          <Copy className="h-3.5 w-3.5" /> Copy address
        </DropdownMenuItem>
        <DropdownMenuItem asChild className="gap-2 cursor-pointer">
          <a href={explorerAddrUrl(addr)} target="_blank" rel="noreferrer">
            <ExternalLink className="h-3.5 w-3.5" /> View on Explorer
          </a>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          onClick={() => disconnect()}
          className="gap-2 cursor-pointer text-destructive focus:text-destructive"
        >
          <LogOut className="h-3.5 w-3.5" /> Disconnect
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
