import { navigate } from '../lib/router';
import { useMemo, useState } from 'react';
import { useRenew } from '../state/RenewProvider';
import type { Plan, Sub } from '../types';
import {
  cycleSummary, daysUntil, formatInteger, formatUsd, intervalInfo, relativeDay,
} from '../lib/format';
import { isChargeable } from '../lib/tx';
import { Icon } from '../components/brand/icons';
import { GlassButton } from '../components/ui/GlassButton';
import { Callout, EmptyState, StatusPill } from '../components/ui/Feedback';
import { Avatar, PageHeading, ProgressBar, SectionHead } from '../components/ui/Bits';
import { DitherTile } from '../components/ui/DitherBackground';
import { ChargeModal } from '../components/collections/ChargeModal';

type QueueItem = { sub: Sub; plan: Plan; days: number | null; chargeable: boolean; capReached: boolean; due: boolean };

function QueueRow({ item, onCharge }: { item: QueueItem; onCharge: (sub: Sub) => void }) {
  const { sub, plan, chargeable, capReached, due } = item;
  const cycle = cycleSummary(sub, plan.cycles);
  const interval = intervalInfo(plan.interval);
  const currency = plan.currency || 'USDC';
  const stateLabel = capReached ? 'Cap reached' : due ? 'Due now' : 'Scheduled';
  const tone = capReached ? 'muted' : due ? 'warn' : 'neutral';

  return (
    <li className={`queue-row${due && chargeable ? ' queue-row--due' : ''}`}>
      <div className="queue-who">
        <Avatar name={sub.mail} size="md" />
        <div className="queue-who-text">
          <a className="queue-mail" href={`/subscribers/${encodeURIComponent(sub.id)}`}>{sub.mail}</a>
          <span className="queue-plan">
            {plan.name} · {formatUsd(plan.amount)} {currency} {interval.per}
          </span>
        </div>
      </div>

      <div className="queue-when">
        <span className="eyebrow">Next payment</span>
        <strong>{sub.state === 'Active' ? relativeDay(sub.next) : sub.state}</strong>
        <small className="mono">{sub.next}</small>
      </div>

      <div className="queue-cycles">
        <div className="queue-cycles-head">
          <span>{cycle.unlimited ? 'Open-ended' : `${cycle.completed} of ${plan.cycles} cycles`}</span>
          <span className="mono">{cycle.unlimited ? `${cycle.completed} billed` : `${cycle.remaining ?? 0} left`}</span>
        </div>
        <ProgressBar value={cycle.unlimited ? 100 : Math.max(cycle.pct, 3)} tone={cycle.exhausted ? 'warn' : 'default'} label={`${sub.mail} cycle progress`} />
      </div>

      <div className="queue-side">
        <StatusPill tone={tone}>{stateLabel}</StatusPill>
        <GlassButton
          size="sm"
          variant={due && chargeable ? 'primary' : 'secondary'}
          icon={<Icon name="bolt" size={13} />}
          onClick={() => onCharge(sub)}
          aria-label={`Charge ${sub.mail}`}
        >
          {due ? 'Charge now' : 'Charge'}
        </GlassButton>
      </div>
    </li>
  );
}

