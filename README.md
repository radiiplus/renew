# Renew

Non-custodial subscription billing on Stellar. Merchants publish plans, subscribers authorize token allowances through their wallets, and a keeper submits charges when billing periods become due. Funds move directly from subscriber to merchant.

**Live app:** https://renew-topaz.vercel.app

This is a hackathon Testnet prototype. It uses test assets and one shared workspace; it is not a production payment service.

## Features

- Merchant overview, plans, subscribers, collection queue, activity, and settings backed by Supabase.
- On-chain plan creation and subscriber checkout with prepare, wallet sign, submit, and confirmation flows.
- Per-period billing amounts, billing times, optional cycle limits, cancellation, and capped token allowances.
- Wallet selection through Stellar Wallets Kit, direct Varial support, and a GHOSTSIG passkey integration.
- Live Soroban token balances and Horizon XLM/classic balances.
- Receipts, persisted notifications, Soroban event indexing, and pending transaction reconciliation.
- Separate experimental owner/session smart-account contract and execution routes.
- Vite/React/TypeScript frontend, Fastify API, Supabase/Postgres persistence, and Soroban/Rust contracts.

## Run locally

Requires Node.js 24 and npm. Rust is optional when using the existing Testnet contracts.

```sh
npm ci
```

Copy `.env.example` to `.env.local`:

```powershell
Copy-Item .env.example .env.local
```

On macOS/Linux, use `cp .env.example .env.local`.

For a Supabase workspace, set `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, and `USE_SUPABASE=true`. Apply the SQL files in `supabase/migrations` in filename order, or link a Supabase project and run `supabase db push` with the CLI. Use your own project for development.

Set `CONTRACT_ID` from the public deployment record below, `TOKEN_ID` to the intended Testnet USDC SAC, and `KEEPER_SECRET` to a funded Testnet keeper account. Set `JWT_KEY` and `CRON_SECRET` to independently generated random values. Subscriber signing happens in the wallet. `SIGNER_SECRET` is only needed by offline deployment/test scripts.

For local database-only development, set `USE_SUPABASE=false`; SQLite creates `renew.db` automatically. Chain features still require the Stellar configuration and funded wallets.

```sh
npm run dev
```

Open http://localhost:5173. Fastify listens on port 8787. Select Testnet in your wallet before connecting. Friendbot funds XLM; USDC must be acquired separately on Testnet.

`npm run acct` creates and funds a fresh Testnet development account and writes `.env.local` when that file does not already exist. It does not configure Supabase or provide USDC.

## Verify

```sh
npm run typecheck
npm test
npm run build
```

The regression suite uses an isolated temporary SQLite database, generated test keys, and substituted network responses. Its 13 checks cover persisted records, plan checkout, allowances, charges, cancellation, notifications, and indexing. It does not establish that every wallet provider or deployed payment flow has passed a live manual test.

GitHub Actions runs these checks serially with one test worker. Local resource-constrained runs can set `UV_THREADPOOL_SIZE=1` as well.

## Public Testnet contracts

| Contract | Address | Deployment transaction |
| --- | --- | --- |
| Renew | `CCXBFNE3WULEOJ256EROZ5OSU5VME2G5SNM6IXDKRKQI2RKYYRZ3JGOA` | `62400c804a39b62d50e1535c5b7fdd0481ec14311b30183e5ded41c40622be1c` |
| Experimental account | `CDX6JH5MEVXVO4FAF4OOLIBAMOEEN3OASWAPS3WBLOAJGWUWIO3BDEOG` | `3b628b2d94c54662fb843edcfbd9409c0830e82d58138a9bff2d2213f9f701c0` |

Public deployment metadata is retained in [deployments/testnet.json](deployments/testnet.json) and [deployments/account.json](deployments/account.json). Testnet resets may invalidate these references. These files are deployment records, not proof that current source matches a deployed binary.

To build Renew from source, install Rust with the `wasm32v1-none` target:

```sh
rustup target add wasm32v1-none
cargo build --manifest-path contracts/renew/Cargo.toml --target wasm32v1-none --release --target-dir target-windows --jobs 1
```

`npm run deploy` uses the resulting WASM and skips an existing saved deployment unless explicitly forced. See the scripts before using them against your own funded account.

## Architecture

```text
React / Vite → Fastify serverless API → Supabase repositories
     ↓                  ↓
Subscriber wallet    Stellar RPC / Horizon
     ↓                  ↓
       Soroban contracts / USDC SAC
```

The backend stages transaction metadata before the wallet signs it, then records confirmed results. The charge path uses a keeper; subscriber approval, cancellation, and checkout require subscriber signatures. Supabase persists login challenges, staging records, settlements, business records, and event cursors across serverless instances.

## Demo and deployment

- [Demo steps and current limitations](docs/demo.md)
- [Vercel deployment](docs/deploy.md)
- [Data behavior](docs/DATA.md)
- [Wallet checks](docs/WALLETS.md)

Run `npm run demo` for the live contract demonstration. It creates isolated Testnet accounts, funds the subscriber with 0.2 Testnet USDC from your configured development signer, and verifies allowance approval, a 0.1 USDC charge, early-charge rejection, and cancellation. It uses a 90-second period and writes public transaction evidence to `deployments/demo-<id>.json`. It does not automate the browser wallet flow. See [the demo guide](docs/demo.md) for prerequisites and interpretation.

**Live contract demo passed December 23, 2026:** [public transaction and balance evidence](deployments/demo-1110964434.json). Charge: `d24acef4e64b7cb84619a84ee33965b6acd2109c5d2d859f0788204f984abd1b`.

Remaining validation includes a full payment flow on the deployed app and manual checks for each supported wallet/passkey provider. Automatic maintenance scheduling must be configured separately; it is not installed by deploying the app. Distributed settlement retries and concurrent identifier allocation need further work before production use.

## License

MIT. See [LICENSE](LICENSE).
