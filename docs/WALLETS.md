# Wallet checks

The wallet screen uses Stellar Wallets Kit and the provider list is returned by `GET /api/wallet/providers`.

For each provider shown in the Wallet view:

1. Open the picker and select the provider.
2. Approve the sign-in request.
3. Confirm the shortened address appears in the header and Wallet view.
4. Refresh the page and confirm the authenticated API calls still load.

The browser extension providers include Freighter/Varial, LOBSTR, xBull, and Rabet. Albedo runs as a web wallet. Available providers depend on the installed Wallets Kit modules and browser environment; do not assume every Stellar wallet or mobile connector is supported. A provider is considered passed when it returns a valid G address and the `/api/auth` request succeeds.

The Wallet view also exposes **Use passkey**. It selects the Wallets Kit ghostsig module, which opens the GHOSTSIG WebAuthn wallet and uses the browser passkey for address, login-message, and transaction signatures. The same signed transaction path is used for plans, mandates, approvals, and cancellations. This requires WebAuthn support and popups enabled for ghostsig.dev.
