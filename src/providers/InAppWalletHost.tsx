/**
 * Loads Privy (lazily — see App.tsx) and publishes it to the wallet bridge. Renders nothing itself.
 * Privy's own sign-in pop-up renders from inside PrivyProvider.
 *
 * Settings that must match the Privy dashboard: Email login ON; "Automatically create embedded wallets on
 * login" ON with SVM (Solana) only; allowed origins include https://localhost (the Android app) and the
 * Netlify site.
 */
import { useEffect, useState } from "react";
import { PrivyProvider, useLogin, usePrivy } from "@privy-io/react-auth";
import { useSignTransaction, useWallets } from "@privy-io/react-auth/solana";
import { PRIVY_APP_ID } from "@/lib/solanaConfig";
import { setInAppBridge } from "@/lib/inAppWallet";

function Bridge() {
  const { ready, authenticated, logout } = usePrivy();
  const { wallets } = useWallets();
  const { signTransaction } = useSignTransaction();
  const [loginError, setLoginError] = useState<string | null>(null);
  const { login } = useLogin({
    onError: (error) => setLoginError(error === "exited_auth_flow" ? "Sign-in was cancelled." : `Sign-in failed (${String(error)}).`),
  });

  const wallet = authenticated ? wallets[0] : undefined;
  const address = wallet?.address ?? null;

  useEffect(() => {
    setInAppBridge({
      ready,
      address,
      loginError,
      login: () => {
        setLoginError(null);
        login({ loginMethods: ["email"] });
      },
      logout: async () => {
        await logout();
      },
      signBytes: async (transaction) => {
        if (!wallet) throw new Error("No wallet is available to sign with.");
        const out = await signTransaction({ transaction, wallet, options: { uiOptions: { showWalletUIs: false } } });
        return out.signedTransaction;
      },
    });
  }, [ready, address, loginError, login, logout, wallet, signTransaction]);

  useEffect(() => () => setInAppBridge(null), []);
  return null;
}

export default function InAppWalletHost() {
  return (
    <PrivyProvider
      appId={PRIVY_APP_ID}
      config={{
        loginMethods: ["email"],
        appearance: { theme: "dark", walletChainType: "solana-only" },
        embeddedWallets: { solana: { createOnLogin: "users-without-wallets" } },
      }}
    >
      <Bridge />
    </PrivyProvider>
  );
}
