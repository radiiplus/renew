import dotenv from 'dotenv';
import { DatabaseSync } from 'node:sqlite';
dotenv.config({ path: process.env.ENV_FILE || '.env.local', quiet: true });
dotenv.config({ quiet: true });

type Plan = { id: string; name: string; amount: number; currency: string; interval: string; cycles: number; subscribers: number; status: string; chain_id?: number };
type Sub = { id: string; plan: string; mail: string; state: string; next: string; used: number; chain_id?: number; subscriber?: string | null };
type Act = { id: string; kind: string; title: string; detail: string; amount: string; time: string; hash: string };
export type Receipt = { id: string; hash: string; kind: string; ledger: number; data: string; time: string };

// Remote deployments never open a local database file. SQLite remains available
// for tests and the explicit offline fallback.
const db = new DatabaseSync(remoteEnabled ? ':memory:' : process.env.DB_FILE || (process.env.VERCEL ? '/tmp/renew.db' : 'renew.db'));
db.exec('PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL;');
db.exec(`CREATE TABLE IF NOT EXISTS plan (id TEXT PRIMARY KEY, name TEXT NOT NULL, amount REAL NOT NULL, currency TEXT NOT NULL, interval TEXT NOT NULL, cycles INTEGER NOT NULL, status TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS sub (id TEXT PRIMARY KEY, plan TEXT NOT NULL, mail TEXT NOT NULL, state TEXT NOT NULL, next TEXT NOT NULL, used INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS act (id TEXT PRIMARY KEY, kind TEXT NOT NULL, title TEXT NOT NULL, detail TEXT NOT NULL, amount TEXT NOT NULL, time TEXT NOT NULL, hash TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS receipt (id TEXT PRIMARY KEY, hash TEXT NOT NULL, kind TEXT NOT NULL, ledger INTEGER NOT NULL, data TEXT NOT NULL, time TEXT NOT NULL);`);
db.exec('CREATE TABLE IF NOT EXISTS notification (id TEXT PRIMARY KEY, title TEXT NOT NULL, detail TEXT NOT NULL, read INTEGER NOT NULL DEFAULT 0, created TEXT NOT NULL);');
db.exec('CREATE TABLE IF NOT EXISTS event_tombstone (hash TEXT PRIMARY KEY, created TEXT NOT NULL);');
db.exec('CREATE TABLE IF NOT EXISTS merchant (id TEXT PRIMARY KEY, name TEXT NOT NULL, role TEXT NOT NULL, tag TEXT NOT NULL);');
db.exec('CREATE TABLE IF NOT EXISTS setting (key TEXT PRIMARY KEY, value TEXT NOT NULL);');
const seedSetting = db.prepare('INSERT OR IGNORE INTO setting VALUES (?, ?)');
seedSetting.run('network', process.env.STELLAR_NETWORK || 'TESTNET'); seedSetting.run('rpc', process.env.RPC_URL || 'https://soroban-testnet.stellar.org'); seedSetting.run('contract', process.env.CONTRACT_ID || ''); seedSetting.run('token', process.env.TOKEN_ID || 'CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA');
try { db.exec('ALTER TABLE plan ADD COLUMN chain_id INTEGER'); } catch {}
try { db.exec('ALTER TABLE sub ADD COLUMN chain_id INTEGER'); } catch {}
try { db.exec('ALTER TABLE sub ADD COLUMN subscriber TEXT'); } catch {}
// Retire only known demo fixtures. Preserve their exact rows for recovery;
// genuine wallet-linked subscriptions and their plans are never removed.
db.exec('CREATE TABLE IF NOT EXISTS fixture (kind TEXT NOT NULL, id TEXT NOT NULL, data TEXT NOT NULL, PRIMARY KEY(kind,id));');
db.exec('BEGIN IMMEDIATE');
try {
  for (const [id, mail] of [['sub-alex', 'alex@northstar.dev'], ['sub-mira', 'mira@orbit.tools'], ['sub-sam', 'sam@arcade.studio']]) {
    const row = db.prepare('SELECT * FROM sub WHERE id=? AND mail=? AND subscriber IS NULL').get(id, mail);
    if (row) { db.prepare('INSERT OR IGNORE INTO fixture VALUES (?,?,?)').run('sub', id, JSON.stringify(row)); db.prepare('DELETE FROM sub WHERE id=?').run(id); }
  }
  for (const id of ['plan-pro', 'plan-api', 'plan-studio']) {
    const row = db.prepare('SELECT * FROM plan WHERE id=? AND NOT EXISTS (SELECT 1 FROM sub WHERE plan=?)').get(id, id);
    if (row) { db.prepare('INSERT OR IGNORE INTO fixture VALUES (?,?,?)').run('plan', id, JSON.stringify(row)); db.prepare('DELETE FROM plan WHERE id=?').run(id); }
  }
  for (const id of ['a1', 'a2', 'a3']) {
    const row = db.prepare('SELECT * FROM act WHERE id=?').get(id) as {hash: string} | undefined;
    if (row && !/^[a-f0-9]{64}$/i.test(row.hash)) { db.prepare('INSERT OR IGNORE INTO fixture VALUES (?,?,?)').run('act', id, JSON.stringify(row)); db.prepare('DELETE FROM act WHERE id=?').run(id); }
  }
  db.exec("UPDATE merchant SET name='Renew workspace',tag='R' WHERE id='main' AND name='Northstar Labs' AND tag='NL'");
  db.exec('COMMIT');
} catch (error) { db.exec('ROLLBACK'); throw error; }
db.prepare("INSERT OR IGNORE INTO merchant VALUES ('main', 'Renew workspace', 'Merchant account', 'R')").run();

