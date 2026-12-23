import { Address, Keypair, Networks, Operation, rpc, scValToNative, StrKey, TransactionBuilder, Transaction, xdr, nativeToScVal } from '@stellar/stellar-sdk';
import { sub } from './db.js';
import { runtime } from './config.js';

export class ChainError extends Error {
  constructor(message: string, public code = 503, public hash?: string) { super(message); }
}

/** Keeper credentials are deliberately separate from subscriber credentials.
 * The keeper may submit charge calls, while mandate creation/cancellation must
 * arrive as a transaction signed by the subscriber wallet.
 */
const cfg = () => ({ rpc: runtime().rpc, net: runtime().passphrase, contract: runtime().contract, keeper: process.env.KEEPER_SECRET || '' });
const tokenId = () => runtime().token;
const idNum = async (id: string) => { const n = Number((await sub.get(id))?.chain_id); if (!Number.isSafeInteger(n) || n <= 0) throw new ChainError(`Subscription ${id} has no numeric contract id`, 422); return n; };
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const message = (error: unknown) => error instanceof Error ? error.message : String(error);
const units = (value: unknown) => Number(value ?? 0) / 10_000_000;
export const config = () => cfg();

export async function prepare(source: string, functionName: string, args: xdr.ScVal[], contract = cfg().contract) {
  const c = cfg(); if (!contract) throw new ChainError('Soroban contract is not configured.');
  let account;
  try { account = await new rpc.Server(c.rpc, {timeout: 10000, allowHttp: c.rpc.startsWith('http://')}).getAccount(source); } catch { throw new ChainError(`Source account ${source} is not available on the network`, 422); }
  const server = new rpc.Server(c.rpc, {timeout: 10000, allowHttp: c.rpc.startsWith('http://')});
  const tx = new TransactionBuilder(account, { fee: '1000000', networkPassphrase: c.net }).addOperation(Operation.invokeContractFunction({ contract, function: functionName, args })).setTimeout(180).build();
  const sim = await server.simulateTransaction(tx); if (rpc.Api.isSimulationError(sim)) throw new ChainError(`Soroban simulation failed: ${sim.error}`, 422);
  return { xdr: rpc.assembleTransaction(tx, sim).build().toXDR(), source, function: functionName };
}

/** Read-only contract simulation. Uses the keeper account as the simulation
 * source; never signs and never changes ledger state. */
async function simulateRead(server: rpc.Server, c: ReturnType<typeof cfg>, contract: string, functionName: string, args: xdr.ScVal[]) {
  const secret = process.env.KEEPER_SECRET || process.env.SIGNER_SECRET || '';
  if (!secret) throw new ChainError('A funded simulator account is not configured.', 503);
  const kp = Keypair.fromSecret(secret);
  const account = await server.getAccount(kp.publicKey());
  const tx = new TransactionBuilder(account, { fee: '100000', networkPassphrase: c.net }).addOperation(Operation.invokeContractFunction({ contract, function: functionName, args })).setTimeout(60).build();
  const sim = await server.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim)) throw new Error(sim.error);
  const retval = (sim as { result?: { retval?: xdr.ScVal } }).result?.retval;
  return retval ? scValToNative(retval) : null;
}

async function confirm(server: rpc.Server, hash: string, attempts = 20) {
  for (let i = 0; i < attempts; i += 1) {
    try {
      const status = await server.getTransaction(hash);
      if (status.status === 'SUCCESS') return { ok: true, hash, state: 'confirmed' as const, ledger: (status as { ledger?: number }).ledger };
      if (status.status === 'FAILED') throw new ChainError(`Soroban transaction failed: ${hash}`, 502, hash);
    } catch (error) { if (error instanceof ChainError) throw error; }
    await sleep(1000);
  }
  return { ok: true, hash, state: 'submitted' as const };
}

