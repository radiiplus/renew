import { rpc, scValToNative } from '@stellar/stellar-sdk';
import { eventTombstone, receipt, setting, type Receipt } from './db.js';
import { runtime } from './config.js';

const rpcUrl = () => runtime().rpc;
const contract = () => runtime().contract;
let running: Promise<Receipt[]> | undefined;

const json = (value: unknown) => JSON.stringify(value, (_key, item) => typeof item === 'bigint' ? item.toString() : item);
const text = (value: unknown) => typeof value === 'string' ? value : json(value);
const label = (kind: string) => ({
  plan: 'Plan created',
  sub: 'Subscription created',
  charge: 'Charge confirmed',
  cancel: 'Subscription cancelled',
  approve: 'Mandate approved',
  revoke: 'Allowance revoked',
}[kind] || 'Contract event');

/** Pulls the contract event stream into the replaceable receipt repository. */
export async function indexEvents(): Promise<Receipt[]> {
  if (!contract()) return await receipt.all();
  if (running) return running;
  running = (async () => {
    const server = new rpc.Server(rpcUrl(), {timeout: 10000, allowHttp: rpcUrl().startsWith('http://')});
    const latest = await server.getLatestLedger();
    const key = `cursor:${contract()}`;
    let cursor = String((await setting.all())[key] || '');
    const filters: rpc.Api.EventFilter[] = [{ type: 'contract', contractIds: [contract()] }];
    // Persist every page, so a busy ledger cannot strand the indexer on page one.
    for (let page = 0; page < 10; page += 1) {
      const response = await server.getEvents(cursor
        ? { cursor, limit: 100, filters }
        : { startLedger: Math.max(1, latest.sequence - 10000), endLedger: latest.sequence, limit: 100, filters });
      for (const event of response.events) {
        if (await eventTombstone.has(event.txHash)) continue;
        const topics = event.topic.map(item => scValToNative(item));
        const value = scValToNative(event.value);
        await receipt.removeFallback(event.txHash);
        await receipt.add({ id: event.id, hash: event.txHash, kind: text(topics[0] ?? 'event'), ledger: event.ledger,
          data: json({ topics, value, contract: contract(), title: label(text(topics[0] ?? 'event')) }), time: event.ledgerClosedAt });
      }
      if (response.cursor) { cursor = response.cursor; await setting.set(key, cursor); }
      if (response.events.length < 100 || !response.cursor) break;
    }
    return await receipt.all();
  })().finally(() => { running = undefined; });
  return running;
}

export async function indexedActivity(refresh = true) {
  const rows: any[] = refresh ? await indexEvents() : await receipt.all();
  return rows.map(row => {
    let data: Record<string, unknown> = {};
    try { data = JSON.parse(row.data); } catch { /* historical raw event */ }
    return { id: `event-${row.id}`, kind: row.kind, title: String(data.title || label(row.kind)),
      detail: typeof data.detail === 'string' ? data.detail : row.data,
      amount: typeof data.amount === 'string' ? data.amount : '', time: row.time, hash: row.hash };
  });
}
