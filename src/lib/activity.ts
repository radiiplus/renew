import type { EventItem, Plan, Sub } from '../types';
import { formatAmount, safeJson } from './format';

export type ActivityCategory = 'plan' | 'update' | 'subscribe' | 'approve' | 'charge' | 'charge_submitted' | 'fail' | 'cancel' | 'revoke' | 'other';

export const ACTIVITY_FILTERS: { id: ActivityCategory; label: string }[] = [
  { id: 'plan', label: 'Plan created' },
  { id: 'update', label: 'Plan updated' },
  { id: 'subscribe', label: 'Subscription created' },
  { id: 'approve', label: 'Mandate approved' },
  { id: 'charge', label: 'Charge confirmed' },
  { id: 'charge_submitted', label: 'Charge submitted' },
  { id: 'fail', label: 'Charge failed' },
  { id: 'cancel', label: 'Subscription cancelled' },
  { id: 'revoke', label: 'Allowance revoked' },
];

export const categoryLabel = (category: ActivityCategory): string =>
  ACTIVITY_FILTERS.find((item) => item.id === category)?.label || 'Activity';

export type OnChainInfo = { topics: unknown[]; value: unknown; refId?: number };

export type NormalizedEvent = {
  raw: EventItem;
  id: string;
  category: ActivityCategory;
  title: string;
  description: string;
  amount: string;
  positive: boolean;
  time: string;
  hash: string;
  onChain?: OnChainInfo;
  plan?: Plan;
  sub?: Sub;
};

const CONTRACT_EVENT_KINDS = new Set(['plan', 'sub', 'charge', 'cancel']);

export function categoryFor(kind: string, title = ''): ActivityCategory {
  const k = (kind || '').toLowerCase();
  if (k === 'plan') return 'plan';
  if (['update', 'plan-update', 'plan-updated', 'archive', 'archive-plan', 'delete', 'delete-plan'].includes(k)) return 'update';
  if (['sub', 'subscribe', 'subscription', 'subscription-created'].includes(k)) return 'subscribe';
  if (['approve', 'approved', 'mandate', 'mandate-approved'].includes(k)) return 'approve';
  if (['charge_submitted', 'charge-submitted', 'charge-submit'].includes(k)) return 'charge_submitted';
  if (k === 'charge') return /submitted/i.test(title) ? 'charge_submitted' : 'charge';
  if (['fail', 'failed', 'charge-failed', 'charge_failed'].includes(k)) return 'fail';
  if (['cancel', 'cancelled', 'canceled', 'subscription-cancelled'].includes(k)) return 'cancel';
  if (['revoke', 'revoked', 'allowance-revoked', 'revoke-allowance'].includes(k)) return 'revoke';
  return 'other';
}

function parseOnChain(event: EventItem): OnChainInfo | undefined {
  if (!CONTRACT_EVENT_KINDS.has((event.kind || '').toLowerCase())) return undefined;
  const parsed = safeJson(event.detail);
  if (!parsed || typeof parsed !== 'object' || !Array.isArray((parsed as { topics?: unknown }).topics)) return undefined;
  const record = parsed as { topics: unknown[]; value?: unknown };
  const ref = Number(record.topics[1]);
  return { topics: record.topics, value: record.value, refId: Number.isFinite(ref) ? ref : undefined };
}

function units(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value / 10_000_000;
  if (typeof value === 'string' && /^\d+$/.test(value)) return Number(value) / 10_000_000;
  return null;
}

export function findRelated(event: EventItem, plans: Plan[], subs: Sub[]): { plan?: Plan; sub?: Sub } {
  const onChain = parseOnChain(event);
  if (onChain?.refId !== undefined) {
    const kind = (event.kind || '').toLowerCase();
    if (kind === 'plan') {
      return { plan: plans.find((plan) => Number(plan.chain_id) === onChain.refId) };
    }
    const sub = subs.find((item) => Number(item.chain_id) === onChain.refId);
    return { sub, plan: sub ? plans.find((plan) => plan.id === sub.plan) : undefined };
  }
  const detail = (event.detail || '').toLowerCase();
  const sub = subs.find((item) => item.mail && detail.includes(item.mail.toLowerCase()));
  const plan = sub ? plans.find((item) => item.id === sub.plan) : plans.find((item) => item.name && detail.includes(item.name.toLowerCase()));
  return { sub, plan };
}

export function normalizeEvent(event: EventItem, plans: Plan[], subs: Sub[]): NormalizedEvent {
  const rawKind = (event.kind || '').toLowerCase();
  const onChain = parseOnChain(event);
  const category = categoryFor(event.kind, event.title);
  const related = findRelated(event, plans, subs);
  const planName = related.plan?.name || related.sub?.plan || 'Unknown plan';
  let title = categoryLabel(category);
  let description = event.detail || '';
  let amount = event.amount || '';
  let positive = amount.trim().startsWith('+');

  if (onChain) {
    const refId = onChain.refId;
    const value = units(onChain.value);
    if (rawKind === 'plan') {
      description = related.plan ? `${related.plan.name} · plan #${refId} registered on-chain` : `Plan #${refId ?? '—'} registered on-chain`;
      amount = value === null ? '—' : `${formatAmount(value)} USDC`;
    } else if (rawKind === 'sub') {
      description = related.sub ? `${related.sub.mail} · ${planName} · mandate #${refId}` : `Mandate #${refId ?? '—'} created on-chain`;
      amount = value === null ? '—' : `${formatAmount(value)} USDC`;
    } else if (rawKind === 'charge') {
      description = related.sub ? `${related.sub.mail} · ${planName} · settled by keeper` : `Mandate #${refId ?? '—'} settled by keeper`;
      amount = value === null ? '—' : `+${formatAmount(value)} USDC`;
      positive = value !== null;
    } else if (rawKind === 'cancel') {
      description = related.sub ? `${related.sub.mail} · ${planName} · mandate deactivated` : `Mandate #${refId ?? '—'} deactivated on-chain`;
      amount = '—';
      positive = false;
    }
  } else if (category === 'other') {
    title = event.title || 'Activity';
  }

  return { raw: event, id: event.id, category, title, description, amount, positive, time: event.time, hash: event.hash || '', onChain, plan: related.plan, sub: related.sub };
}

export function normalizeActivity(events: EventItem[], plans: Plan[], subs: Sub[]): NormalizedEvent[] {
  return events.map((event) => normalizeEvent(event, plans, subs));
}

export function eventsForSub(events: NormalizedEvent[], sub: Sub): NormalizedEvent[] {
  return events.filter((event) => {
    if (event.sub && event.sub.id === sub.id) return true;
    if (event.description && sub.mail && event.description.toLowerCase().includes(sub.mail.toLowerCase())) return true;
    if (event.hash && (event.hash === `tx-${sub.id}`)) return true;
    return false;
  });
}

export function eventsForPlan(events: NormalizedEvent[], plan: Plan, subs: Sub[]): NormalizedEvent[] {
  const planSubs = subs.filter((sub) => sub.plan === plan.id);
  return events.filter((event) => {
    if (event.plan && event.plan.id === plan.id) return true;
    if (event.description && event.description.toLowerCase().includes(plan.name.toLowerCase())) return true;
    if (event.sub && planSubs.some((sub) => sub.id === event.sub!.id)) return true;
    return false;
  });
}
