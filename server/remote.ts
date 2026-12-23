import { createClient } from '@supabase/supabase-js';
import dotenv from 'dotenv';
dotenv.config({ path: process.env.ENV_FILE || '.env.local', quiet: true });
dotenv.config({ quiet: true });

export type Plan = { id: string; name: string; amount: number; currency: string; interval: string; cycles: number; subscribers: number; status: string; chain_id?: number };
export type Sub = { id: string; plan: string; mail: string; state: string; next: string; used: number; chain_id?: number; subscriber?: string | null };
export type Act = { id: string; kind: string; title: string; detail: string; amount: string; time: string; hash: string };
export type Receipt = { id: string; hash: string; kind: string; ledger: number; data: string; time: string };

const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY;
export const remoteEnabled = Boolean(url && key && process.env.USE_SUPABASE !== 'false' && process.env.NODE_ENV !== 'test');
const client = url && key ? createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } }) : null;
const requireClient = () => { if (!client) throw new Error('Supabase is not configured'); return client; };
const unwrap = <T>(result: { data: T | null; error: { message: string } | null }) => { if (result.error) throw new Error(result.error.message); return result.data as T; };

// Login challenges share the expiring staging table, with a separate namespace.
export const remoteChallenge = {
  async set(addr: string, value: { message: string; expires: number }) {
    unwrap(await requireClient().from('preparations').upsert({ hash: `auth:${addr}`, owner: addr, kind: 'auth', data: value, expires: value.expires }));
  },
  async get(addr: string): Promise<{ message: string; expires: number } | undefined> {
    const row = unwrap(await requireClient().from('preparations').select('data').eq('hash', `auth:${addr}`).eq('kind', 'auth').gt('expires', Date.now()).maybeSingle()) as { data: { message: string; expires: number } } | null;
    return row?.data;
  },
  async consume(addr: string, message: string): Promise<boolean> {
    const rows = unwrap(await requireClient().from('preparations').delete().eq('hash', `auth:${addr}`).eq('kind', 'auth').eq('data->>message', message).gt('expires', Date.now()).select('hash')) as unknown[];
    return rows.length === 1;
  },
};

export const remotePlan = {
  all: async (): Promise<Plan[]> => {
    const db = requireClient();
    const rows = unwrap(await db.from('plans').select('*').order('id', { ascending: false }));
    const subs = unwrap(await db.from('subscriptions').select('plan')) as { plan: string }[];
    const counts = new Map<string, number>(); subs.forEach((s) => counts.set(s.plan, (counts.get(s.plan) || 0) + 1));
    return (rows as Plan[]).map((p) => ({ ...p, subscribers: counts.get(p.id) || 0 }));
  },
  nextChainId: async () => { const db = requireClient(); const rows = unwrap(await db.from('plans').select('chain_id').not('chain_id', 'is', null)); return Math.max(0, ...(rows as { chain_id?: number }[]).map((r) => Number(r.chain_id) || 0)) + 1; },
  add: async (p: Plan) => { const db = requireClient(); const chain_id = p.chain_id ?? await remotePlan.nextChainId(); unwrap(await db.from('plans').insert({ ...p, chain_id, subscribers: 0 })); return { ...p, chain_id }; },
  get: async (id: string) => { const db = requireClient(); const p = unwrap(await db.from('plans').select('*').eq('id', id).maybeSingle()); if (!p) return undefined as unknown as Plan; const result = await db.from('subscriptions').select('id', { count: 'exact', head: true }).eq('plan', id); unwrap(result); const count = result.count; return { ...(p as Plan), subscribers: Number(count || 0) }; },
  update: async (id: string, data: { name?: string; interval?: string; cycles?: number; status?: string }) => { const db = requireClient(); unwrap(await db.from('plans').update(data).eq('id', id)); },
  deploy: async (p: Plan) => { const db = requireClient(); unwrap(await db.from('plans').update({ name: p.name, amount: p.amount, interval: p.interval, cycles: p.cycles, chain_id: p.chain_id, status: p.status }).eq('id', p.id).is('chain_id', null)); },
  remove: async (id: string) => { const db = requireClient(); unwrap(await db.from('plans').delete().eq('id', id)); },
};

