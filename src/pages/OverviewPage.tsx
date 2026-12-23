import { useEffect, useMemo, useState } from 'react';
import { useRenew } from '../state/RenewProvider';
import type { Sub } from '../types';
import { api } from '../lib/api';
import { normalizeActivity } from '../lib/activity';
import {
  daysUntil, formatInteger, formatRelative, formatUsd, greeting, intervalInfo, isFullHash, longDate, relativeDay,
} from '../lib/format';
import { navigate } from '../lib/router';
import { isChargeable } from '../lib/tx';
import { Icon } from '../components/brand/icons';
import type { IconName } from '../components/brand/icons';
import { GlassButton } from '../components/ui/GlassButton';
import { Callout, EmptyState, StatusPill } from '../components/ui/Feedback';
import { Avatar, PageHeading, SectionHead } from '../components/ui/Bits';
import { DitherTile } from '../components/ui/DitherBackground';
import { PlanFormModal } from '../components/plans/PlanFormModal';
import { ChargeModal } from '../components/collections/ChargeModal';

const CATEGORY_ICON: Record<string, IconName> = {
  plan: 'plans', update: 'edit', subscribe: 'user', approve: 'shield', charge: 'bolt',
  charge_submitted: 'clock', fail: 'alert', cancel: 'pause', revoke: 'lock', other: 'activity',
};

