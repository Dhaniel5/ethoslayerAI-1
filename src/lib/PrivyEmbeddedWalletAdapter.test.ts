// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Keypair } from "@solana/web3.js";
import { PrivyEmbeddedWalletAdapter } from "./PrivyEmbeddedWalletAdapter";
import { setInAppBridge, walletTiming, type InAppBridge } from "./inAppWallet";

const ADDR = Keypair.generate().publicKey.toBase58();
const saved = { ...walletTiming };

/** A fake Privy bridge that counts how many sign-ins / wallet creations were requested. */
function fake(over: Partial<InAppBridge> = {}) {
  const calls = { login: 0, create: 0 };
  const bridge: InAppBridge = {
    ready: true, authenticated: false, address: null, loginError: null,
    login: () => { calls.login++; },
    logout: async () => undefined,
    createWallet: async () => { calls.create++; },
    signBytes: async (b) => b,
    ...over,
  };
  return { bridge, calls };
}
const later = (ms: number, fn: () => void) => setTimeout(fn, ms);

beforeEach(() => {
  Object.assign(walletTiming, { ready: 300, walletLoad: 150, walletCreate: 300, login: 600, autoReady: 300, autoWallet: 150 });
});
afterEach(() => {
  Object.assign(walletTiming, saved);
  setInAppBridge(null);
});

describe("connect()", () => {
  it("signed out: opens the sign-in once, then connects when the wallet appears", async () => {
    const { bridge, calls } = fake();
    setInAppBridge(bridge);
    const a = new PrivyEmbeddedWalletAdapter();
    later(30, () => setInAppBridge({ ...bridge, authenticated: true, address: ADDR }));
    await a.connect();
    expect(calls.login).toBe(1);
    expect(a.publicKey?.toBase58()).toBe(ADDR);
  });

  it("signed in but the wallet loads late: waits and does NOT start a second sign-in (the reported bug)", async () => {
    const { bridge, calls } = fake({ authenticated: true });
    setInAppBridge(bridge);
    const a = new PrivyEmbeddedWalletAdapter();
    later(60, () => setInAppBridge({ ...bridge, address: ADDR }));
    await a.connect();
    expect(calls.login).toBe(0);
    expect(calls.create).toBe(0);
    expect(a.publicKey?.toBase58()).toBe(ADDR);
  });

  it("signed in with no wallet at all: creates one once, still never signs in again", async () => {
    const { bridge, calls } = fake({ authenticated: true });
    setInAppBridge(bridge);
    const a = new PrivyEmbeddedWalletAdapter();
    later(250, () => setInAppBridge({ ...bridge, address: ADDR })); // appears after the create request
    await a.connect();
    expect(calls.create).toBe(1);
    expect(calls.login).toBe(0);
  });

  it("signed in but the wallet never appears: fails with a clear message and no second sign-in", async () => {
    const { bridge, calls } = fake({ authenticated: true });
    setInAppBridge(bridge);
    await expect(new PrivyEmbeddedWalletAdapter().connect()).rejects.toThrow(/didn't load/);
    expect(calls.login).toBe(0);
  });

  it("surfaces a sign-in error (for example a failed security check)", async () => {
    const { bridge } = fake();
    setInAppBridge(bridge);
    later(30, () => setInAppBridge({ ...bridge, loginError: "The sign-in security check (captcha) failed." }));
    await expect(new PrivyEmbeddedWalletAdapter().connect()).rejects.toThrow(/captcha/);
  });
});

describe("autoConnect() (silent reconnect when the app opens)", () => {
  it("signed out: refuses quietly and never opens a sign-in screen", async () => {
    const { bridge, calls } = fake();
    setInAppBridge(bridge);
    await expect(new PrivyEmbeddedWalletAdapter().autoConnect()).rejects.toThrow();
    expect(calls.login).toBe(0);
  });

  it("signed in with a wallet: reconnects with no sign-in", async () => {
    const { bridge, calls } = fake({ authenticated: true, address: ADDR });
    setInAppBridge(bridge);
    const a = new PrivyEmbeddedWalletAdapter();
    await a.autoConnect();
    expect(a.publicKey?.toBase58()).toBe(ADDR);
    expect(calls.login).toBe(0);
  });

  it("signed in, wallet slow to load: waits for it instead of giving up", async () => {
    const { bridge, calls } = fake({ authenticated: true });
    setInAppBridge(bridge);
    const a = new PrivyEmbeddedWalletAdapter();
    later(60, () => setInAppBridge({ ...bridge, address: ADDR }));
    await a.autoConnect();
    expect(a.publicKey?.toBase58()).toBe(ADDR);
    expect(calls.login).toBe(0);
  });
});