export const remoteSub = {
  all: async (): Promise<Sub[]> => { const db = requireClient(); return unwrap(await db.from('subscriptions').select('*').order('id', { ascending: false })) as Sub[]; },
  nextChainId: async () => { const db = requireClient(); const rows = unwrap(await db.from('subscriptions').select('chain_id').not('chain_id', 'is', null)); return Math.max(0, ...(rows as { chain_id?: number }[]).map((r) => Number(r.chain_id) || 0)) + 1; },
  get: async (id: string) => { const db = requireClient(); return unwrap(await db.from('subscriptions').select('*').eq('id', id).maybeSingle()) as unknown as Sub; },
  add: async (s: Sub) => { const db = requireClient(); const chain_id = s.chain_id ?? await remoteSub.nextChainId(); unwrap(await db.from('subscriptions').insert({ ...s, chain_id })); },
  bySubscriber: async (addr: string) => { const db = requireClient(); return unwrap(await db.from('subscriptions').select('*').eq('subscriber', addr).order('id', { ascending: false })) as Sub[]; },
  activate: async (id: string) => { const db = requireClient(); unwrap(await db.from('subscriptions').update({ state: 'Active' }).eq('id', id)); },
  bump: async (id: string) => { const item = await remoteSub.get(id); if (!item) return; const days = item.plan && (await remotePlan.get(item.plan))?.interval === 'Weekly' ? 7 : (await remotePlan.get(item.plan))?.interval === 'Yearly' ? 365 : 30; const next = new Date(new Date(item.next).getTime() + days * 86400000).toISOString(); const db = requireClient(); unwrap(await db.from('subscriptions').update({ used: Number(item.used || 0) + 1, next }).eq('id', id)); },
  cancel: async (id: string) => { const db = requireClient(); unwrap(await db.from('subscriptions').update({ state: 'Cancelled' }).eq('id', id)); },
};

