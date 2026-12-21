# In-app "Create a wallet" (email wallet, powered by Privy)

Lets a user either **connect a wallet they already have** (Phantom, Solflare, …) or **create a wallet by
signing in with their email**. The created wallet is a normal Solana wallet from the app's point of view,
so escrow (mode A and mode B) works with it unchanged.

## Honest status
Verified here: the real type-check is clean; the production build passes with the feature **off** (no
Privy code in the build at all) and **on** (Privy loads as separate on-demand files); 17 unit tests pass,
including the check that a transaction handed back by the wallet is exactly the one we sent.

**Not verified anywhere yet:** email sign-in inside the Android app, wallet creation, signing a real
escrow transaction with the email wallet, and signing back in later. The first phone test is the real test.

## Turning it on
Privy dashboard (already done): Email login ON; "Automatically create embedded wallets on login" ON with
**SVM (Solana) only**; allowed origins `https://localhost` and `https://ethoslayers.netlify.app`.

App build: create `.env.local` in the project folder (Windows: `echo VITE_INAPP_WALLET=true>.env.local`),
then `npm run build`, `npx cap sync android`, rebuild and reinstall. Delete the file (or set `false`) and
rebuild to switch it off. `VITE_PRIVY_APP_ID` defaults to the EthosLayer app ID (a public identifier).
**Never put a Privy app secret in this app.**

## What the user sees
Wallet screen: a highlighted **Create a wallet** card ("Sign in with your email") above **Or connect a
wallet you already have**. Same choice in the dropdown wallet button. Tapping it opens Privy's sign-in:
enter email, enter the code, and a Solana wallet is created. A new, empty wallet gets a notice explaining it
needs a little SOL (fees) and AUDD before it can fund an escrow, with a devnet faucet link.

## Phone test (turn the flag on first)
| # | Do this | Expect |
|---|---|---|
| C1 | Wallet screen, tap **Create a wallet** | Privy's email sign-in opens |
| C2 | Enter an email, then the code you receive | Signed in; the wallet screen shows a new address |
| C3 | Fully close and reopen the app | Reconnects to the same wallet without asking again (or asks once; report which) |
| C4 | Disconnect, then **Create a wallet** with the same email | Same wallet address as C2 |
| C5 | Send devnet SOL + AUDD to the address, then create an escrow (mode A or B) | Signing works; escrow is created |
| C6 | Use **Connect a wallet** with Phantom | Still works exactly as before |
Report each failure with a screenshot and the on-screen error text.

## Risks and limits (read these)
- **Android WebView is the main unknown.** Privy documents email login for Capacitor, but its wallet runs in
  an embedded frame that can be affected by WebView storage rules. If C2 or C5 fails, this is the first suspect.
- **Dependency conflict, accepted for now.** Privy's own helper packages disagree about which `@solana/kit`
  they want (some want 8.x, three want 5.x). npm flags 7 "invalid" markers. We pinned `@solana/kit` 8.6.0 so
  the build resolves; nothing in this app uses the packages that expect 5.x directly. Watch for odd errors
  around funding/token helpers; revisit when Privy publishes a consistent set.
- **Custody:** the key is split and held through Privy, not only by the user; recovery is via email. A person
  who gets into the email account can reach the wallet. Before real money: turn on MFA (Privy dashboard ->
  Authentication -> MFA) and review Privy's terms.
- **Privy's own confirmation pop-up is off** (`showWalletUIs: false`), so the app's own confirm dialogs are the
  only confirmation before signing. Keep a confirm step on every action that moves funds.
- **No key export yet.** Users cannot export the wallet's private key from this build.
- **Funding is manual.** Privy offers a Solana funding feature (`useFundWallet`); not wired up here.
- **Development mode:** the Privy app is in development mode. Check Privy's limits and pricing before launch.
- Email login only: Google/Apple sign-in need App Links on Android and are not enabled.
- Versioned transactions are not supported by the email wallet adapter (legacy only, which the app uses).
- Pinned versions: `@privy-io/react-auth` 3.51.4, `@solana/kit` 8.6.0, `@solana-program/memo` 0.16.0,
  `@stripe/stripe-js` 1.54.2 (a peer of a Stripe package Privy bundles). Each was at least two weeks old when chosen.

## Troubleshooting: logged out after reopening / "captcha failed"
Seen on the first phone test: after leaving and reopening the app the wallet showed as disconnected, and
signing in again failed with a captcha error.
- **Cause found in our code (fixed):** on reopening, Privy can be signed in while the wallet list is still
  loading. The app treated "no wallet address yet" as "signed out" and started a SECOND sign-in, which re-runs
  Privy's security check. Now the app tells the two apart, waits for the wallet, and only creates one if none
  appears. Tests reproduce the scenario (`PrivyEmbeddedWalletAdapter.test.ts`).
- **Still possible (not yet checked):** Privy's own login security check can reject a sign-in (error
  `captcha_failure`). Privy dashboard -> App settings -> Basics -> **Advanced** tab -> CAPTCHA. Look at the
  provider and the risk-tolerance setting; a stricter setting can block repeated sign-ins from a phone.
- **To see what is really happening:** phone connected by USB, Chrome on the laptop at
  `chrome://inspect/#devices` -> inspect EthosLayer -> **Console**, plus **Application -> Local Storage**
  (look for keys starting with `privy:` after signing in, and again after reopening the app).
