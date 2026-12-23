# Deployment

The Vite client and Fastify API can be deployed together on Vercel. The API is exposed through the serverless handlers in `api/index.ts` and `api/[...path].ts`.

Set these environment variables in the deployment project:

- `JWT_KEY`
- `RPC_URL`
- `NETWORK_PASSPHRASE`
- `CONTRACT_ID`
- `TOKEN_ID`
- `KEEPER_SECRET`
- `CRON_SECRET`
- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`
- `USE_SUPABASE=true`

Supabase stores business records, settings, event cursors, prepared transactions, and pending settlements. Repository calls are awaited before returning responses. Keep the service role key on the server. `DB_FILE` is only used by the explicit SQLite fallback (`USE_SUPABASE=false`) and tests; it is not required for Supabase deployments.

Serverless functions do not start the local 15-second reconciliation timer. Schedule an authenticated `GET /api/cron` request from the hosting provider or an external scheduler and send the value of `CRON_SECRET` in the `x-cron-secret` header. The endpoint processes pending settlements and indexes Soroban events, then exits.

Build and preview locally with:

```sh
npm run build
npm run preview
```

Deploy the linked Vercel project with:

```sh
node scripts/env.mjs
vercel --prod --yes
```

The environment script transfers only approved server variables over stdin and generates strong JWT/cron secrets when needed. Production browser requests use the app's own origin; local development keeps port 8787. Login challenges persist in Supabase and are consumed atomically, so authentication works across serverless instances.
