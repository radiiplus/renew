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

The UI currently exposes weekly, monthly, and yearly intervals, so a fresh UI checkout cannot demonstrate a complete elapsed interval in a short judging session. Use the short-interval contract demonstration below for that part. It does not change the UI's production billing periods.

## Repeatable live contract demonstration

```sh
npm run demo
```

Requires `.env.local` with `CONTRACT_ID`, a Testnet `SIGNER_SECRET` (or `KEEPER_SECRET` fallback), and at least 0.2 Testnet USDC in that funding account. The script pins Stellar Testnet endpoints and rejects a non-Testnet passphrase or a different token. Friendbot supplies XLM to fresh merchant and subscriber accounts; no existing subscriber allowance is changed.

The script:

1. Creates two distinct accounts and their USDC trustlines.
2. Funds the fresh subscriber with 0.2 Testnet USDC.
3. Creates a unique plan and mandate with a 90-second billing interval and two-cycle limit.
4. Approves exactly 0.2 USDC and reads the allowance back from the SAC.
5. Waits for the billing interval and confirms a charge transaction.
6. Reads both balances and asserts the subscriber lost exactly 0.1 USDC and the merchant gained exactly 0.1 USDC.
7. Confirms an early charge simulation is rejected while the mandate is active, funded, allowed, below its cycle cap, and not yet due.
8. Confirms a subscriber-signed cancellation transaction and reads the inactive mandate back.
9. Confirms a further charge simulation is rejected after the mandate becomes inactive.
10. Revokes the remaining allowance and verifies it is zero.

Evidence is saved incrementally to `deployments/demo-<id>.json`. Only `status: passed` means the entire run completed. Confirmed transactions include hashes and ledger numbers. Expected rejections are RPC simulations, not submitted failed transactions; they have no invented transaction hashes. Private Testnet recovery keys are stored only in the ignored `output/<id>.json`; do not publish that file. The script uses generated Testnet signers rather than a browser wallet, does not write demonstration subscriptions into Supabase, and does not establish a full frontend test.

Release WASM can return a generic panic instead of a readable rejection reason. The demonstration retains the RPC error and decoded diagnostic events, and checks the relevant mandate state; it does not invent an error message when the contract omits one.

## Evidence

Contract IDs and deployment hashes are in the README and `deployments/`. Transaction hashes generated during a live demo appear in activity and receipt views. No synthetic payment hashes are presented as deployment evidence.

The live contract demonstration completed on **December 23, 2026** with `status: passed`. Its complete public record, including both balance snapshots and rejection diagnostics, is [demo-1110964434.json](../deployments/demo-1110964434.json).

| Operation | Confirmed Testnet transaction |
| --- | --- |
| Plan | `8976242554934c3b8b14572f19c4b3e3566169272ce7e6842fcd6075d71d87cd` |
| Mandate | `130dd4620e9da53c7c17f6aec077bf597a803b0964931aaf99c8e10672e7ee9c` |
| Approval | `14114aa21cb09de8a0b7e139f18524a05ec274be8799f1f4967fb51b89f38073` |
| Charge | `d24acef4e64b7cb84619a84ee33965b6acd2109c5d2d859f0788204f984abd1b` |
| Cancellation | `9be0254dac5c1d77b81bee264955554bddbaef68042e4a3912c4dd7139084526` |
| Allowance revocation | `ded03ed566289045a0378fbaae5980c06cbabfa5c1dc230473fb7b949d4cb791` |

The subscriber balance changed from 0.2 to 0.1 USDC; the distinct merchant balance changed from 0 to 0.1 USDC. Both rejection simulations returned generic panic errors, so their interpretation is supported by recorded mandate state and preconditions rather than readable error strings. The run resumed after improving the diagnostic decoder; the confirmed charge was not repeated.

The automated suite substitutes network responses. The hosted homepage, portal document, health route, and login challenge route have been checked, but this does not establish a complete live wallet-to-payment test on the current deployment.

## Current limits

- One shared workspace, not separate merchant tenants.
- Testnet assets and contracts only.
- GHOSTSIG and the experimental session account are separate integrations; do not describe the session account as a fully validated passkey-owned Soroban account.
- Every wallet/provider needs its own manual approval test.
- Serverless reconciliation/indexing requires an external maintenance schedule. The maintenance endpoint reconciles transactions and indexes events; it does not automatically submit every due subscription charge.
- Supabase settlement updates span multiple requests and are not an atomic Postgres transaction. Concurrent settlement retries and identifier reservation need stronger guarantees before production use.
- Contract pause/resume and automatic insufficient-balance retry policies are not implemented. Failed charges are surfaced; cancellation and allowance revocation are available.
