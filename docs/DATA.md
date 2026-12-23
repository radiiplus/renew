# Dashboard data

Plans, subscribers, activity, receipts, settings, workspace details and notifications use the repositories in `server/db.ts`. There are no automatic sample inserts. Only known legacy demo rows are retired, with exact copies retained in SQLite's `fixture` table. Wallet-linked subscription records are preserved.

The browser uses `RenewProvider` and the typed API client. The wallet balance comes from the configured token's live Soroban balance, including a real zero balance. An unavailable balance is hidden. Horizon provides the separate classic and native balances.

Plan deployment, subscriber checkout, allowance approval, cancellation and revocation follow prepare → wallet sign → submit → confirm. The server stores the prepared transaction hash and its metadata, rather than trusting metadata supplied with a signed transaction. Existing saved plans without a chain ID expose a **Deploy plan** action. Contract billing terms cannot be edited after deployment.

Submitted transactions remain pending until confirmation. Settlement updates subscriptions, receipts, activity and notifications and marks the transaction complete. These Supabase updates span multiple requests rather than one atomic database transaction; concurrent retries need further work. Local development runs a reconciliation timer. Serverless deployments require a separately configured maintenance schedule. Indexing paginates with persisted cursors and preserves multiple events from the same transaction.

RPC settings and event cursors persist in Supabase when enabled, with SQLite available as an explicit local/test fallback. Each instance loads runtime configuration at startup; settings writes refresh the instance handling that request. Other warm instances pick up changes when restarted. This deployment supports Testnet; switching a deployed workspace to another network or token is rejected. Secrets remain in environment configuration.

Run `npm test` for isolated SQLite/API regression checks and `npm run build` for the production build. The regression suite substitutes network responses and uses generated test signing keys; it does not replace a live Testnet wallet approval test. The application currently has one shared workspace, not isolated merchant tenants.
