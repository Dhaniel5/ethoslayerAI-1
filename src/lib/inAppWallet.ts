/**
 * Plumbing for the in-app "email wallet" (Privy embedded Solana wallet).
 *
 * Privy's API is React hooks, but the rest of the app talks to wallets through
 * @solana/wallet-adapter. A tiny bridge connects the two: a React component
 * (src/providers/InAppWalletHost.tsx) publishes what Privy can do into this
 * module, and the wallet adapter (PrivyEmbeddedWalletAdapter) calls it. This
 * file has no Privy imports, so it is tiny, testable, and costs nothing when
 * the feature is off.
 */
import { Buffer } from "buffer";
import { PublicKey, Transaction } from "@solana/web3.js";

export const EMAIL_WALLET_NAME = "Email Wallet";

export interface InAppBridge {
  /** Privy has finished loading and restored any saved session. */
  ready: boolean;
  /** True when Privy has a signed-in user (their wallet list may still be loading). */
  authenticated: boolean;
  /** The signed-in user's Solana wallet address, or null if signed out / wallet not loaded or created yet. */
  address: string | null;
  /** Set when the sign-in pop-up was closed or failed; cleared by the next login(). */
  loginError: string | null;
  login: () => void;
  logout: () => Promise<void>;
  /** Creates the user's Solana wallet if a signed-in user somehow has none. */
  createWallet: () => Promise<void>;
  /** Signs a serialized transaction and returns what the wallet returned (see applySignedBytes). */
  signBytes: (transaction: Uint8Array) => Promise<Uint8Array>;
}

/** How long each step may take, in milliseconds. A variable so tests can shorten them. */
export const walletTiming = {
  ready: 20_000, // wait for Privy to load and restore a saved session
  walletLoad: 8_000, // signed in, waiting for the wallet list to appear
  walletCreate: 20_000, // after asking Privy to create a missing wallet
  login: 10 * 60_000, // the user typing their email and code
  autoReady: 20_000, // silent reconnect at app start
  autoWallet: 12_000,
};

let bridge: InAppBridge | null = null;
const listeners = new Set<() => void>();

export const getInAppBridge = (): InAppBridge | null => bridge;
export function setInAppBridge(next: InAppBridge | null) {
  bridge = next;
  listeners.forEach((l) => l());
}
export function subscribeInAppBridge(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** Resolves with the first truthy value `pick` returns as the bridge changes; rejects on timeout or if `pick` throws. */
export function waitForBridge<T>(pick: (b: InAppBridge | null) => T | null | undefined | false, timeoutMs: number, timeoutMessage: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    let done = false;
    let unsubscribe: () => void = () => undefined;
    const finish = (fn: () => void) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      unsubscribe();
      fn();
    };
    const check = () => {
      try {
        const v = pick(bridge);
        if (v) finish(() => resolve(v as T));
      } catch (e) {
        finish(() => reject(e));
      }
    };
    const timer = setTimeout(() => finish(() => reject(new Error(timeoutMessage))), timeoutMs);
    unsubscribe = subscribeInAppBridge(check);
    check();
  });
}

/**
 * Turns whatever a wallet returned from "sign this transaction" into our signed Transaction.
 *  - Embedded wallets return the full signed transaction bytes.
 *  - Some sign-only wallets return just the 64-byte signature.
 * Either way we verify the result is OUR transaction (same message) and is signed by `signer`,
 * so a wallet can never hand back a different transaction than the one the user approved here.
 */
export function applySignedBytes(tx: Transaction, signed: Uint8Array, signer: PublicKey): Transaction {
  if (signed.length === 64) {
    tx.addSignature(signer, Buffer.from(signed));
    if (!tx.verifySignatures()) throw new Error("The wallet returned an invalid signature.");
    return tx;
  }
  const out = Transaction.from(signed);
  if (!Buffer.from(out.serializeMessage()).equals(Buffer.from(tx.serializeMessage()))) {
    throw new Error("The wallet returned a different transaction than the one that was sent. Nothing was submitted.");
  }
  const mine = out.signatures.find((s) => s.publicKey.equals(signer));
  if (!mine?.signature || !out.verifySignatures()) throw new Error("The wallet did not sign the transaction correctly.");
  return out;
}