async function call(name: 'charge' | 'cancel', id: string) {
  const c = cfg(); if (!c.contract || !c.keeper) throw new ChainError('Soroban keeper is not configured. Set CONTRACT_ID and KEEPER_SECRET.');
  let kp: Keypair; try { kp = Keypair.fromSecret(c.keeper); } catch { throw new ChainError('KEEPER_SECRET is invalid', 500); }
  const server = new rpc.Server(c.rpc, {timeout: 10000, allowHttp: c.rpc.startsWith('http://')}); const account = await server.getAccount(kp.publicKey());
  const tx = new TransactionBuilder(account, { fee: '100000', networkPassphrase: c.net }).addOperation(Operation.invokeContractFunction({ contract: c.contract, function: name, args: [xdr.ScVal.scvU32(await idNum(id))] })).setTimeout(60).build();
  const sim = await server.simulateTransaction(tx); if (rpc.Api.isSimulationError(sim)) throw new ChainError(`Soroban simulation failed: ${sim.error}`, 422);
  const ready = rpc.assembleTransaction(tx, sim).build(); ready.sign(kp); const sent = await server.sendTransaction(ready);
  if (sent.status === 'ERROR') throw new ChainError(`Soroban transaction failed: ${sent.errorResult || 'unknown error'}`, 502);
  return confirm(server, sent.hash);
}

/** Submit a transaction already signed by a subscriber wallet (base64 XDR).
 * This is used for `plan`, `sub`, `cancel` and allowance changes, whose Soroban
 * auth must be the subscriber/merchant and can never be fulfilled by the keeper.
 * The call resolves once the network reports SUCCESS/FAILED, or returns
 * `state: 'submitted'` when the confirmation window elapses.
 */
async function submitSigned(raw: string) {
  const c = cfg(); if (!c.contract) throw new ChainError('Soroban is not configured. Set CONTRACT_ID.');
  if (!raw || raw.length < 20) throw new ChainError('A subscriber-signed transaction is required', 400);
  let tx: Transaction;
  try { tx = TransactionBuilder.fromXDR(raw, c.net) as Transaction; } catch { throw new ChainError('Invalid signed transaction XDR', 400); }
  const server = new rpc.Server(c.rpc, {timeout: 10000, allowHttp: c.rpc.startsWith('http://')});
  const sent = await server.sendTransaction(tx);
  if (sent.status === 'ERROR') throw new ChainError(`Soroban transaction failed: ${sent.errorResult || 'unknown error'}`, 502);
  return confirm(server, sent.hash);
}

/** Poll the canonical status of any transaction by hash. */
export async function txStatus(hash: string) {
  if (!/^[0-9a-f]{64}$/i.test(hash || '')) throw new ChainError('Invalid transaction hash', 400);
  const c = cfg(); const server = new rpc.Server(c.rpc, {timeout: 10000, allowHttp: c.rpc.startsWith('http://')});
  const status = (await server.getTransaction(hash)) as { status: string; ledger?: number };
  if (status.status === 'SUCCESS') return { ok: true, hash, state: 'confirmed' as const, ledger: status.ledger };
  if (status.status === 'FAILED') return { ok: true, hash, state: 'failed' as const, ledger: status.ledger };
  return { ok: true, hash, state: 'pending' as const };
}

export type OnChainMandate = {
  available: boolean;
  exists?: boolean;
  reason?: string;
  id?: number;
  chainId?: number;
  mandate?: {
    subscriber: string; merchant: string; token: string;
    amount: number; intervalSeconds: number; nextBillingAt: string;
    cyclesCompleted: number; maxCycles: number; active: boolean;
  };
  allowanceRaw?: string | null;
  allowance?: number | null;
};

/** Read a mandate and the subscriber's remaining token allowance straight from
 * the contract using read-only simulation. */
export async function readMandate(id: number): Promise<OnChainMandate> {
  const c = cfg();
  if (!c.contract) return { available: false, reason: 'Contract is not configured.' };
  try {
    const server = new rpc.Server(c.rpc, {timeout: 10000, allowHttp: c.rpc.startsWith('http://')});
    const raw = await simulateRead(server, c, c.contract, 'get_mandate', [nativeToScVal(id, { type: 'u32' })]);
    const m = (Array.isArray(raw) ? raw[0] : raw) as Record<string, unknown> | null;
    if (!m) return { available: true, exists: false, id };
    const subscriber = String(m.subscriber || '');
    let allowanceRaw: string | null = null;
    if (subscriber) {
      try {
        const value = await simulateRead(server, c, tokenId(), 'allowance', [Address.fromString(subscriber).toScVal(), Address.fromString(c.contract).toScVal()]);
        allowanceRaw = value === null || value === undefined ? '0' : String(value);
      } catch { allowanceRaw = null; }
    }
    return {
      available: true, exists: true, id,
      mandate: {
        subscriber,
        merchant: String(m.merchant || ''),
        token: String(m.token || ''),
        amount: units(m.amount),
        intervalSeconds: Number(m.interval || 0),
        nextBillingAt: new Date(Number(m.next || 0) * 1000).toISOString(),
        cyclesCompleted: Number(m.cycles || 0),
        maxCycles: Number(m.max_cycles || 0),
        active: Boolean(m.active),
      },
      allowanceRaw,
      allowance: allowanceRaw === null ? null : units(allowanceRaw),
    };
  } catch (error) {
    return { available: false, reason: message(error) };
  }
}

