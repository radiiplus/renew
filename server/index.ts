import dotenv from 'dotenv';
import crypto from 'node:crypto';
import { challenge as loginChallenge } from './auth.js';
dotenv.config({ path: process.env.ENV_FILE || '.env.local', quiet: true });
dotenv.config({quiet:true});
import Fastify from 'fastify';
import cors from '@fastify/cors';
import jwt from '@fastify/jwt';
import { plan, sub, act, metric, merchant, receipt, setting, notification, settlement, preparation } from './db.js';
import { chain, ChainError, txStatus, readMandate, readSession, diagnostics } from './chain.js';
import { indexEvents, indexedActivity } from './indexer.js';
import { runtime, loadSettings } from './config.js';
import { overview } from './overview.js';
import { Address, Horizon, Keypair, nativeToScVal, rpc, scValToNative, StrKey, TransactionBuilder, Operation } from '@stellar/stellar-sdk';

const app = Fastify({ logger: process.env.NODE_ENV !== 'test' });
app.addHook('onReady', loadSettings);
app.register(cors, { origin: true });
app.register(jwt, { secret: process.env.JWT_KEY || 'renew-dev-key-change-me' });

const horizon = () => { const server = new Horizon.Server(process.env.HORIZON_URL || 'https://horizon-testnet.stellar.org'); server.httpClient.defaults.timeout = 10000; return server; };
const rpcServer = () => new rpc.Server(runtime().rpc, {timeout: 10000, allowHttp: runtime().rpc.startsWith('http://')});
const nowIso = () => new Date().toISOString();
const uniqueId = (prefix: string) => `${prefix}-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

app.get('/api/overview', { preHandler: async (request, reply) => {
  try { await request.jwtVerify(); } catch { return reply.code(401).send({error:'Authentication required'}); }
} }, async () => overview());

async function liveWallet(addr: string) {
  let classic: number | null = null; let xlm: number | null = null; let sac: number | null = null;
  const errors: string[] = [];
  try {
    const account = await horizon().loadAccount(addr);
    classic = account.balances.filter((b: any) => b.asset_type !== 'native' && b.asset_code === 'USDC' && (!process.env.USDC_ISSUER || b.asset_issuer === process.env.USDC_ISSUER)).reduce((n: number, b: any) => n + Number(b.balance), 0);
    xlm = Number(account.balances.find((b: any) => b.asset_type === 'native')?.balance || 0);
  } catch (error: any) {
    // A valid but unfunded account is a zero balance, not an unavailable read.
    if (Number(error?.response?.status || error?.status || 0) === 404) {
      classic = 0; xlm = 0;
    } else errors.push('Horizon balance unavailable');
  }
  try {
    const server = rpcServer();
    const keeper = process.env.KEEPER_SECRET || process.env.SIGNER_SECRET;
    if (!keeper) throw new Error('A funded balance reader is not configured');
    const source = await server.getAccount(Keypair.fromSecret(keeper).publicKey());
    const tx = new TransactionBuilder(source, { fee: '1000000', networkPassphrase: runtime().passphrase }).addOperation(Operation.invokeContractFunction({ contract: runtime().token, function: 'balance', args: [Address.fromString(addr).toScVal()] })).setTimeout(60).build();
    const sim = await server.simulateTransaction(tx);
    if (rpc.Api.isSimulationError(sim) || !sim.result?.retval) throw new Error('Balance simulation failed');
    sac = Number(scValToNative(sim.result.retval)) / 10_000_000;
  } catch { errors.push('Soroban token balance unavailable'); }
  // Zero is a real balance. Fall back to a verified classic USDC trustline when SAC is unavailable.
  const balanceSource = sac !== null ? 'sac' : classic !== null ? 'classic' : null;
  return { addr, net: 'Stellar Testnet', bal: sac ?? classic, cur: 'USDC', xlm, classic, sac, balanceSource, unavailable: balanceSource === null, errors };
}

const auth = async (request: any, reply: any) => { try { await request.jwtVerify(); } catch { return reply.code(401).send({ ok: false, error: 'Authentication required' }); } };
const userAddress = (request: any) => String(request.user?.addr || request.user?.sub || '');
const tokenAddress = () => runtime().token;
const intervalSeconds = (value: unknown) => value === 'Weekly' ? 604800 : value === 'Yearly' ? 31536000 : 2592000;

app.get('/api/status', { preHandler: auth }, async () => {
  let keeper = false;
  try { if (process.env.KEEPER_SECRET) { Keypair.fromSecret(process.env.KEEPER_SECRET); keeper = true; } } catch { /* invalid configuration */ }
  const base = { checked: nowIso(), keeper, contract: Boolean(runtime().contract) };
  try { const health = await rpcServer().getHealth(); return { ...base, rpc: health.status === 'healthy' }; }
  catch { return { ...base, rpc: false, error: 'Stellar RPC could not be reached' }; }
});


async function logActivity(entry: { id?: string; kind: string; title: string; detail: string; amount?: string; hash?: string }) {
  try {
    await act.add({ id: entry.id || uniqueId('evt'), kind: entry.kind, title: entry.title, detail: entry.detail, amount: entry.amount || '—', time: nowIso(), hash: entry.hash || '' });
  } catch (error) { app.log.warn({ error }, 'Unable to record activity'); }
}
async function notify(id: string, title: string, detail: string) {
  try { await notification.add(id, title, detail); } catch (error) { app.log.warn({ error }, 'Unable to record notification'); }
}

async function stage(raw: string, owner: string, kind: string, data: Record<string, unknown>) {
  const tx = TransactionBuilder.fromXDR(raw, runtime().passphrase);
  await preparation.add(Buffer.from(tx.hash()).toString('hex'), owner, kind, data);
}

async function submit(raw: string, owner: string, kind: string, id?: string) {
  let hash: string;
  try { hash = Buffer.from(TransactionBuilder.fromXDR(raw, runtime().passphrase).hash()).toString('hex'); }
  catch { throw new ChainError('Invalid signed transaction', 400); }
  const prepared = await preparation.get(hash);
  if (!prepared || prepared.owner !== owner || prepared.kind !== kind) throw new ChainError('Prepare this transaction with the connected wallet before submitting it.', 409);
  const data = JSON.parse(prepared.data);
  if (id && data.id !== id) throw new ChainError('The signed transaction belongs to another subscription.', 409);
  const previous = await settlement.get(hash);
  const tx = previous ? await chain.txStatus(hash) : await chain.submitSigned(raw);
  await settlement.add(hash, kind, data);
  await settle(tx);
  return { tx, data };
}

async function settle(tx: {hash: string; state: string; ledger?: number}) {
  if (tx.state !== 'confirmed' && tx.state !== 'failed') return;
  await settlement.finish(tx.hash, async () => {
    const saved = (await settlement.get(tx.hash))!;
    const data = JSON.parse(saved.data);
    if (tx.state === 'failed') {
      await logActivity({ id: `failed-${tx.hash}`, kind: saved.kind === 'charge' ? 'fail' : 'other', title: 'Transaction failed', detail: `${saved.kind} · rejected by Stellar`, hash: tx.hash });
      return;
    }
    let title: string; let detail: string; let amount = '—';
    if (saved.kind === 'plan') {
      if (!await plan.get(data.id)) await plan.add(data);
      else if (!(await plan.get(data.id))?.chain_id) await plan.deploy(data);
      title = 'Plan deployed'; detail = `${data.name} · ${data.amount} USDC / ${String(data.interval).toLowerCase()}`;
    } else if (saved.kind === 'sub') {
      if (!await sub.get(data.id)) await sub.add(data);
      title = 'Subscription created'; detail = `${data.mail} · ${(await plan.get(data.plan))?.name || data.plan} · awaiting allowance approval`;
    } else if (saved.kind === 'account_execute') {
      title = 'Smart-account execution';
      detail = `${data.amount} units sent to ${String(data.to).slice(0, 8)}…`;
    } else {
      const item = await sub.get(data.id);
      if (!item) throw new Error('Subscription missing during transaction settlement');
      const p = await plan.get(item.plan);
      detail = `${item.mail} · ${p?.name || item.plan}`;
      if (saved.kind === 'charge') {
        await sub.bump(item.id); title = 'Charge confirmed'; amount = `+${Number(p?.amount || 0).toFixed(2)} USDC`;
      } else if (saved.kind === 'approve') {
        await sub.activate(item.id); title = 'Mandate approved';
      } else if (saved.kind === 'cancel') {
        await sub.cancel(item.id); title = 'Subscription cancelled';
      } else {
        title = 'Allowance revoked';
      }
    }
    const time = nowIso();
    await act.add({ id: `chain-${tx.hash}`, kind: saved.kind, title, detail, amount, hash: tx.hash, time });
    await receipt.add({ id: `tx-${tx.hash}`, hash: tx.hash, kind: saved.kind, ledger: Number(tx.ledger || 0), data: JSON.stringify({ ...data, amount, title, detail, source: 'confirmed-transaction' }), time });
    await notification.add(`chain-${tx.hash}`, title, detail);
  });
}

app.get('/api/health', async () => ({ ok: true, network: 'Stellar Testnet' }));
app.get('/api/chain', { preHandler: auth }, async () => ({ ok: Boolean(runtime().contract && process.env.KEEPER_SECRET), ...chain.config(), model: 'keeper-submit/subscriber-sign' }));
app.get('/api/account', { preHandler: auth }, async () => ({ ok: Boolean(process.env.ACCOUNT_ID), account: process.env.ACCOUNT_ID || '', model: 'owner-plus-session', methods: ['init', 'delegate', 'revoke', 'execute'] }));
app.get('/api/account/session', { preHandler: auth }, async (request, reply) => {
  const delegate = String((request.query as { delegate?: string })?.delegate || '').trim();
  try { return await readSession(delegate); }
  catch (e) { const err = e as ChainError; return reply.code(err.code || 422).send({ ok: false, error: err.message }); }
});
app.post('/api/account/execute/prepare', { preHandler: auth }, async (request, reply) => {
  const account = process.env.ACCOUNT_ID || '';
  const source = userAddress(request);
  const body = (request.body || {}) as { token?: string; to?: string; amount?: number | string };
  if (!account) return reply.code(422).send({ ok: false, error: 'Smart-account contract is not configured.' });
  if (!StrKey.isValidEd25519PublicKey(source) || !StrKey.isValidEd25519PublicKey(String(body.to || ''))) return reply.code(400).send({ ok: false, error: 'A valid caller and destination address are required.' });
  const amount = Number(body.amount);
  if (!Number.isFinite(amount) || amount <= 0) return reply.code(400).send({ ok: false, error: 'Amount must be greater than zero.' });
  const token = String(body.token || tokenAddress());
  if (!StrKey.isValidContract(token)) return reply.code(400).send({ ok: false, error: 'A valid token contract is required.' });
  try {
    const prepared = await chain.prepare(source, 'execute', [Address.fromString(source).toScVal(), Address.fromString(token).toScVal(), Address.fromString(String(body.to)).toScVal(), nativeToScVal(Math.round(amount * 10_000_000), { type: 'i128' })], account);
    await stage(prepared.xdr, source, 'account_execute', { account, caller: source, token, to: String(body.to), amount });
    return { ...prepared, account, caller: source, token, to: String(body.to), amount };
  } catch (e) { const err = e as ChainError; return reply.code(err.code || 422).send({ ok: false, error: err.message }); }
});
app.post('/api/account/execute', { preHandler: auth }, async (request, reply) => {
  const body = (request.body || {}) as { signedXdr?: string; xdr?: string };
  const raw = body.signedXdr || body.xdr || '';
  if (!raw) return reply.code(400).send({ ok: false, error: 'Sign the smart-account execution in the connected wallet and submit signedXdr.' });
  try {
    const { tx, data } = await submit(raw, userAddress(request), 'account_execute');
    return { ...tx, account: data.account, to: data.to, amount: data.amount };
  } catch (e) { const err = e as ChainError; return reply.code(err.code || 503).send({ ok: false, error: err.message }); }
});
app.get('/api/diagnostics', { preHandler: auth }, async () => diagnostics());

app.post('/api/auth/challenge', async (request, reply) => { const addr = String((request.body as { addr?: string })?.addr || ''); if (!StrKey.isValidEd25519PublicKey(addr)) return reply.code(400).send({ ok: false, error: 'Valid wallet address is required' }); const nonce = crypto.randomBytes(24).toString('hex'); const message = `Renew login\nAddress: ${addr}\nNonce: ${nonce}`; await loginChallenge.set(addr, { message, expires: Date.now() + 120000 }); return { message, expires: Date.now() + 120000 }; });
app.post('/api/auth', async (request, reply) => { const body = request.body as { addr?: string; message?: string; signature?: string }; if (!body?.addr || !body.message || !body.signature) return reply.code(400).send({ ok: false, error: 'Wallet signature challenge is required' }); const challenge = await loginChallenge.get(body.addr); if (!challenge || challenge.message !== body.message || challenge.expires < Date.now()) return reply.code(401).send({ ok: false, error: 'Challenge expired or invalid' }); try { const signature = /^[0-9a-f]+$/i.test(body.signature) ? Buffer.from(body.signature, 'hex') : Buffer.from(body.signature, 'base64'); if (!Keypair.fromPublicKey(body.addr).verifyMessage(body.message, signature) && !Keypair.fromPublicKey(body.addr).verify(Buffer.from(body.message), signature)) throw new Error('invalid'); if (!await loginChallenge.consume(body.addr, body.message)) return reply.code(401).send({ ok: false, error: 'Challenge expired or invalid' }); return { ok: true, token: app.jwt.sign({ sub: body.addr, addr: body.addr }), addr: body.addr }; } catch { return reply.code(401).send({ ok: false, error: 'Invalid wallet signature' }); } });

app.get('/api/wallet', { preHandler: auth }, async (request, reply) => { try { return await liveWallet(userAddress(request)); } catch { return reply.code(502).send({ ok: false, error: 'Unable to read wallet from Horizon' }); } });
app.get('/api/wallet/providers', { preHandler: auth }, async () => ({
  providers: [
    { id: 'varial', name: 'Freighter / Varial', kind: 'extension' },
    { id: 'lobstr', name: 'LOBSTR', kind: 'extension' },
    { id: 'xbull', name: 'xBull', kind: 'extension' },
    { id: 'albedo', name: 'Albedo', kind: 'web' },
    { id: 'rabet', name: 'Rabet', kind: 'extension' },
    { id: 'ghostsig', name: 'GHOSTSIG passkey wallet', kind: 'passkey' },
  ],
  kit: '@creit.tech/stellar-wallets-kit',
  network: 'TESTNET',
}));

const settingsView = async () => ({ ...await setting.all(), ...runtime(), signer: 'keeper' });
app.get('/api/settings', { preHandler: auth }, async () => settingsView());
app.patch('/api/settings', { preHandler: auth }, async (request, reply) => {
  const body = (request.body || {}) as Record<string, unknown>;
  if (body.network !== undefined && body.network !== 'TESTNET') return reply.code(400).send({ error: 'This deployment and wallet signer support TESTNET only.' });
  if (body.rpc !== undefined) {
    try { const url = new URL(String(body.rpc)); if (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost','127.0.0.1'].includes(url.hostname))) throw new Error(); }
    catch { return reply.code(400).send({ error: 'RPC must use HTTPS (HTTP is allowed for localhost).' }); }
  }
  if (body.token !== undefined && !StrKey.isValidContract(String(body.token))) return reply.code(400).send({ error: 'Enter a valid token contract address.' });
  if (body.token !== undefined && body.token !== runtime().token && (await plan.all()).length) return reply.code(409).send({ error: 'Existing plans are bound to the current token. Use a separate deployment to change tokens.' });
  for (const key of ['rpc','token']) if (typeof body[key] === 'string') await setting.set(key,String(body[key]).trim());
  await loadSettings();
  return settingsView();
});
app.get('/api/merchant', { preHandler: auth }, async () => await merchant.get());
app.patch('/api/merchant', { preHandler: auth }, async (request, reply) => {
  const name = String((request.body as { name?: string })?.name || '').trim();
  if (!name) return reply.code(400).send({ ok: false, error: 'Workspace name is required' });
  if (name.length > 60) return reply.code(400).send({ ok: false, error: 'Workspace name must be 60 characters or fewer' });
  await merchant.setName(name);
  return await merchant.get();
});
app.get('/api/metrics', { preHandler: auth }, async () => await metric.get());

app.get('/api/plans', { preHandler: auth }, async () => await plan.all());
app.patch('/api/plans/:id', { preHandler: auth }, async (request, reply) => {
  const id = (request.params as { id: string }).id; const current = await plan.get(id); if (!current) return reply.code(404).send({ ok: false, error: 'Plan not found' });
  const body = request.body as { name?: string; amount?: number; interval?: string; cycles?: number };
  if (body.amount !== undefined && Number(body.amount) !== Number(current.amount)) return reply.code(409).send({ ok: false, error: 'On-chain plan amounts are immutable; create a replacement plan' });
  if (body.name !== undefined && !body.name.trim()) return reply.code(400).send({ ok: false, error: 'Plan name cannot be empty' });
  if (body.interval !== undefined && body.interval !== current.interval) return reply.code(409).send({ error: 'On-chain billing intervals are immutable; create a replacement plan' });
  if (body.cycles !== undefined && Number(body.cycles) !== current.cycles) return reply.code(409).send({ error: 'On-chain cycle caps are immutable; create a replacement plan' });
  if (body.interval !== undefined && !['Weekly', 'Monthly', 'Yearly'].includes(body.interval)) return reply.code(400).send({ ok: false, error: 'Interval must be Weekly, Monthly or Yearly' });
  if (body.cycles !== undefined && (!Number.isFinite(Number(body.cycles)) || Number(body.cycles) < 0)) return reply.code(400).send({ ok: false, error: 'Maximum cycles must be zero or a positive integer' });
  await plan.update(id, { name: body.name?.trim(), interval: body.interval, cycles: body.cycles === undefined ? undefined : Math.floor(Math.max(0, Number(body.cycles))) });
  const updated = await plan.get(id);
  await logActivity({ id: `plan-update-${Date.now()}`, kind: 'update', title: 'Plan updated', detail: `${updated.name} · billing metadata updated` });
  return updated;
});
app.delete('/api/plans/:id', { preHandler: auth }, async (request, reply) => {
  const id = (request.params as { id: string }).id; const current = await plan.get(id); if (!current) return reply.code(404).send({ ok: false, error: 'Plan not found' });
  if (Number(current.subscribers) > 0) { await plan.update(id, { status: 'Archived' }); await logActivity({ id: `plan-archive-${Date.now()}`, kind: 'update', title: 'Plan archived', detail: `${current.name} · kept because subscribers are attached` }); return { ok: true, archived: true, reason: 'Plan has subscribers' }; }
  await plan.remove(id); await logActivity({ id: `plan-delete-${Date.now()}`, kind: 'update', title: 'Plan deleted', detail: `${current.name} · removed from the workspace` }); return { ok: true, deleted: true };
});
app.post('/api/plans/:id/archive', { preHandler: auth }, async (request, reply) => { const id = (request.params as { id: string }).id; const current = await plan.get(id); if (!current) return reply.code(404).send({ ok: false, error: 'Plan not found' }); await plan.update(id, { status: 'Archived' }); await logActivity({ id: `plan-archive-${Date.now()}`, kind: 'update', title: 'Plan archived', detail: `${current.name} · closed to new subscribers` }); return { ok: true, plan: await plan.get(id) }; });

app.get('/api/activity', { preHandler: auth }, async () => {
  try {
    // Maintenance indexes events; reads must not launch untracked serverless work.
    const indexed = await indexedActivity(false);
    if (indexed.length) {
      // On-chain contract events are the ledger. Off-chain events that the
      // contract does not emit (allowance approval/revocation, failures, metadata
      // updates) are merged in so they remain visible and filterable.
      const local = (await act.all() as any[]).filter((item: any) => indexed.some((event: any) => event.hash && event.hash === item.hash && event.kind === item.kind) === false);
      return [...local, ...indexed];
    }
    return await act.all();
  } catch (error) { app.log.warn({ error }, 'Soroban event indexing failed'); return await act.all(); }
});
app.get('/api/notifications', { preHandler: auth }, async () => ({ items: await notification.all(), unread: await notification.unread() }));
app.post('/api/notifications/read', { preHandler: auth }, async (request) => { const id = (request.body as { id?: string })?.id; if (id) await notification.read(id); else await notification.readAll(); return { ok: true, unread: await notification.unread() }; });
app.get('/api/receipts', { preHandler: auth }, async () => await receipt.all());

app.get('/api/subs', { preHandler: auth }, async () => await sub.all());
app.get('/api/my/subs', { preHandler: auth }, async (request) => {
  const items: any[] = await sub.bySubscriber(userAddress(request));
  return Promise.all(items.map(async (item) => ({ ...item, plan: await plan.get(item.plan) || null })));
});
app.get('/api/sub/:id/onchain', { preHandler: auth }, async (request, reply) => {
  const item = await sub.get((request.params as { id: string }).id); if (!item) return reply.code(404).send({ ok: false, error: 'Subscription not found' });
  if (!item.chain_id) return { available: false, reason: 'This subscription has no on-chain id.', sub: item.id };
  const data = await readMandate(Number(item.chain_id));
  return { sub: item.id, chainId: Number(item.chain_id), ...data };
});

app.post('/api/plans/prepare', { preHandler: auth }, async (request, reply) => {
  const body = request.body as { id?: string; name?: string; amount?: number; interval?: string; cycles?: number };
  const existing = body?.id ? await plan.get(body.id) : undefined;
  if (body?.id && (!existing || existing.chain_id)) return reply.code(409).send({ error: 'Only an undeployed saved plan can be published.' });
  if (!body?.name?.trim() || body.name.trim().length > 60 || !Number.isFinite(Number(body.amount)) || Number(body.amount) <= 0 || Number(body.amount) > 1000000 || !['Weekly','Monthly','Yearly'].includes(String(body.interval)) || !Number.isInteger(body.cycles) || Number(body.cycles) < 0 || Number(body.cycles) > 999) return reply.code(400).send({ ok: false, error: 'Name and amount are required' });
  try {
    const source = userAddress(request); const chainId = await plan.nextChainId();
    const prepared = await chain.prepare(source, 'plan', [nativeToScVal(chainId, { type: 'u32' }), Address.fromString(source).toScVal(), Address.fromString(tokenAddress()).toScVal(), nativeToScVal(Math.round(Number(body.amount) * 10_000_000), { type: 'i128' }), nativeToScVal(intervalSeconds(body.interval), { type: 'u64' }), nativeToScVal(Number(body.cycles) || 0, { type: 'u32' })]);
    await stage(prepared.xdr, source, 'plan', { id: existing?.id || crypto.randomUUID(), name: body.name.trim(), amount: Number(body.amount), currency: 'USDC', interval: body.interval, cycles: Number(body.cycles), subscribers: 0, status: 'Active', chain_id: chainId });
    return { ...prepared, chainId };
  } catch (e) { const err = e as ChainError; return reply.code(err.code || 422).send({ ok: false, error: err.message }); }
});
app.post('/api/plans', { preHandler: auth }, async (request, reply) => {
  try {
    const raw = (request.body as {signedXdr?:string})?.signedXdr || '';
    const { tx, data } = await submit(raw, userAddress(request), 'plan');
    return reply.code(tx.state === 'confirmed' ? 201 : 202).send({ ...data, tx });
  } catch (e) { const err = e as ChainError; return reply.code(err.code || 422).send({ error: err.message }); }
});

// Checkout terms are public; signing and subscription records require a session.
app.get('/api/checkout/:id', async (request, reply) => {
  const item = await plan.get((request.params as {id:string}).id);
  if (!item) return reply.code(404).send({ error: 'Plan not found' });
  return { plan: item, merchant: await merchant.get() };
});

app.post('/api/checkout/prepare', { preHandler: auth }, async (request, reply) => {
  const body = request.body as { planId?: string; email?: string }; const item = body?.planId ? await plan.get(body.planId) : undefined;
  if (!item || !body.email) return reply.code(400).send({ ok: false, error: 'Plan and email are required' });
  if (!emailPattern.test(body.email)) return reply.code(400).send({ ok: false, error: 'Enter a valid email address' });
  if (!item.chain_id) return reply.code(409).send({ error: 'The merchant must deploy this plan on Stellar before checkout is available.' });
  if (item.status !== 'Active') return reply.code(409).send({ ok: false, error: 'This plan is no longer accepting new subscribers' });
  try { const source = userAddress(request); const chainId = await sub.nextChainId(); const prepared = await chain.prepare(source, 'sub', [nativeToScVal(chainId, { type: 'u32' }), nativeToScVal(Number(item.chain_id), { type: 'u32' }), Address.fromString(source).toScVal()]); await stage(prepared.xdr, source, 'sub', { id: crypto.randomUUID(), plan: item.id, mail: body.email, state: 'Pending', next: new Date(Date.now()+intervalSeconds(item.interval)*1000).toISOString(), used: 0, chain_id: chainId, subscriber: source }); return { ...prepared, chainId, planId: item.id, email: body.email }; }
  catch (e) { const err = e as ChainError; return reply.code(err.code || 422).send({ ok: false, error: err.message }); }
});
app.post('/api/checkout/complete', { preHandler: auth }, async (request, reply) => {
  try {
    const { tx, data } = await submit((request.body as {signedXdr?:string})?.signedXdr || '', userAddress(request), 'sub');
    return { ...tx, id: data.id, chainId: data.chain_id };
  } catch (e) { const err = e as ChainError; return reply.code(err.code || 422).send({ error: err.message }); }
});

app.post('/api/sub/:id/approve/prepare', { preHandler: auth }, async (request, reply) => {
  const item = await sub.get((request.params as { id: string }).id); const source = userAddress(request); const p = item && await plan.get(item.plan);
  if (!item || !p) return reply.code(404).send({ ok: false, error: 'Subscription not found' });
  if (item.subscriber !== source) return reply.code(403).send({ error: 'Only the subscriber can approve this allowance.' });
  try {
    const remaining = Math.max(1, Number(p.cycles) ? Number(p.cycles) - Number(item.used) : 1);
    const latest = await rpcServer().getLatestLedger();
    // A monthly mandate must not receive an allowance that expires in ~1 hour.
    // Estimate five seconds per ledger and include a one-day billing margin.
    const expires = Math.min(0xffffffff, latest.sequence + Math.ceil((intervalSeconds(p.interval) * remaining + 86400) / 5));
    const amount = BigInt(Math.round(Number(p.amount) * 10_000_000)) * BigInt(remaining);
    const prepared = await chain.prepare(source, 'approve', [Address.fromString(source).toScVal(), Address.fromString(runtime().contract).toScVal(), nativeToScVal(amount, { type: 'i128' }), nativeToScVal(expires, { type: 'u32' })], tokenAddress());
    await stage(prepared.xdr, source, 'approve', { id: item.id }); return prepared;
  }
  catch (e) { const err = e as ChainError; return reply.code(err.code || 422).send({ ok: false, error: err.message }); }
});

app.post('/api/sub/:id/charge', { preHandler: auth }, async (request, reply) => {
  const id = (request.params as { id: string }).id; const item = await sub.get(id);
  if (!item || item.state !== 'Active') return reply.code(409).send({ ok: false, error: 'Subscription is not active' });
  const planItem = await plan.get(item.plan);
  try {
    const result = await chain.charge(id);
    await settlement.add(result.hash, 'charge', { id });
    await settle(result);
    return { ...result, amount: `${Number(planItem?.amount || 0).toFixed(2)} USDC`, customer: item.mail, plan: planItem?.name || item.plan };
  } catch (e) {
    const err = e as ChainError;
    await logActivity({ id: uniqueId('fail'), kind: 'fail', title: 'Charge failed', detail: `${item.mail} · ${planItem?.name || item.plan} · ${err.message}`, amount: '—', hash: err.hash || '' });
    await notify(uniqueId('fail'), 'Charge failed', `${item.mail} · ${planItem?.name || item.plan}`);
    return reply.code(err.code || 503).send({ ok: false, error: err.message });
  }
});

app.post('/api/sub/:id/cancel/prepare', { preHandler: auth }, async (request, reply) => {
  const item = await sub.get((request.params as { id: string }).id); const source = userAddress(request);
  if (!item) return reply.code(404).send({ ok: false, error: 'Subscription not found' });
  if (item.subscriber !== source) return reply.code(403).send({ error: 'Only the subscriber can cancel this mandate.' });
  try { const prepared = await chain.prepare(source, 'cancel', [nativeToScVal(Number(item.chain_id), { type: 'u32' })]); await stage(prepared.xdr, source, 'cancel', { id: item.id }); return prepared; }
  catch (e) { const err = e as ChainError; return reply.code(err.code || 422).send({ ok: false, error: err.message }); }
});
app.post('/api/sub/:id/cancel', { preHandler: auth }, async (request, reply) => {
  const id = (request.params as { id: string }).id; const item = await sub.get(id);
  if (!item) return reply.code(404).send({ ok: false, error: 'Subscription not found' });
  const body = (request.body || {}) as { xdr?: string; signedXdr?: string };
  const raw = body.signedXdr || body.xdr;
  if (!raw) return reply.code(400).send({ ok: false, error: 'Subscriber signature required. Sign the cancel transaction in the connected wallet and submit signedXdr.' });
  try {
    const { tx } = await submit(raw, userAddress(request), 'cancel', id);
    return { ...tx, sub: id };
  } catch (e) { const err = e as ChainError; return reply.code(err.code || 503).send({ ok: false, error: err.message }); }
});

// Mandate creation follows the same model: the subscriber wallet signs it;
// the API only relays the signed transaction to Soroban.
app.post('/api/sub/:id/mandate', { preHandler: auth }, async (request, reply) => {
  const id = (request.params as { id: string }).id; const item = await sub.get(id);
  if (!item) return reply.code(404).send({ ok: false, error: 'Subscription not found' });
  const body = (request.body || {}) as { xdr?: string; signedXdr?: string };
  const raw = body.signedXdr || body.xdr;
  if (!raw) return reply.code(400).send({ ok: false, error: 'Subscriber signature required. Sign the mandate transaction in the connected wallet and submit signedXdr.' });
  try {
    const { tx } = await submit(raw, userAddress(request), 'approve', id);
    return { ...tx, sub: id };
  } catch (e) { const err = e as ChainError; return reply.code(err.code || 503).send({ ok: false, error: err.message, sub: id }); }
});

app.post('/api/sub/:id/revoke-allowance/prepare', { preHandler: auth }, async (request, reply) => {
  const item = await sub.get((request.params as { id: string }).id); const source = userAddress(request);
  if (!item) return reply.code(404).send({ ok: false, error: 'Subscription not found' });
  if (!runtime().contract) return reply.code(422).send({ ok: false, error: 'Soroban contract is not configured.' });
  if (item.subscriber !== source) return reply.code(403).send({ error: 'Only the subscriber can revoke this allowance.' });
  try {
    const latest = await rpcServer().getLatestLedger();
    const prepared = await chain.prepare(source, 'approve', [Address.fromString(source).toScVal(), Address.fromString(runtime().contract).toScVal(), nativeToScVal(0, { type: 'i128' }), nativeToScVal(latest.sequence + 1000, { type: 'u32' })], tokenAddress());
    await stage(prepared.xdr, source, 'revoke', { id: item.id }); return { ...prepared, sub: item.id, allowance: '0' };
  } catch (e) { const err = e as ChainError; return reply.code(err.code || 422).send({ ok: false, error: err.message }); }
});
app.post('/api/sub/:id/revoke-allowance', { preHandler: auth }, async (request, reply) => {
  const id = (request.params as { id: string }).id; const item = await sub.get(id);
  if (!item) return reply.code(404).send({ ok: false, error: 'Subscription not found' });
  const body = (request.body || {}) as { xdr?: string; signedXdr?: string };
  const raw = body.signedXdr || body.xdr;
  if (!raw) return reply.code(400).send({ ok: false, error: 'Subscriber signature required. Sign the allowance revocation in the connected wallet and submit signedXdr.' });
  try {
    const { tx } = await submit(raw, userAddress(request), 'revoke', id);
    return { ...tx, sub: id };
  } catch (e) { const err = e as ChainError; return reply.code(err.code || 503).send({ ok: false, error: err.message, sub: id }); }
});

app.get('/api/tx/:hash', { preHandler: auth }, async (request, reply) => {
  try { const tx = await chain.txStatus((request.params as { hash: string }).hash); await settle(tx); return tx; }
  catch (e) { const err = e as ChainError; return reply.code(err.code || 502).send({ ok: false, error: err.message }); }
});

let reconciling = false;
async function reconcile() {
  if (reconciling) return;
  reconciling = true;
  try {
    for (const {hash} of (await settlement.pending()).slice(0,20)) {
      try { await settle(await chain.txStatus(hash)); } catch (error) { app.log.warn({error}, 'Pending transaction refresh failed'); }
    }
    await indexEvents();
  } catch (error) { app.log.warn({error}, 'Event refresh failed'); }
  finally { reconciling = false; }
}

// Serverless deployments call this endpoint from an external scheduler. The
// request does bounded work and exits; no background process is kept alive.
app.get('/api/cron', async (request, reply) => {
  const expected = process.env.CRON_SECRET;
  const supplied = String(request.headers['x-cron-secret'] || '').trim();
  if (!expected || supplied !== expected) return reply.code(401).send({ ok: false, error: 'Cron authentication required' });
  if (reconciling) return { ok: true, skipped: true, reason: 'Maintenance already running' };
  await reconcile();
  return { ok: true, skipped: false };
});

const timer = process.env.VERCEL || process.env.SERVERLESS === 'true'
  ? undefined
  : setInterval(() => { void reconcile(); }, 15000);
timer?.unref();
app.addHook('onClose', async () => { if (timer) clearInterval(timer); });
export { app };
// Importing the app must stay side-effect free for serverless runtimes.
// Local development still starts the HTTP listener through this file.
if (process.env.NODE_ENV !== 'test' && !process.env.VERCEL && process.env.SERVERLESS !== 'true') {
  app.listen({ port: Number(process.env.PORT || 8787), host: '0.0.0.0' }).catch((error) => { app.log.error(error); process.exit(1); });
}
// restart
