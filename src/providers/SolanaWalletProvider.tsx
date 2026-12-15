import { ReactNode, useMemo } from "react";
import { ConnectionProvider, WalletProvider } from "@solana/wallet-adapter-react";
import { WalletModalProvider } from "@solana/wallet-adapter-react-ui";
import { PhantomWalletAdapter } from "@solana/wallet-adapter-phantom";
import { SolflareWalletAdapter } from "@solana/wallet-adapter-solflare";
import {
  SolanaMobileWalletAdapter,
  createDefaultAuthorizationResultCache,
  createDefaultWalletNotFoundHandler,
} from "@solana-mobile/wallet-adapter-mobile";
import { WalletAdapterNetwork } from "@solana/wallet-adapter-base";
import { INAPP_WALLET_ENABLED, SOLANA_CLUSTER, SOLANA_RPC_URL } from "@/lib/solanaConfig";
import { PrivyEmbeddedWalletAdapter } from "@/lib/PrivyEmbeddedWalletAdapter";
import { createPhantomDeeplinkAdapter, createSolflareDeeplinkAdapter, PUBLIC_APP_URL } from "@/lib/deeplinkWallet";
import { isNative } from "@/lib/native";
import "@solana/wallet-adapter-react-ui/styles.css";

export default function SolanaWalletProvider({ children }: { children: ReactNode }) {
  const network =
    SOLANA_CLUSTER === "mainnet-beta"
      ? WalletAdapterNetwork.Mainnet
      : SOLANA_CLUSTER === "devnet"
      ? WalletAdapterNetwork.Devnet
      : WalletAdapterNetwork.Testnet;
  const isAndroid = typeof navigator !== "undefined" && /Android/i.test(navigator.userAgent);
  const cluster = SOLANA_CLUSTER === "mainnet-beta" ? "mainnet-beta" : SOLANA_CLUSTER === "devnet" ? "devnet" : "testnet";

  const wallets = useMemo(() => {
    // Inside our own native Capacitor shell, neither the browser-extension
    // adapters (no injected provider here) nor Mobile Wallet Adapter (its JS
    // transport refuses to run outside a real mobile browser) can actually
    // reach a wallet. Phantom/Solflare's own app-to-app deeplink Connect
    // protocol is the one path that does — see src/lib/deeplinkWallet.ts.
    if (isNative()) {
      return [
        createPhantomDeeplinkAdapter(cluster),
        createSolflareDeeplinkAdapter(cluster),
        ...(INAPP_WALLET_ENABLED ? [new PrivyEmbeddedWalletAdapter()] : []),
      ];
    }
    return [
      // Keep the legacy adapter registered as a reliable mobile fallback. Inside
      // Phantom it is automatically replaced by Phantom's Wallet Standard adapter.
      new PhantomWalletAdapter(),
      new SolflareWalletAdapter({ network }),
      ...(INAPP_WALLET_ENABLED ? [new PrivyEmbeddedWalletAdapter()] : []),
      ...(isAndroid
        ? [
            new SolanaMobileWalletAdapter({
              addressSelector: {
                select: (addresses: string[]) => Promise.resolve(addresses[0]),
              },
              appIdentity: {
                name: "EthosLayer",
                uri: typeof window !== "undefined" ? window.location.origin : PUBLIC_APP_URL,
                icon: "/favicon.ico",
              },
              authorizationResultCache: createDefaultAuthorizationResultCache(),
              chain: SOLANA_CLUSTER === "mainnet-beta" ? "solana:mainnet" : "solana:devnet",
              onWalletNotFound: createDefaultWalletNotFoundHandler(),
            }),
          ]
        : []),
    ];
  }, [network, isAndroid, cluster]);

  return (
    <ConnectionProvider endpoint={SOLANA_RPC_URL}>
      <WalletProvider wallets={wallets} autoConnect>
        <WalletModalProvider>{children}</WalletModalProvider>
      </WalletProvider>
    </ConnectionProvider>
  );
}
