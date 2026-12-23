# Demo

Use Stellar Testnet only. The deployed app is https://renew-topaz.vercel.app.

1. Connect a merchant wallet on Testnet and approve the login message.
2. Create and sign a plan, then wait for its on-chain deployment confirmation.
3. Copy the checkout link and open it with the subscriber wallet.
4. Sign the mandate and approve the capped token allowance. The subscriber needs USDC and enough XLM for fees.
5. Wait until the billing interval has elapsed. The contract schedules the first charge after one full interval; it does not charge immediately at signup.
6. Submit a charge from the collection queue. Check its transaction hash, receipt, and direct subscriber-to-merchant transfer.
7. An additional charge before the next due time should be rejected.
8. Cancel from the subscriber portal with the subscriber wallet, then confirm a later charge is rejected.

The UI currently exposes weekly, monthly, and yearly intervals, so a fresh UI checkout cannot demonstrate a complete elapsed interval in a short judging session. A contract-level short-interval fixture or an already-due Testnet mandate is needed for that part of the demonstration. `scripts/setup.ts` is a legacy short-interval Testnet helper; inspect its fixed identifiers and asset settings before running it. It is not a general UI checkout test.

## Evidence

Contract IDs and deployment hashes are in the README and `deployments/`. Transaction hashes generated during a live demo appear in activity and receipt views. No synthetic payment hashes are presented as deployment evidence.

The automated suite substitutes network responses. The hosted homepage, portal document, health route, and login challenge route have been checked, but this does not establish a complete live wallet-to-payment test on the current deployment.

## Current limits

- One shared workspace, not separate merchant tenants.
- Testnet assets and contracts only.
- GHOSTSIG and the experimental session account are separate integrations; do not describe the session account as a fully validated passkey-owned Soroban account.
- Every wallet/provider needs its own manual approval test.
- Serverless reconciliation/indexing requires an external maintenance schedule. The maintenance endpoint reconciles transactions and indexes events; it does not automatically submit every due subscription charge.
- Supabase settlement updates span multiple requests and are not an atomic Postgres transaction. Concurrent settlement retries and identifier reservation need stronger guarantees before production use.
- Contract pause/resume and automatic insufficient-balance retry policies are not implemented. Failed charges are surfaced; cancellation and allowance revocation are available.