export function OverviewPage() {
  const { overview, overviewError, wallet, refresh, loading } = useRenew();
  const merchant = overview?.merchant;
  const metric = overview?.metrics;
  const plans = overview?.plans || [];
  const subs = overview?.subs || [];
  const events = useMemo(() => normalizeActivity(overview?.activity || [], overview?.plans || [], overview?.subs || []), [overview]);
  const [status, setStatus] = useState<{rpc:boolean;keeper:boolean;contract:boolean;checked:string} | null>(null);
  const [statusError, setStatusError] = useState(false);
  useEffect(() => {
    if (!overview) return;
    let active = true;
    setStatus(null); setStatusError(false);
    void api<{rpc:boolean;keeper:boolean;contract:boolean;checked:string}>('/api/status')
      .then(value => { if (active) setStatus(value); })
      .catch(() => { if (active) setStatusError(true); });
    return () => { active = false; };
  }, [overview?.updated]);
  const [planModal, setPlanModal] = useState(false);
  const [chargeSub, setChargeSub] = useState<Sub | null>(null);

  const derived = useMemo(() => {
    const planById = new Map(plans.map((plan) => [plan.id, plan]));
    const upcoming = (overview?.upcoming || [])
      .map(sub => ({sub,plan:planById.get(sub.plan),days:daysUntil(sub.next) ?? 9999}));
    const sortedEvents = [...events].sort((a, b) => (Date.parse(b.time) || 0) - (Date.parse(a.time) || 0));
    const failedEvents = sortedEvents.filter((event) => event.category === 'fail');
    return { upcoming, sortedEvents, failedEvents };
  }, [overview, plans, subs, events]);

  const collected = Number(metric?.collected ?? 0);
  const failedCount = Number(metric?.failedCharges ?? 0);
  const walletBalance = wallet && wallet.bal !== null && wallet.bal !== undefined ? formatUsd(wallet.bal) : null;
  const mrr = Number(metric?.mrr ?? 0);
  const workspaceName = merchant?.name || 'merchant';

  const stats: { label: string; value: string; note: string; icon: IconName; accent?: boolean; href?: string }[] = [
    { label: 'Collected', value: formatUsd(collected), note: `${formatInteger(metric?.confirmedCharges ?? 0)} confirmed ${metric?.confirmedCharges === 1 ? 'charge' : 'charges'} · USDC`, icon: 'bolt', accent: true },
    { label: 'Active subscribers', value: formatInteger(metric?.subs ?? 0), note: metric?.pendingSubs ? `${metric.pendingSubs} awaiting allowance approval` : 'Linked mandates below their cycle cap', icon: 'subscribers' },
    { label: 'Active plans', value: formatInteger(metric?.activePlans ?? 0), note: `${metric?.draftPlans ?? 0} drafts / ${metric?.archivedPlans ?? 0} archived`, icon: 'plans' },
    { label: 'Charges due', value: formatInteger(metric?.dueCharges ?? 0), note: `${metric?.scheduledCharges ?? 0} scheduled for later`, icon: 'collections', href: '#/collections' },
  ];

  if (!overview) return (
    <div className="overview">
      <PageHeading title="Overview" description="Workspace totals from saved subscriptions and confirmed receipts." />
      <Callout tone={overviewError ? 'error' : 'info'} title={overviewError ? 'Overview unavailable' : 'Loading overview'}
        action={<GlassButton variant="secondary" loading={loading} onClick={() => void refresh()}>Retry</GlassButton>}>
        {overviewError || 'Fetching the current workspace snapshot.'}
      </Callout>
    </div>
  );

  return (
    <div className="overview">
      {overviewError && <Callout tone="error" title="Refresh failed">{overviewError} Showing the last saved snapshot.</Callout>}
      <PageHeading
        eyebrow={longDate()}
        title={<>{greeting()}, <em>{workspaceName}</em>.</>}
        description={`Snapshot fetched at ${new Date(overview.updated).toLocaleTimeString()}.`}
        actions={
          <>
            <GlassButton variant="ghost" loading={loading} icon={<Icon name="refresh" size={16} />} onClick={() => void refresh()}>Refresh</GlassButton>
            <GlassButton variant="secondary" icon={<Icon name="collections" size={16} />} onClick={() => navigate('/collections')}>
              Collection queue
            </GlassButton>
            <GlassButton variant="primary" icon={<Icon name="plus" size={16} />} onClick={() => setPlanModal(true)}>
              Create a plan
            </GlassButton>
          </>
        }
      />

      <section className="stat-grid" aria-label="Workspace metrics">
        {stats.map((stat) => {
          const inner = (
            <>
              <div className="stat-top">
                <span className="stat-label">{stat.label}</span>
                <span className="stat-icon" aria-hidden="true"><Icon name={stat.icon} size={17} /></span>
              </div>
              <div className={`stat-value num${stat.accent ? ' stat-value--accent' : ''}`}>{stat.value}</div>
              <div className="stat-note">
                <span>{stat.note}</span>
                {stat.href && <span className="stat-go"><Icon name="arrowUpRight" size={14} /></span>}
              </div>
            </>
          );
          return stat.href ? (
            <a key={stat.label} className="glass stat-card glass--interactive" href={stat.href}>{inner}</a>
          ) : (
            <div key={stat.label} className="glass stat-card">{inner}</div>
          );
        })}
      </section>

      <section className="meta-strip glass glass--flat" aria-label="Workspace snapshot">
        <div className="meta-item">
          <span className="eyebrow">Monthly recurring revenue</span>
          <strong className="mono">{formatUsd(mrr)}</strong>
          <small>Normalized from active, linked subscriptions</small>
        </div>
        <div className="meta-item">
          <span className="eyebrow">Wallet balance</span>
          <strong className="mono">{walletBalance ?? '—'}</strong>
          <small>{walletBalance ? `${wallet?.cur || 'USDC'} on Stellar Testnet` : 'Live balance unavailable — hidden'}</small>
        </div>
        <div className="meta-item">
          <span className="eyebrow">Charge success rate</span>
          <strong className="mono">{metric && metric.confirmedCharges + metric.failedCharges > 0 ? `${metric.rate.toFixed(1)}%` : 'No attempts'}</strong>
          <small>{failedCount} failed {failedCount === 1 ? 'attempt' : 'attempts'} on record</small>
        </div>
        <div className="meta-item">
          <span className="eyebrow">Settlement readiness</span>
          <strong className="mono">{statusError ? 'Unavailable' : !status ? 'Checking...' : !status.rpc ? 'RPC offline' : !status.contract ? 'No contract' : !status.keeper ? 'No keeper' : 'RPC healthy'}</strong>
          <small>{status ? `Checked ${new Date(status.checked).toLocaleTimeString()} / keeper ${status.keeper ? 'configured' : 'missing'}` : 'Waiting for a live API health result'}</small>
        </div>
      </section>

      <div className="dash-grid">
        <section className="glass panel feed-panel" aria-labelledby="recent-activity-title">
          <SectionHead
            title={<span id="recent-activity-title">Recent activity</span>}
            description="Contract events and workspace actions, newest first."
            action={<a className="link-btn" href="#/activity">View all <Icon name="arrowRight" size={14} /></a>}
          />
          {derived.sortedEvents.length === 0 ? (
            <EmptyState
              compact
              title="No activity yet"
              description="Deploy your first plan and the ledger will start filling with real events."
              action={<GlassButton variant="primary" size="sm" icon={<Icon name="plus" size={14} />} onClick={() => setPlanModal(true)}>Create a plan</GlassButton>}
            />
          ) : (
            <ul className="feed-list">
              {derived.sortedEvents.slice(0, 6).map((event) => (
                <li key={event.id}>
                  <a className="feed-row" href={`#/activity/${encodeURIComponent(event.id)}`}>
                    <DitherTile level={event.category === 'charge' || event.category === 'approve' || event.category === 'subscribe' || event.category === 'plan' ? 5 : 3} className="feed-glyph">
                      <Icon name={CATEGORY_ICON[event.category] || 'activity'} size={16} />
                    </DitherTile>
                    <span className="feed-text">
                      <strong>{event.title}</strong>
                      <span>{event.description}</span>
                      <small>{formatRelative(event.time)}{event.hash && isFullHash(event.hash) ? <> · <span className="mono">{event.hash.slice(0, 8)}…</span></> : null}</small>
                    </span>
                    <span className={`feed-amount mono${event.positive ? ' is-positive' : ''}`}>{event.amount && event.amount !== '—' ? event.amount : ''}</span>
                  </a>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="glass panel upcoming-panel" aria-labelledby="upcoming-title">
          <SectionHead
            title={<span id="upcoming-title">Upcoming collections</span>}
            description="Active mandates ordered by next payment date."
            action={<a className="link-btn" href="#/collections">Queue <Icon name="arrowRight" size={14} /></a>}
          />
          {derived.upcoming.length === 0 ? (
            <EmptyState
              compact
              title="No active mandates"
              description="When someone subscribes through a checkout link, their mandate shows up here."
            />
          ) : (
            <ul className="upcoming-list">
              {derived.upcoming.map(({ sub, plan }) => {
                const chargeable = Boolean(plan && isChargeable(sub, plan));
                const due = Date.parse(sub.next) <= Date.now();
                return (
                  <li key={sub.id} className="upcoming-row">
                    <Avatar name={sub.mail} size="sm" />
                    <a className="upcoming-main" href={`#/subscribers/${encodeURIComponent(sub.id)}`}>
                      <strong>{sub.mail}</strong>
                      <span>{plan?.name} · {formatUsd(Number(plan?.amount || 0))} {intervalInfo(String(plan?.interval || 'Monthly')).per}</span>
                    </a>
                    <div className="upcoming-side">
                      <span className={`upcoming-when${due ? ' is-due' : ''}`}>{relativeDay(sub.next)}</span>
                      <GlassButton
                        size="sm"
                        variant={due ? 'primary' : 'secondary'}
                        icon={<Icon name="bolt" size={13} />}
                        disabled={!chargeable || !due}
                        onClick={() => setChargeSub(sub)}
                        aria-label={`Charge ${sub.mail} now`}
                        title={!chargeable ? 'Mandate is not chargeable' : !due ? 'The billing interval has not elapsed' : 'Open keeper charge'}
                      >
                        {due ? 'Charge' : 'Scheduled'}
                      </GlassButton>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section className="glass panel failed-panel" aria-labelledby="failed-title">
          <SectionHead
            title={<span id="failed-title">Failed charges</span>}
            description="Attempts rejected by simulation or the chain."
            action={<StatusPill tone={failedCount > 0 ? 'bad' : 'ok'}>{failedCount} {failedCount === 1 ? 'failure' : 'failures'}</StatusPill>}
          />
          {derived.failedEvents.length === 0 ? (
            <div className="quiet-state">
              <span className="quiet-icon" aria-hidden="true"><Icon name="shield" size={18} /></span>
              <div>
                <strong>{failedCount > 0 ? 'Failure details unavailable' : 'No failed charges on record'}</strong>
                <p>{failedCount > 0 ? `${failedCount} historical failure${failedCount === 1 ? '' : 's'} recorded in metrics — details are no longer in the activity window.` : 'When the keeper cannot complete a charge, the attempt is logged here with its reason.'}</p>
              </div>
            </div>
          ) : (
            <ul className="failed-list">
              {derived.failedEvents.slice(0, 3).map((event) => (
                <li key={event.id}>
                  <a className="failed-row" href={`#/activity/${encodeURIComponent(event.id)}`}>
                    <span className="failed-icon" aria-hidden="true"><Icon name="alert" size={16} /></span>
                    <span className="failed-text">
                      <strong>{event.sub?.mail || event.plan?.name || 'Charge attempt'}</strong>
                      <span>{event.description}</span>
                      <small>{formatRelative(event.time)}</small>
                    </span>
                    <Icon name="chevronRight" size={15} />
                  </a>
                </li>
              ))}
            </ul>
          )}
          {derived.failedEvents.length > 0 && (
            <p className="panel-foot-note">Failed attempts never move funds. Open a row to inspect its receipt and recorded reason.</p>
          )}
        </section>

        <section className="glass panel quick-panel" aria-labelledby="quick-title">
          <SectionHead title={<span id="quick-title">Quick actions</span>} description="Jump straight to the work." />
          <div className="quick-grid">
            <button type="button" className="quick-action" onClick={() => setPlanModal(true)}>
              <span className="quick-icon" aria-hidden="true"><Icon name="plus" size={17} /></span>
              <span><strong>Create a plan</strong><small>Deploy a capped subscription</small></span>
              <Icon name="arrowUpRight" size={15} className="quick-arrow" />
            </button>
            <a className="quick-action" href="#/collections">
              <span className="quick-icon" aria-hidden="true"><Icon name="bolt" size={17} /></span>
              <span><strong>Charge a subscription</strong><small>{metric?.dueCharges ?? 0} due now / {metric?.scheduledCharges ?? 0} scheduled</small></span>
              <Icon name="arrowUpRight" size={15} className="quick-arrow" />
            </a>
            <a className="quick-action" href="#/subscribers">
              <span className="quick-icon" aria-hidden="true"><Icon name="subscribers" size={17} /></span>
              <span><strong>Review subscribers</strong><small>Mandates, cycles and history</small></span>
              <Icon name="arrowUpRight" size={15} className="quick-arrow" />
            </a>
            <a className="quick-action" href="#/portal">
              <span className="quick-icon" aria-hidden="true"><Icon name="repeat" size={17} /></span>
              <span><strong>Open subscriber portal</strong><small>See what subscribers see</small></span>
              <Icon name="arrowUpRight" size={15} className="quick-arrow" />
            </a>
          </div>
          {wallet?.unavailable && (
            <Callout tone="info" className="quick-note">
              The live token balance could not be read. Subscription totals and activity come from saved workspace records.
            </Callout>
          )}
        </section>
      </div>

      <PlanFormModal open={planModal} onClose={() => setPlanModal(false)} />
      <ChargeModal open={Boolean(chargeSub)} onClose={() => setChargeSub(null)} sub={chargeSub} />
    </div>
  );
}