/** Look up a smart-account session record by delegate address. */
export async function readSession(delegate: string) {
  const accountId = process.env.ACCOUNT_ID || '';
  if (!accountId) return { available: false, exists: false, delegate, reason: 'Account contract is not configured.' };
  if (!StrKey.isValidEd25519PublicKey(delegate)) throw new ChainError('Enter a valid Stellar address to inspect', 400);
  const c = cfg();
  try {
    const server = new rpc.Server(c.rpc, {timeout: 10000, allowHttp: c.rpc.startsWith('http://')});
    const key = xdr.ScVal.scvVec([xdr.ScVal.scvSymbol('Session'), Address.fromString(delegate).toScVal()]);
    const data = await server.getContractData(accountId, key, rpc.Durability.Persistent);
    const val = data.val.type === 'contractData' ? data.val.value.val : undefined;
    if (!val) return { available: true, exists: false, delegate };
    const native = scValToNative(val) as Record<string, unknown>;
    const expires = Number(native.expires || 0);
    return {
      available: true, exists: true, delegate,
      session: {
        expires,
        expiresAt: new Date(expires * 1000).toISOString(),
        cap: units(native.cap),
        spent: units(native.spent),
        remaining: Math.max(0, units(native.cap) - units(native.spent)),
        expired: expires > 0 && expires * 1000 < Date.now(),
      },
    };
  } catch (error) {
    return { available: false, exists: false, delegate, reason: message(error) };
  }
}

/** Live network, contract and signer diagnostics for advanced settings. */
export async function diagnostics() {
  const c = cfg();
  const out: Record<string, unknown> = {
    checkedAt: new Date().toISOString(),
    rpc: { url: c.rpc, ok: false },
    contract: { id: c.contract, configured: Boolean(c.contract), responds: false },
    keeper: { configured: Boolean(c.keeper), valid: false },
    account: { id: process.env.ACCOUNT_ID || '', configured: Boolean(process.env.ACCOUNT_ID), responds: false },
  };
  if (c.keeper) { try { Keypair.fromSecret(c.keeper); (out.keeper as Record<string, unknown>).valid = true; } catch { (out.keeper as Record<string, unknown>).valid = false; } }
  try {
    const server = new rpc.Server(c.rpc, {timeout: 10000, allowHttp: c.rpc.startsWith('http://')});
    const health = await server.getHealth();
    const latest = await server.getLatestLedger();
    Object.assign(out.rpc as object, { ok: health.status === 'healthy', status: health.status, latestLedger: latest.sequence, protocolVersion: String((latest as unknown as { protocolVersion?: string | number }).protocolVersion ?? '') });
    if (c.contract) {
      try {
        await simulateRead(server, c, c.contract, 'get_mandate', [nativeToScVal(0, { type: 'u32' })]);
        Object.assign(out.contract as object, { responds: true, probe: 'get_mandate(0)' });
      } catch (error) { Object.assign(out.contract as object, { error: message(error) }); }
    }
    if (process.env.ACCOUNT_ID) {
      try {
        const owner = await simulateRead(server, c, process.env.ACCOUNT_ID, 'owner', []);
        Object.assign(out.account as object, { responds: true, owner: owner ? String(owner) : undefined });
      } catch (error) { Object.assign(out.account as object, { error: message(error) }); }
    }
  } catch (error) {
    Object.assign(out.rpc as object, { error: message(error) });
  }
  return out;
}

export const chain = {
  charge: (id: string) => call('charge', id),
  // Cancellation requires subscriber auth; callers must use submitSigned.
  cancel: (_id: string) => { throw new ChainError('Subscriber signature required to cancel this mandate', 400); },
  submitSigned,
  prepare,
  txStatus,
  readMandate,
  config: () => ({ rpc: cfg().rpc, network: cfg().net, contract: Boolean(cfg().contract), keeper: Boolean(cfg().keeper) })
};
