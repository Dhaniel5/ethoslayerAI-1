// @vitest-environment node
import { describe, expect, it } from "vitest";
import nacl from "tweetnacl";
import { Keypair, PublicKey, SystemProgram, Transaction } from "@solana/web3.js";
import { applySignedBytes, setInAppBridge, waitForBridge, type InAppBridge } from "./inAppWallet";

const BLOCKHASH = PublicKey.default.toBase58(); // any valid 32-byte value works for these offline tests
const build = (payer: Keypair, lamports = 1000) =>
  new Transaction({ feePayer: payer.publicKey, blockhash: BLOCKHASH, lastValidBlockHeight: 100 }).add(
    SystemProgram.transfer({ fromPubkey: payer.publicKey, toPubkey: Keypair.generate().publicKey, lamports }),
  );
const unsignedBytes = (tx: Transaction) => new Uint8Array(tx.serialize({ requireAllSignatures: false, verifySignatures: false }));
/** What an embedded wallet does: signs a copy of the transaction and returns the full signed bytes. */
const fullySigned = (tx: Transaction, kp: Keypair) => {
  const copy = Transaction.from(unsignedBytes(tx));
  copy.partialSign(kp);
  return copy;
};

describe("applySignedBytes (what we accept back from a wallet)", () => {
  it("accepts a fully signed copy of our transaction", () => {
    const kp = Keypair.generate();
    const tx = build(kp);
    const out = applySignedBytes(tx, new Uint8Array(fullySigned(tx, kp).serialize()), kp.publicKey);
    expect(out.verifySignatures()).toBe(true);
  });

  it("accepts a bare 64-byte signature and attaches it", () => {
    const kp = Keypair.generate();
    const tx = build(kp);
    const sig = fullySigned(tx, kp).signatures[0].signature!;
    expect(sig.length).toBe(64);
    const out = applySignedBytes(tx, new Uint8Array(sig), kp.publicKey);
    expect(out.verifySignatures()).toBe(true);
  });

  it("rejects a different transaction than the one we sent", () => {
    const kp = Keypair.generate();
    const ours = build(kp, 1000);
    const swapped = fullySigned(build(kp, 999_999_999), kp); // signed, but for another amount
    expect(() => applySignedBytes(ours, new Uint8Array(swapped.serialize()), kp.publicKey)).toThrow(/different transaction/);
  });

  it("rejects an unsigned transaction", () => {
    const kp = Keypair.generate();
    const tx = build(kp);
    expect(() => applySignedBytes(tx, unsignedBytes(tx), kp.publicKey)).toThrow(/did not sign/);
  });

  it("rejects a transaction whose signature was made by the wrong key", () => {
    const kp = Keypair.generate();
    const other = Keypair.generate();
    const tx = build(kp);
    // A real signature over our message, but made by `other`, dropped into kp's signature slot.
    const forged = new Uint8Array(fullySigned(tx, kp).serialize());
    forged.set(nacl.sign.detached(tx.serializeMessage(), other.secretKey), 1); // offset 1 = after the signature count
    expect(() => applySignedBytes(tx, forged, kp.publicKey)).toThrow(/did not sign/);
  });

  it("rejects a 64-byte value that is not a valid signature for this transaction", () => {
    const kp = Keypair.generate();
    const tx = build(kp);
    expect(() => applySignedBytes(tx, new Uint8Array(64).fill(7), kp.publicKey)).toThrow(/invalid signature/);
  });
});

describe("waitForBridge", () => {
  const stub = (over: Partial<InAppBridge>): InAppBridge => ({
    ready: false, authenticated: false, address: null, loginError: null,
    login: () => undefined, logout: async () => undefined, createWallet: async () => undefined, signBytes: async (b) => b, ...over,
  });

  it("resolves as soon as the bridge becomes ready", async () => {
    setInAppBridge(null);
    const p = waitForBridge((b) => (b?.ready ? b : null), 1000, "timeout");
    setTimeout(() => setInAppBridge(stub({ ready: true })), 10);
    await expect(p).resolves.toMatchObject({ ready: true });
  });

  it("rejects with the timeout message if it never happens", async () => {
    setInAppBridge(null);
    await expect(waitForBridge((b) => (b?.ready ? b : null), 30, "took too long")).rejects.toThrow("took too long");
  });

  it("rejects when the picker throws (e.g. the sign-in was cancelled)", async () => {
    setInAppBridge(stub({ ready: true, loginError: "Sign-in was cancelled." }));
    await expect(
      waitForBridge((b) => { if (b?.loginError) throw new Error(b.loginError); return null; }, 1000, "timeout"),
    ).rejects.toThrow("Sign-in was cancelled.");
  });
});
