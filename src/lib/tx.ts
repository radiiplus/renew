import type { Plan, Sub, TxResult } from '../types';
import { api } from './api';

export type TxProgressHandler = (phase: 'preparing' | 'signing' | 'submitting' | 'confirming' | 'confirmed', info?: { hash?: string; ledger?: number }) => void;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Polls /api/tx/:hash until the network reports a final result or attempts run out. */
export async function pollTransaction(hash: string, opts: { attempts?: number; intervalMs?: number } = {}): Promise<TxResult> {
  const attempts = opts.attempts ?? 24;
  const intervalMs = opts.intervalMs ?? 1500;
  for (let i = 0; i < attempts; i += 1) {
    try {
      const status = await api<TxResult>(`/api/tx/${encodeURIComponent(hash)}`);
      if (status.state === 'confirmed' || status.state === 'failed') return status;
    } catch { /* transient RPC errors: keep polling */ }
    if (i < attempts - 1) await sleep(intervalMs);
  }
  return { ok: true, hash, state: 'pending' };
}

/** Resolves a submit response whose state may be `confirmed`, `submitted` or
 * `failed`. Only a confirmed network result is reported as confirmed. */
export async function resolveSubmittedTx(
  initial: TxResult,
  onProgress: TxProgressHandler,
  opts: { attempts?: number; intervalMs?: number } = {},
): Promise<TxResult> {
  if (initial.state === 'confirmed') {
    onProgress('confirmed', { hash: initial.hash, ledger: initial.ledger });
    return { ...initial, state: 'confirmed' };
  }
  if (initial.state === 'failed') {
    throw new Error(`The transaction failed on chain (${initial.hash}).`);
  }
  onProgress('confirming', { hash: initial.hash });
  const status = await pollTransaction(initial.hash, opts);
  if (status.state === 'confirmed') {
    onProgress('confirmed', { hash: initial.hash, ledger: status.ledger });
    return { ...initial, ...status, state: 'confirmed' };
  }
  if (status.state === 'failed') {
    throw new Error(`The transaction failed on chain (${initial.hash}).`);
  }
  return { ...initial, ...status, state: 'pending' };
}

/** True when the subscription is active, mapped on-chain and under its cycle cap. Soroban enforces the exact due time. */
export function isChargeable(sub: Sub, plan: Plan | undefined): boolean {
  if (sub.state !== 'Active' || !plan) return false;
  if (plan.cycles > 0 && sub.used >= plan.cycles) return false;
  return Boolean(sub.chain_id);
}

export function localToday(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