export const remoteAct = { all: async (): Promise<Act[]> => { const db = requireClient(); return unwrap(await db.from('activities').select('*').order('time', { ascending: false })) as Act[]; }, add: async (a: Act) => { const db = requireClient(); unwrap(await db.from('activities').upsert(a, { onConflict: 'id', ignoreDuplicates: true })); } };
export const remoteNotification = { all: async () => { const db = requireClient(); return unwrap(await db.from('notifications').select('*').order('created', { ascending: false })); }, unread: async () => { const db = requireClient(); const result = await db.from('notifications').select('id', { count: 'exact', head: true }).eq('read', false); unwrap(result); return result.count || 0; }, add: async (id: string, title: string, detail: string) => { const db = requireClient(); unwrap(await db.from('notifications').upsert({ id, title, detail, read: false }, { onConflict: 'id', ignoreDuplicates: true })); }, read: async (id: string) => { const db = requireClient(); unwrap(await db.from('notifications').update({ read: true }).eq('id', id)); }, readAll: async () => { const db = requireClient(); unwrap(await db.from('notifications').update({ read: true }).eq('read', false)); } };
export const remoteReceipt = { all: async (): Promise<Receipt[]> => { const db = requireClient(); const rows = unwrap(await db.from('receipts').select('*').order('ledger', { ascending: false })); return (rows as any[]).map((r) => ({ ...r, data: typeof r.data === 'string' ? r.data : JSON.stringify(r.data) })); }, latestLedger: async () => { const rows = await remoteReceipt.all(); return rows.reduce((max, r) => Math.max(max, Number(r.ledger) || 0), 0); }, add: async (r: Receipt) => { const db = requireClient(); unwrap(await db.from('receipts').upsert({ ...r, data: JSON.parse(r.data || '{}') }, { onConflict: 'id', ignoreDuplicates: true })); }, removeFallback: async (hash: string) => { const db = requireClient(); unwrap(await db.from('receipts').delete().eq('id', `tx-${hash}`)); }, hasHash: async (hash: string) => { const db = requireClient(); return Boolean((unwrap(await db.from('receipts').select('id').eq('hash', hash).limit(1)) as unknown[]).length); }, updateByHash: async (r: Receipt) => { const db = requireClient(); unwrap(await db.from('receipts').update({ kind: r.kind, ledger: r.ledger, data: JSON.parse(r.data || '{}'), time: r.time }).eq('hash', r.hash)); } };
export const remoteEventTombstone = { add: async (hash: string) => { const db = requireClient(); unwrap(await db.from('event_tombstones').upsert({ hash }, { onConflict: 'hash', ignoreDuplicates: true })); }, has: async (hash: string) => { const db = requireClient(); return Boolean((unwrap(await db.from('event_tombstones').select('hash').eq('hash', hash).limit(1)) as unknown[]).length); } };
export const remoteMerchant = { get: async () => { const db = requireClient(); return unwrap(await db.from('merchants').select('name,role,tag').eq('id', 'main').maybeSingle()) as { name: string; role: string; tag: string }; }, setName: async (name: string) => { const db = requireClient(); unwrap(await db.from('merchants').upsert({ id: 'main', name, role: 'Merchant account', tag: name.split(/\s+/).map((word) => word[0]).join('').slice(0, 2).toUpperCase() })); } };
export const remoteSetting = { all: async () => { const db = requireClient(); const rows = unwrap(await db.from('settings').select('*')); return Object.fromEntries((rows as { key: string; value: string }[]).map((r) => [r.key, r.value])); }, set: async (key: string, value: string) => { const db = requireClient(); unwrap(await db.from('settings').upsert({ key, value })); } };
export const remoteMetric = { get: async (w: { bal: number | null; cur: string; net?: string } = { bal: null, cur: 'USDC' }) => { const plans = await remotePlan.all(); const subs = await remoteSub.all(); const active = subs.filter((s) => s.state === 'Active').map((s) => ({ s, p: plans.find((p) => p.id === s.plan) })).filter((x) => x.p && (!x.p.cycles || x.s.used < x.p.cycles)); const rows = await remoteReceipt.all(); let collected = 0; let confirmedCharges = 0; for (const row of rows.filter((r) => r.kind === 'charge' && r.ledger > 0)) { try { const parsed = JSON.parse(row.data) as any; const amount = Array.isArray(parsed.topics) && parsed.value !== undefined ? Number(parsed.value) / 10_000_000 : Number(String(parsed.amount || '').match(/\d+(?:\.\d+)?/)?.[0] || 0); if (amount > 0) { collected += amount; confirmedCharges += 1; } } catch {} } const failedCharges = (await remoteAct.all()).filter((a) => a.kind === 'fail').length; return { mrr: active.reduce((sum, { p }) => sum + Number(p!.amount) * (p!.interval === 'Weekly' ? 52 / 12 : p!.interval === 'Yearly' ? 1 / 12 : 1), 0), subs: active.length, rate: confirmedCharges + failedCharges ? Math.round(confirmedCharges / (confirmedCharges + failedCharges) * 1000) / 10 : 0, bal: w.bal, cur: w.cur, net: w.net, collected: Math.round(collected * 1e7) / 1e7, confirmedCharges, activePlans: plans.filter((p) => p.status === 'Active' && p.chain_id).length, failedCharges }; } };
export const remoteSettlement = { add: async (hash: string, kind: string, data: unknown) => { const db = requireClient(); unwrap(await db.from('settlements').upsert({ hash, kind, data, done: false }, { onConflict: 'hash', ignoreDuplicates: true })); }, get: async (hash: string) => { const db = requireClient(); const row: any = unwrap(await db.from('settlements').select('*').eq('hash', hash).maybeSingle()); return row ? { ...row, data: JSON.stringify(row.data) } : undefined; }, pending: async () => { const db = requireClient(); return unwrap(await db.from('settlements').select('hash').eq('done', false)) as { hash: string }[]; }, finish: async (hash: string, apply: () => Promise<void> | void) => { const row = await remoteSettlement.get(hash); if (row && !row.done) { await apply(); const db = requireClient(); unwrap(await db.from('settlements').update({ done: true }).eq('hash', hash)); } } };
export const remotePreparation = { add: async (hash: string, owner: string, kind: string, data: unknown) => { const db = requireClient(); unwrap(await db.from('preparations').upsert({ hash, owner, kind, data, expires: Date.now() + 180000 })); }, get: async (hash: string) => { const db = requireClient(); const row: any = unwrap(await db.from('preparations').select('*').eq('hash', hash).gt('expires', Date.now()).maybeSingle()); return row ? { ...row, data: JSON.stringify(row.data) } : undefined; } };
