import type { BillingInterval, Sub } from '../types';

export const intervalMeta: Record<string, { every: string; short: string; adjective: string; per: string; seconds: number }> = {
  Weekly: { every: 'Every week', short: 'wk', adjective: 'weekly', per: '/ week', seconds: 604800 },
  Monthly: { every: 'Every month', short: 'mo', adjective: 'monthly', per: '/ month', seconds: 2592000 },
  Yearly: { every: 'Every year', short: 'yr', adjective: 'yearly', per: '/ year', seconds: 31536000 },
};

export const intervalInfo = (interval: string) => intervalMeta[interval] || intervalMeta.Monthly;

export function formatUsd(value: number, decimals = 2): string {
  const safe = Number.isFinite(Number(value)) ? Number(value) : 0;
  return `$${safe.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: Math.max(2, decimals) })}`;
}

export function formatAmount(value: number, decimals = 2): string {
  const safe = Number.isFinite(Number(value)) ? Number(value) : 0;
  return safe.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: Math.max(decimals, 6) });
}

export function formatUnits(value: number, symbol = 'USDC'): string {
  return `${formatAmount(value)} ${symbol}`;
}

export function formatInteger(value: number): string {
  return Math.max(0, Math.round(Number(value) || 0)).toLocaleString('en-US');
}

/** Mirrors the backend allowance rule: amount × max(1, cycles). Zero cycles
 * means open-ended, so the allowance requested covers a single cycle. */
export function authorizationTotal(amount: number, cycles: number): number {
  return Number(amount) * Math.max(1, Number(cycles) || 1);
}

export function cycleSummary(sub: Pick<Sub, 'used'>, cycles: number) {
  const completed = Math.max(0, Number(sub.used) || 0);
  const unlimited = !cycles || cycles <= 0;
  const remaining = unlimited ? null : Math.max(0, cycles - completed);
  const pct = unlimited ? 0 : Math.min(100, Math.round((completed / cycles) * 100));
  return { completed, unlimited, remaining, pct, exhausted: !unlimited && remaining === 0 };
}

export function shortAddress(address: string, head = 5, tail = 4): string {
  if (!address) return '';
  if (address.length <= head + tail + 1) return address;
  return `${address.slice(0, head)}…${address.slice(-tail)}`;
}

export function shortHash(hash: string): string {
  if (!hash) return '';
  if (hash.length <= 14) return hash;
  return `${hash.slice(0, 8)}…${hash.slice(-6)}`;
}

export function isFullHash(hash: string): boolean {
  return /^[0-9a-f]{64}$/i.test(hash || '');
}

export function parseDate(value: string): Date | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function formatDate(value: string | undefined | null, opts?: Intl.DateTimeFormatOptions): string {
  if (!value) return '—';
  const date = parseDate(value);
  if (!date) return value;
  return date.toLocaleDateString('en-GB', opts || { day: '2-digit', month: 'short', year: 'numeric' });
}

export function formatDateTime(value: string | undefined | null): string {
  if (!value) return '—';
  const date = parseDate(value);
  if (!date) return value;
  return date.toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export function formatRelative(value: string | undefined | null): string {
  if (!value) return '';
  const date = parseDate(value);
  if (!date) return value;
  const diff = Date.now() - date.getTime();
  const future = diff < 0;
  const abs = Math.abs(diff);
  const minute = 60_000; const hour = 60 * minute; const day = 24 * hour;
  let text: string;
  if (abs < 45_000) text = 'just now';
  else if (abs < hour) text = `${Math.round(abs / minute)}m`;
  else if (abs < day) text = `${Math.round(abs / hour)}h`;
  else if (abs < 30 * day) text = `${Math.round(abs / day)}d`;
  else return formatDate(value);
  if (text === 'just now') return text;
  return future ? `in ${text}` : `${text} ago`;
}

export function eventTimeLabel(value: string): string {
  const date = parseDate(value);
  if (!date) return value || '—';
  const rel = formatRelative(value);
  return rel === formatDate(value) || rel === 'just now' ? `${rel === 'just now' ? 'Just now' : rel} · ${formatDateTime(value)}` : `${formatDateTime(value)} · ${rel}`;
}

export function todayISO(): string {
  const d = new Date();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

export function daysUntil(dateStr: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}/.test(dateStr || '')) return null;
  const target = new Date(`${dateStr.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(target.getTime())) return null;
  const now = new Date(); now.setHours(0, 0, 0, 0);
  return Math.round((target.getTime() - now.getTime()) / 86_400_000);
}

export function relativeDay(dateStr: string): string {
  const days = daysUntil(dateStr);
  if (days === null) return '';
  if (days === 0) return 'Today';
  if (days === 1) return 'Tomorrow';
  if (days === -1) return 'Yesterday';
  if (days < 0) return `${Math.abs(days)} days overdue`;
  if (days < 14) return `in ${days} days`;
  return formatDate(dateStr);
}

export function initials(text: string, max = 2): string {
  const clean = (text || '').split('@')[0].replace(/[^a-zA-Z0-9]+/g, ' ').trim();
  if (!clean) return '—';
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, max).toUpperCase();
  return parts.slice(0, max).map((p) => p[0]).join('').toUpperCase();
}

export function networkKey(network?: string): 'testnet' | 'public' {
  return /public|mainnet/i.test(network || '') ? 'public' : 'testnet';
}

export function explorerTx(hash: string, network?: string): string {
  return `https://stellar.expert/explorer/${networkKey(network)}/tx/${hash}`;
}
export function explorerContract(id: string, network?: string): string {
  return `https://stellar.expert/explorer/${networkKey(network)}/contract/${id}`;
}
export function explorerAccount(id: string, network?: string): string {
  return `https://stellar.expert/explorer/${networkKey(network)}/account/${id}`;
}

export function networkLabel(value?: string): string {
  if (!value) return 'Stellar Testnet';
  const upper = value.toUpperCase();
  if (upper === 'PUBLIC' || upper === 'MAINNET') return 'Stellar Mainnet';
  if (upper === 'TESTNET') return 'Stellar Testnet';
  return value;
}

export function greeting(date = new Date()): string {
  const h = date.getHours();
  if (h < 12) return 'Good morning';
  if (h < 18) return 'Good afternoon';
  return 'Good evening';
}

export function longDate(date = new Date()): string {
  return date.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).toUpperCase();
}

export function errorMessage(error: unknown, fallback = 'Something went wrong'): string {
  if (!error) return fallback;
  if (typeof error === 'string') return error;
  if (error instanceof Error && error.message) return error.message;
  const anyError = error as { message?: string; msg?: string };
  return anyError.message || anyError.msg || fallback;
}

export function safeJson(value: string): unknown {
  try { return JSON.parse(value); } catch { return null; }
}

export function prettyJson(value: unknown): string {
  try { return JSON.stringify(value, (_k, v) => (typeof v === 'bigint' ? v.toString() : v), 2); } catch { return String(value); }
}

export function truncate(text: string, max = 42): string {
  if (!text) return '';
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}