export function CollectionsPage() {
  const { plans, subs, loading, refresh } = useRenew();
  const [chargeSub, setChargeSub] = useState<Sub | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const queue = useMemo<QueueItem[]>(() => {
    const planById = new Map(plans.map((plan) => [plan.id, plan]));
    return subs
      .filter((sub) => sub.state === 'Active')
      .map((sub) => {
        const plan = planById.get(sub.plan);
        if (!plan) return null;
        const days = daysUntil(sub.next);
        const chargeable = isChargeable(sub, plan);
        const capReached = plan.cycles > 0 && sub.used >= plan.cycles;
        const due = Date.parse(sub.next) <= Date.now();
        return { sub, plan, days, chargeable, capReached, due } as QueueItem;
      })
      .filter((item): item is QueueItem => item !== null)
      .sort((a, b) => {
        const da = a.days ?? 99999;
        const db = b.days ?? 99999;
        return da - db;
      });
  }, [plans, subs]);

  const dueNow = queue.filter((item) => item.chargeable && item.due);
  const scheduled = queue.filter((item) => item.chargeable && !item.due);
  const capped = queue.filter((item) => item.capReached);
  const missingPlan = subs.filter((sub) => sub.state === 'Active' && !plans.some((plan) => plan.id === sub.plan)).length;

  const onRefresh = async () => {
    setRefreshing(true);
    try { await refresh(); } finally { setRefreshing(false); }
  };

  return (
    <div className="collections page-enter">
      <PageHeading
        eyebrow="Collections"
        title="Collection queue"
        description="Active mandates the keeper can charge, ordered by next payment date. Nothing is marked collected until Stellar confirms the transaction."
        actions={
          <>
            <GlassButton variant="secondary" icon={<Icon name="refresh" size={15} />} loading={refreshing} onClick={() => void onRefresh()}>
              Refresh
            </GlassButton>
            <GlassButton variant="ghost" icon={<Icon name="plans" size={15} />} onClick={() => { navigate('/plans'); }}>
              View plans
            </GlassButton>
          </>
        }
      />

      <section className="queue-stats" aria-label="Queue summary">
        <div className="glass queue-stat">
          <span className="eyebrow">Active mandates</span>
          <strong className="num">{formatInteger(queue.length)}</strong>
          <small>{capped.length} at cycle cap</small>
        </div>
        <div className="glass queue-stat queue-stat--accent">
          <span className="eyebrow">Due now</span>
          <strong className="num">{formatInteger(dueNow.length)}</strong>
          <small>{dueNow.length ? 'Ready for the keeper' : 'Nothing due today'}</small>
        </div>
        <div className="glass queue-stat">
          <span className="eyebrow">Scheduled later</span>
          <strong className="num">{formatInteger(scheduled.length)}</strong>
          <small>Not yet at their billing date</small>
        </div>
        <div className="glass queue-stat">
          <span className="eyebrow">Under cap</span>
          <strong className="num">{formatInteger(queue.filter((item) => item.chargeable).length)}</strong>
          <small>Chargeable mandates</small>
        </div>
      </section>

      <Callout tone="info" title="How a keeper charge works" className="queue-note">
        The Renew keeper prepares and submits each charge with its own signer; the subscriber&apos;s wallet is not prompted. The transaction is simulated first,
        submitted to Stellar, and only counted as collected after the ledger confirms it. Charges attempted before the on-chain billing time can be rejected
        without moving funds and are recorded as failed attempts.
      </Callout>

      {missingPlan > 0 && (
        <Callout tone="warn" title={`${missingPlan} active ${missingPlan === 1 ? 'mandate has' : 'mandates have'} no matching plan`}>
          Their billing terms cannot be evaluated, so they are hidden from the queue below. Open the subscriber record to inspect them.
        </Callout>
      )}

      {loading && queue.length === 0 ? (
        <div className="glass panel">
          <div className="queue-skeleton" aria-hidden="true">
            {[0, 1, 2].map((index) => <span key={index} className="skeleton-line" style={{ width: `${92 - index * 8}%` }} />)}
          </div>
        </div>
      ) : queue.length === 0 ? (
        <div className="glass panel">
          <EmptyState
            illustration={<DitherTile level={4} className="empty-glyph"><Icon name="collections" size={26} /></DitherTile>}
            title="No active mandates to collect"
            description="Once a subscriber approves a checkout, their active mandate appears here with its next payment date and remaining cycles."
            action={
              <>
                <GlassButton variant="primary" icon={<Icon name="link" size={15} />} onClick={() => { navigate('/plans'); }}>
                  Share a checkout link
                </GlassButton>
                <GlassButton variant="ghost" icon={<Icon name="subscribers" size={15} />} onClick={() => { navigate('/subscribers'); }}>
                  View subscribers
                </GlassButton>
              </>
            }
          />
        </div>
      ) : (
        <div className="queue-groups">
          {dueNow.length > 0 && (
            <section className="glass panel queue-panel" aria-labelledby="queue-due-title">
              <SectionHead
                title={<span id="queue-due-title">Due now</span>}
                description="At or past their scheduled billing date and under the cycle cap."
                action={<StatusPill tone="warn">{dueNow.length} ready</StatusPill>}
              />
              <ul className="queue-list">
                {dueNow.map((item) => <QueueRow key={item.sub.id} item={item} onCharge={setChargeSub} />)}
              </ul>
            </section>
          )}

          {scheduled.length > 0 && (
            <section className="glass panel queue-panel" aria-labelledby="queue-scheduled-title">
              <SectionHead
                title={<span id="queue-scheduled-title">Scheduled</span>}
                description="Under the cycle cap but not yet at their billing date. You can open a charge to see the early-charge warning."
                action={<StatusPill tone="neutral">{scheduled.length} scheduled</StatusPill>}
              />
              <ul className="queue-list">
                {scheduled.map((item) => <QueueRow key={item.sub.id} item={item} onCharge={setChargeSub} />)}
              </ul>
            </section>
          )}

          {capped.length > 0 && (
            <section className="glass panel queue-panel" aria-labelledby="queue-capped-title">
              <SectionHead
                title={<span id="queue-capped-title">Cycle cap reached</span>}
                description="These mandates completed all of their authorized cycles on-chain. No further charges are possible."
                action={<StatusPill tone="muted">{capped.length} completed</StatusPill>}
              />
              <ul className="queue-list">
                {capped.map((item) => <QueueRow key={item.sub.id} item={item} onCharge={setChargeSub} />)}
              </ul>
            </section>
          )}
        </div>
      )}

      <ChargeModal open={Boolean(chargeSub)} onClose={() => setChargeSub(null)} sub={chargeSub} />
    </div>
  );
}