const sqlitePlan = { all: (): Plan[] => db.prepare('SELECT p.*, (SELECT COUNT(*) FROM sub s WHERE s.plan=p.id) AS subscribers FROM plan p ORDER BY rowid DESC').all() as unknown as Plan[], nextChainId: () => reserve('plan'), add: (p: Plan) => { db.prepare('INSERT INTO plan (id,name,amount,currency,interval,cycles,status,chain_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(p.id,p.name,p.amount,p.currency,p.interval,p.cycles,p.status,p.chain_id ?? sqlitePlan.nextChainId()); return p; }, get: (id: string) => db.prepare('SELECT p.*, (SELECT COUNT(*) FROM sub s WHERE s.plan=p.id) AS subscribers FROM plan p WHERE p.id=?').get(id) as unknown as Plan, update: (id:string, data: {name?:string; interval?:string; cycles?:number; status?:string}) => db.prepare('UPDATE plan SET name=COALESCE(?,name), interval=COALESCE(?,interval), cycles=COALESCE(?,cycles), status=COALESCE(?,status) WHERE id=?').run(data.name ?? null, data.interval ?? null, data.cycles ?? null, data.status ?? null, id), deploy: (p: Plan) => db.prepare('UPDATE plan SET name=?,amount=?,interval=?,cycles=?,chain_id=?,status=? WHERE id=? AND chain_id IS NULL').run(p.name,p.amount,p.interval,p.cycles,p.chain_id!,p.status,p.id), remove: (id:string) => db.prepare('DELETE FROM plan WHERE id=?').run(id) };
const sqliteSub = { all: (): Sub[] => db.prepare('SELECT * FROM sub ORDER BY rowid DESC').all() as unknown as Sub[], nextChainId: () => reserve('sub'), get: (id: string) => db.prepare('SELECT * FROM sub WHERE id=?').get(id) as unknown as Sub, add: (s: Sub) => db.prepare('INSERT INTO sub (id,plan,mail,state,next,used,chain_id,subscriber) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(s.id,s.plan,s.mail,s.state,s.next,s.used,s.chain_id ?? sqliteSub.nextChainId(),s.subscriber ?? null), bySubscriber: (addr: string): Sub[] => db.prepare('SELECT * FROM sub WHERE subscriber=? ORDER BY rowid DESC').all(addr) as unknown as Sub[], activate: (id: string) => db.prepare("UPDATE sub SET state='Active' WHERE id=?").run(id), bump: (id: string) => db.prepare("UPDATE sub SET used=used+1, next=strftime('%Y-%m-%dT%H:%M:%fZ',julianday(next)+(SELECT CASE interval WHEN 'Weekly' THEN 7 WHEN 'Yearly' THEN 365 ELSE 30 END FROM plan WHERE id=sub.plan)) WHERE id=?").run(id), cancel: (id: string) => db.prepare("UPDATE sub SET state='Cancelled' WHERE id=?").run(id) };
const sqliteAct = { all: (): Act[] => db.prepare('SELECT * FROM act ORDER BY rowid DESC').all() as unknown as Act[], add: (a: Act) => db.prepare('INSERT OR IGNORE INTO act VALUES (?, ?, ?, ?, ?, ?, ?)').run(a.id,a.kind,a.title,a.detail,a.amount,a.time,a.hash) };
const sqliteNotification = { all: () => db.prepare('SELECT id,title,detail,read,created FROM notification ORDER BY created DESC').all(), unread: () => Number((db.prepare('SELECT COUNT(*) AS n FROM notification WHERE read=0').get() as {n:number}).n), add: (id:string,title:string,detail:string) => db.prepare('INSERT OR IGNORE INTO notification VALUES (?,?,?,?,?)').run(id,title,detail,0,new Date().toISOString()), read: (id:string) => db.prepare('UPDATE notification SET read=1 WHERE id=?').run(id), readAll: () => db.prepare('UPDATE notification SET read=1 WHERE read=0').run() };
const sqliteReceipt = {
  all: (): Receipt[] => db.prepare('SELECT * FROM receipt ORDER BY ledger DESC, rowid DESC').all() as unknown as Receipt[],
  latestLedger: (): number => Number((db.prepare('SELECT COALESCE(MAX(ledger), 0) AS n FROM receipt').get() as { n: number }).n),
  add: (r: Receipt) => db.prepare('INSERT OR IGNORE INTO receipt VALUES (?, ?, ?, ?, ?, ?)').run(r.id, r.hash, r.kind, r.ledger, r.data, r.time),
  removeFallback: (hash: string) => db.prepare('DELETE FROM receipt WHERE id=?').run(`tx-${hash}`),
  hasHash: (hash: string) => Boolean(db.prepare('SELECT 1 FROM receipt WHERE hash=? LIMIT 1').get(hash)),
  updateByHash: (r: Receipt) => db.prepare('UPDATE receipt SET kind=?, ledger=?, data=?, time=? WHERE hash=?').run(r.kind, r.ledger, r.data, r.time, r.hash),
};
const sqliteEventTombstone = {
  add: (hash: string) => db.prepare('INSERT OR IGNORE INTO event_tombstone VALUES (?,?)').run(hash, new Date().toISOString()),
  has: (hash: string) => Boolean(db.prepare('SELECT 1 FROM event_tombstone WHERE hash=?').get(hash)),
};
const sqliteMerchant = { get: () => db.prepare('SELECT name, role, tag FROM merchant WHERE id=?').get('main') as { name: string; role: string; tag: string }, setName: (name: string) => db.prepare('UPDATE merchant SET name=?,tag=? WHERE id=?').run(name, name.split(/\s+/).map(word => word[0]).join('').slice(0,2).toUpperCase(), 'main') };

const sqliteSetting = { all: () => Object.fromEntries(db.prepare('SELECT key,value FROM setting').all().map((r: any) => [r.key, r.value])), set: (key: string, value: string) => db.prepare('INSERT INTO setting(key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(key, value) };
const sqliteMetric = { get: (w: { bal: number | null; cur: string; net?: string } = { bal: null, cur: 'USDC' }) => {
  const m = db.prepare("SELECT COALESCE(SUM(CASE WHEN p.cycles>0 AND s.used>=p.cycles THEN 0 ELSE CASE p.interval WHEN 'Weekly' THEN p.amount*52.0/12 WHEN 'Yearly' THEN p.amount/12.0 ELSE p.amount END END), 0) AS mrr, COUNT(s.id) AS subs FROM sub s JOIN plan p ON p.id=s.plan WHERE s.state='Active'").get() as { mrr: number; subs: number };
  // Settled totals come from real receipt rows. Indexed Soroban events carry
  // the charged amount in stroops (7 decimals); keeper receipts not yet
  // enriched carry a human readable "x.xx USDC" amount.
  const rows = db.prepare("SELECT data FROM receipt WHERE kind='charge' AND ledger>0 GROUP BY hash").all() as { data: string }[];
  let collected = 0; let confirmedCharges = 0;
  for (const row of rows) {
    let parsed: Record<string, unknown>; try { parsed = JSON.parse(row.data); } catch { continue; }
    let amount: number | null = null;
    if (Array.isArray(parsed.topics) && parsed.topics[0] === 'charge' && parsed.value !== undefined && /^\d+$/.test(String(parsed.value))) amount = Number(parsed.value) / 10_000_000;
    else if (typeof parsed.amount === 'string') { const match = parsed.amount.match(/\d+(?:\.\d+)?/); if (match) amount = Number(match[0]); }
    if (amount !== null && Number.isFinite(amount)) { collected += amount; confirmedCharges += 1; }
  }
  const activePlans = Number((db.prepare("SELECT COUNT(*) AS n FROM plan WHERE status='Active'").get() as { n: number }).n);
  const failedCharges = Number((db.prepare("SELECT COUNT(*) AS n FROM act WHERE kind='fail'").get() as { n: number }).n);
  return { mrr: Number(m.mrr), subs: Number(m.subs), rate: confirmedCharges + failedCharges ? Math.round(confirmedCharges / (confirmedCharges + failedCharges) * 1000) / 10 : 0, bal: w.bal, cur: w.cur, net: w.net, collected: Math.round(collected * 1e7) / 1e7, confirmedCharges, activePlans, failedCharges };
} };



// Atomic, idempotent settlement: pending network responses never become revenue.
db.exec('CREATE TABLE IF NOT EXISTS settlement (hash TEXT PRIMARY KEY, kind TEXT NOT NULL, data TEXT NOT NULL, done INTEGER NOT NULL DEFAULT 0);');
const sqliteSettlement = {
  add: (hash: string, kind: string, data: unknown) => db.prepare('INSERT OR IGNORE INTO settlement(hash,kind,data) VALUES (?,?,?)').run(hash,kind,JSON.stringify(data)),
  get: (hash: string) => db.prepare('SELECT * FROM settlement WHERE hash=?').get(hash) as {hash:string;kind:string;data:string;done:number} | undefined,
  pending: () => db.prepare('SELECT hash FROM settlement WHERE done=0').all() as {hash:string}[],
  finish: async (hash: string, apply: () => Promise<void> | void) => {
    db.exec('BEGIN IMMEDIATE');
    try {
      const row = sqliteSettlement.get(hash);
      if (row && !row.done) { await apply(); db.prepare('UPDATE settlement SET done=1 WHERE hash=?').run(hash); }
      db.exec('COMMIT');
    } catch (error) { db.exec('ROLLBACK'); throw error; }
  },
};

db.exec('CREATE TABLE IF NOT EXISTS sequence (kind TEXT PRIMARY KEY, value INTEGER NOT NULL);');
function reserve(kind: 'plan' | 'sub'): number {
  db.exec('BEGIN IMMEDIATE');
  try {
    const max = Number((db.prepare(`SELECT COALESCE(MAX(chain_id),0) AS n FROM ${kind}`).get() as {n:number}).n);
    const old = Number((db.prepare("SELECT COALESCE(MAX(CAST(json_extract(data,'$.chain_id') AS INTEGER)),0) AS n FROM fixture WHERE kind=?").get(kind) as {n:number}).n);
    db.prepare('INSERT INTO sequence VALUES (?,?) ON CONFLICT(kind) DO UPDATE SET value=MAX(value,excluded.value)').run(kind, Math.max(max, old));
    db.prepare('UPDATE sequence SET value=value+1 WHERE kind=?').run(kind);
    const n = Number((db.prepare('SELECT value FROM sequence WHERE kind=?').get(kind) as {value:number}).value);
    db.exec('COMMIT'); return n;
  } catch (error) { db.exec('ROLLBACK'); throw error; }
}
// Keep prepared transaction bodies so the API cannot record caller-invented metadata.
db.exec('CREATE TABLE IF NOT EXISTS preparation (hash TEXT PRIMARY KEY, owner TEXT NOT NULL, kind TEXT NOT NULL, data TEXT NOT NULL, expires INTEGER NOT NULL);');
const sqlitePreparation = {
  add: (hash:string, owner:string, kind:string, data:unknown) => {
    db.prepare('DELETE FROM preparation WHERE expires<?').run(Date.now());
    db.prepare('INSERT OR REPLACE INTO preparation VALUES (?,?,?,?,?)').run(hash,owner,kind,JSON.stringify(data),Date.now()+180000);
  },
  get: (hash:string) => db.prepare('SELECT * FROM preparation WHERE hash=? AND expires>?').get(hash,Date.now()) as {owner:string;kind:string;data:string} | undefined,
};

import { remoteEnabled, remotePlan, remoteSub, remoteAct, remoteNotification, remoteReceipt, remoteEventTombstone, remoteMerchant, remoteSetting, remoteMetric, remoteSettlement, remotePreparation } from './remote.js';

// Supabase is the production repository. Tests and explicit local fallback use SQLite.
export const plan = (remoteEnabled ? remotePlan : sqlitePlan) as any;
export const sub = (remoteEnabled ? remoteSub : sqliteSub) as any;
export const act = (remoteEnabled ? remoteAct : sqliteAct) as any;
export const notification = (remoteEnabled ? remoteNotification : sqliteNotification) as any;
export const receipt = (remoteEnabled ? remoteReceipt : sqliteReceipt) as any;
export const eventTombstone = (remoteEnabled ? remoteEventTombstone : sqliteEventTombstone) as any;
export const merchant = (remoteEnabled ? remoteMerchant : sqliteMerchant) as any;
export const setting = (remoteEnabled ? remoteSetting : sqliteSetting) as any;
export const settlement = (remoteEnabled ? remoteSettlement : sqliteSettlement) as any;
export const preparation = (remoteEnabled ? remotePreparation : sqlitePreparation) as any;
export const metric = (remoteEnabled ? remoteMetric : sqliteMetric) as any;
