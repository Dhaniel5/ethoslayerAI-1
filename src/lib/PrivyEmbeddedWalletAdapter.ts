/**
 * Makes the in-app email wallet look like any other Solana wallet to the rest of the app.
 * All the app's existing code (`useWallet()`, escrow actions) works unchanged. The Privy-specific
 * work happens behind the bridge in ./inAppWallet.ts.
 */
import {
  BaseSignerWalletAdapter,
  WalletConnectionError,
  WalletNotConnectedError,
  WalletReadyState,
  WalletSignTransactionError,
  type WalletName,
} from "@solana/wallet-adapter-base";
import { PublicKey, Transaction, VersionedTransaction } from "@solana/web3.js";
import { EMAIL_WALLET_NAME, applySignedBytes, getInAppBridge, subscribeInAppBridge, waitForBridge, walletTiming } from "./inAppWallet";

// Simple envelope icon (inline so there is nothing to fetch).
const ICON =
  "data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAzNCAzNCI+PHJlY3Qgd2lkdGg9IjM0IiBoZWlnaHQ9IjM0IiByeD0iMTciIGZpbGw9IiM2MzY2ZjEiLz48cGF0aCBkPSJNOSAxMmgxNnYxMEg5eiIgZmlsbD0ibm9uZSIgc3Ryb2tlPSIjZmZmIiBzdHJva2Utd2lkdGg9IjEuOCIvPjxwYXRoIGQ9Ik05IDEybDggNyA4LTciIGZpbGw9Im5vbmUiIHN0cm9rZT0iI2ZmZiIgc3Ryb2tlLXdpZHRoPSIxLjgiLz48L3N2Zz4=";

export class PrivyEmbeddedWalletAdapter extends BaseSignerWalletAdapter {
  name = EMAIL_WALLET_NAME as WalletName;
  url = "https://privy.io";
  icon = ICON;
  readyState = WalletReadyState.Installed; // nothing to install: it lives inside the app
  supportedTransactionVersions = new Set(["legacy" as const]);

  publicKey: PublicKey | null = null;
  connecting = false;

  constructor() {
    super();
    // If the user's session ends while "connected" (signed out elsewhere, expired), disconnect cleanly.
    subscribeInAppBridge(() => {
      if (this.publicKey && !getInAppBridge()?.address) {
        this.publicKey = null;
        this.emit("disconnect");
      }
    });
  }

  /** Called on app start for a previously used wallet: only reconnect silently, never pop a sign-in screen. */
  async autoConnect(): Promise<void> {
    const b = await waitForBridge((x) => (x?.ready ? x : null), walletTiming.autoReady, "not ready").catch(() => null);
    if (!b?.authenticated) throw new WalletConnectionError("Not signed in");
    // Signed in: give the wallet list time to load before deciding there is no wallet.
    const withWallet = await waitForBridge((x) => (x?.address ? x : null), walletTiming.autoWallet, "no wallet").catch(() => null);
    if (!withWallet) throw new WalletConnectionError("Wallet not loaded");
    await this.connect();
  }

  async connect(): Promise<void> {
    if (this.connected || this.connecting) return;
    this.connecting = true;
    try {
      const b = await waitForBridge(
        (x) => (x?.ready ? x : null),
        walletTiming.ready,
        "The wallet service didn't load. Check your connection and try again.",
      );
      if (!b.authenticated) {
        // Signed out: open Privy's email sign-in (a wallet is created for new users automatically).
        b.login();
        await waitForBridge(
          (x) => {
            if (x?.address) return x;
            if (x?.loginError) throw new Error(x.loginError);
            return null;
          },
          walletTiming.login,
          "Sign-in took too long. Please try again.",
        );
      } else if (!b.address) {
        // Already signed in but the wallet isn't visible yet. NEVER start a second sign-in here (that
        // re-runs the security check and can fail); wait for the wallet, and create one only if none appears.
        const loaded = await waitForBridge((x) => (x?.address ? x : null), walletTiming.walletLoad, "no wallet yet").catch(() => null);
        if (!loaded) {
          await b.createWallet().catch(() => undefined); // an "already has a wallet" error is fine: it just means it loaded late
          await waitForBridge(
            (x) => (x?.address ? x : null),
            walletTiming.walletCreate,
            "You're signed in, but your wallet didn't load. Close and reopen the app, then try again.",
          );
        }
      }
      const address = getInAppBridge()?.address;
      if (!address) throw new Error("Signed in, but no wallet was created. Please try again.");
      this.publicKey = new PublicKey(address);
      this.emit("connect", this.publicKey);
    } catch (e) {
      const err = e instanceof WalletConnectionError ? e : new WalletConnectionError(e instanceof Error ? e.message : "Couldn't open the email wallet.");
      this.emit("error", err);
      throw err;
    } finally {
      this.connecting = false;
    }
  }

  async disconnect(): Promise<void> {
    this.publicKey = null;
    try {
      await getInAppBridge()?.logout();
    } finally {
      this.emit("disconnect");
    }
  }

  async signTransaction<T extends Transaction | VersionedTransaction>(transaction: T): Promise<T> {
    const b = getInAppBridge();
    if (!this.publicKey || !b?.address) throw new WalletNotConnectedError();
    if (transaction instanceof VersionedTransaction) {
      throw new WalletSignTransactionError("Versioned transactions aren't supported by the email wallet yet.");
    }
    try {
      const bytes = transaction.serialize({ requireAllSignatures: false, verifySignatures: false });
      const signed = await b.signBytes(new Uint8Array(bytes));
      return applySignedBytes(transaction, signed, this.publicKey) as unknown as T;
    } catch (e) {
      throw new WalletSignTransactionError(e instanceof Error ? e.message : "Signing failed.");
    }
  }
}
