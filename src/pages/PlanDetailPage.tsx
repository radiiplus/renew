import { useMemo, useState } from 'react';
import { useRenew } from '../state/RenewProvider';
import { eventsForPlan } from '../lib/activity';
import type { NormalizedEvent } from '../lib/activity';
import { authorizationTotal, cycleSummary, formatInteger, formatRelative, formatUsd, intervalInfo, relativeDay } from '../lib/format';
import { checkoutLink } from '../lib/clipboard';
import { navigate } from '../lib/router';
import { Icon } from '../components/brand/icons';
import { GlassButton } from '../components/ui/GlassButton';
import { Callout, EmptyState, StatusPill, planTone } from '../components/ui/Feedback';
import { Avatar, CopyButton, KeyValue, ProgressBar, SectionHead, Tabs } from '../components/ui/Bits';
import type { TabItem } from '../components/ui/Bits';
import { GlassModal } from '../components/ui/GlassModal';
import { PlanFormModal } from '../components/plans/PlanFormModal';
import { useToast } from '../components/ui/Toast';

function PaymentRow({ event, network }: { event: NormalizedEvent; network?: string }) {
  return (
    <li>
      <a className="pay-row" href={`#/activity/${encodeURIComponent(event.id)}`}>
        <span className={`pay-icon pay-icon--${event.category}`} aria-hidden="true">
          <Icon name={event.category === 'fail' ? 'alert' : event.category === 'charge_submitted' ? 'clock' : 'bolt'} size={16} />
        </span>
        <span className="pay-text">
          <strong>{event.sub?.mail || event.title}</strong>
          <span>{event.description}</span>
          <small>{formatRelative(event.time)}{event.onChain ? ' · on-chain event' : ' · off-chain record'}</small>
        </span>
        <span className={`pay-amount mono${event.positive ? ' is-positive' : ''}`}>{event.amount && event.amount !== '—' ? event.amount : '—'}</span>
        <Icon name="chevronRight" size={15} className="pay-chevron" />
      </a>
    </li>
  );
}

export function PlanDetailPage({ id }: { id: string }) {
  const { plans, subs, events, chainInfo, archivePlan, deletePlan } = useRenew();
  const { toast } = useToast();
  const plan = plans.find((item) => item.id === id) || null;

  const [tab, setTab] = useState('overview');
  const [editOpen, setEditOpen] = useState(false);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  const planSubs = useMemo(() => (plan ? subs.filter((sub) => sub.plan === plan.id) : []), [plan, subs]);
  const related = useMemo(() => {
    if (!plan) return [];
    return eventsForPlan(events, plan, subs).sort((a, b) => (Date.parse(b.time) || 0) - (Date.parse(a.time) || 0));
  }, [plan, events, subs]);
  const payments = useMemo(() => related.filter((event) => ['charge', 'charge_submitted', 'fail'].includes(event.category)), [related]);

  if (!plan) {
    return (
      <div className="plan-detail">
        <a className="back-link" href="#/plans"><Icon name="arrowLeft" size={15} /> All plans</a>
        <div className="glass panel">
          <EmptyState
            title="Plan not found"
            description="This plan may have been deleted, or the link points to a plan that no longer exists in this workspace."
            action={<GlassButton variant="primary" onClick={() => navigate('/plans')}>Back to plans</GlassButton>}
          />
        </div>
      </div>
    );
  }

  const archived = plan.status !== 'Active';
  const interval = intervalInfo(plan.interval);
  const cycle = cycleSummary({ used: 0 }, plan.cycles);
  const total = authorizationTotal(plan.amount, plan.cycles);
  const activeSubs = planSubs.filter((sub) => sub.state === 'Active');
  const pendingSubs = planSubs.filter((sub) => sub.state === 'Pending');
  const cancelledSubs = planSubs.filter((sub) => sub.state === 'Cancelled');
  const confirmedCount = payments.filter((event) => event.category === 'charge').length;
  const failedCount = payments.filter((event) => event.category === 'fail').length;

  const tabs: TabItem[] = [
    { id: 'overview', label: 'Overview' },
    { id: 'subscribers', label: 'Subscribers', count: planSubs.length },
    { id: 'payments', label: 'Payment history', count: payments.length },
    { id: 'settings', label: 'Settings' },
  ];

  const confirmArchive = async () => {
    setBusy(true); setModalError(null);
    try {
      await archivePlan(plan.id);
      toast({ title: 'Plan archived', detail: `${plan.name} is closed to new subscribers.`, tone: 'success' });
      setArchiveOpen(false);
    } catch (err) { setModalError(err instanceof Error ? err.message : 'Unable to archive the plan.'); }
    finally { setBusy(false); }
  };

  const confirmDelete = async () => {
    setBusy(true); setModalError(null);
    try {
      const res = await deletePlan(plan.id);
      setDeleteOpen(false);
      if (res.archived) {
        toast({ title: 'Plan archived instead of deleted', detail: res.reason ? `${res.reason} — existing mandates were kept intact.` : 'Subscribers are attached, so the plan was kept.', tone: 'info' });
      } else {
        toast({ title: 'Plan deleted', detail: `${plan.name} was removed from the workspace.`, tone: 'success' });
        navigate('/plans');
      }
    } catch (err) { setModalError(err instanceof Error ? err.message : 'Unable to delete the plan.'); }
    finally { setBusy(false); }
  };

  return (
    <div className="plan-detail">
      <a className="back-link" href="#/plans"><Icon name="arrowLeft" size={15} /> All plans</a>

      <section className="glass glass--raised plan-hero">
        <div className="plan-hero-main">
          <div className="plan-badges">
            <StatusPill tone={planTone(plan.status)}>{plan.status}</StatusPill>
            <span className="plan-interval mono">{interval.adjective.toUpperCase()} BILLING</span>
            {plan.chain_id ? <span className="plan-interval mono">PLAN #{plan.chain_id}</span> : <span className="plan-interval mono">NOT ON-CHAIN</span>}
          </div>
          <h1 className="plan-hero-title">{plan.name}</h1>
          <div className="plan-hero-id">
            <span className="mono muted">{plan.id}</span>
            <CopyButton text={plan.id} label="Copy plan ID" />
          </div>
          <p className="plan-hero-desc">
            {cycle.unlimited
              ? `Open-ended ${interval.adjective} subscription at ${formatUsd(plan.amount)} ${plan.currency}. Subscribers authorize a ${formatUsd(total)} ${plan.currency} allowance covering one cycle at a time.`
              : `${formatUsd(plan.amount)} ${plan.currency} billed ${interval.per} for up to ${plan.cycles} ${plan.cycles === 1 ? 'cycle' : 'cycles'}. Each subscriber authorizes at most ${formatUsd(total)} ${plan.currency} in total.`}
          </p>
        </div>
        <div className="plan-hero-side">
          <div className="plan-hero-price">
            <span className="plan-hero-amount">{formatUsd(plan.amount)}</span>
            <span className="plan-hero-per">{interval.per} · {plan.currency}</span>
          </div>
          <div className="plan-hero-actions">
            <CopyButton text={checkoutLink(plan.id)} label="Copy checkout link" copiedLabel="Checkout link copied" showLabel className="copy-btn--solid" onCopied={() => toast({ title: 'Checkout link copied', detail: 'Share it with subscribers to start a mandate.', tone: 'info' })} />
            <GlassButton icon={<Icon name="edit" size={15} />} onClick={() => setEditOpen(true)}>{plan.chain_id ? 'Edit' : 'Deploy plan'}</GlassButton>
            {!archived && (
              <GlassButton variant="ghost" icon={<Icon name="archive" size={15} />} onClick={() => { setModalError(null); setArchiveOpen(true); }}>Archive</GlassButton>
            )}
            <GlassButton variant="ghost" className="btn--danger-text" icon={<Icon name="trash" size={15} />} onClick={() => { setModalError(null); setDeleteOpen(true); }}>Delete</GlassButton>
          </div>
        </div>
      </section>

      <Tabs tabs={tabs} active={tab} onChange={setTab} ariaLabel="Plan sections" className="plan-tabs" />

      <div className="tab-panel page-enter" key={tab} role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
        {tab === 'overview' && (
          <div className="plan-overview-grid">
            <section className="glass panel">
              <SectionHead title="Authorization ceiling" description="What a subscriber agrees to before the first charge." />
              <div className="auth-formula auth-formula--card">
                <span className="auth-term">{formatUsd(plan.amount)}</span>
                <span className="auth-op" aria-hidden="true">×</span>
                <span className="auth-term">{Math.max(1, plan.cycles)}</span>
                <span className="auth-op" aria-hidden="true">=</span>
                <span className="auth-total">{formatUsd(total)}</span>
              </div>
              <p className="auth-preview-copy">
                {cycle.unlimited
                  ? `Open-ended: ${formatUsd(total)} ${plan.currency} is the allowance requested for one cycle at a time. The subscriber must approve again when the allowance runs out.`
                  : `Each subscriber grants a token allowance of at most ${formatUsd(total)} ${plan.currency} to the Renew contract. The mandate stops after ${plan.cycles} ${plan.cycles === 1 ? 'charge' : 'charges'}.`}
              </p>
              <dl className="kv-list">
                <KeyValue label="Amount per cycle"><span className="mono">{formatUsd(plan.amount)} {plan.currency}</span></KeyValue>
                <KeyValue label="Billing interval">{interval.every} ({interval.seconds.toLocaleString('en-US')}s on-chain)</KeyValue>
                <KeyValue label="Cycle cap">{cycle.unlimited ? 'Open-ended (0 on-chain)' : `${plan.cycles} cycles`}</KeyValue>
                <KeyValue label="Max token allowance"><span className="mono">{formatUsd(total)} {plan.currency}</span></KeyValue>
                <KeyValue label="Token contract" mono>{chainInfo?.contract ? 'Configured USDC token (see Settings)' : 'Not configured'}</KeyValue>
              </dl>
              <Callout tone="info" className="plan-note">
                The token allowance is a separate approval from the mandate. Subscribers can revoke it at any time, which stops future charges until they approve again.
              </Callout>
            </section>

            <div className="plan-overview-side">
              <section className="glass panel">
                <SectionHead title="Performance" description="Across every mandate on this plan." />
                <div className="mini-stat-grid">
                  <div className="mini-stat"><span>Active</span><strong className="num">{activeSubs.length}</strong><small>mandates</small></div>
                  <div className="mini-stat"><span>Pending</span><strong className="num">{pendingSubs.length}</strong><small>awaiting allowance</small></div>
                  <div className="mini-stat"><span>Confirmed</span><strong className="num">{confirmedCount}</strong><small>charges recorded</small></div>
                  <div className="mini-stat"><span>Failed</span><strong className="num">{failedCount}</strong><small>charge attempts</small></div>
                </div>
                <dl className="kv-list">
                  <KeyValue label="Cancelled mandates">{cancelledSubs.length}</KeyValue>
                  <KeyValue label="Subscribers on plan">{formatInteger(plan.subscribers)}</KeyValue>
                </dl>
              </section>

              <section className="glass panel">
                <SectionHead
                  title="Recent payments"
                  description="Newest charges and failures for this plan."
                  action={<button type="button" className="link-btn" onClick={() => setTab('payments')}>All payments <Icon name="arrowRight" size={14} /></button>}
                />
                {payments.length === 0 ? (
                  <EmptyState compact title="No payments yet" description="Confirmed and failed charges will appear here with their receipts." />
                ) : (
                  <ul className="pay-list">{payments.slice(0, 4).map((event) => <PaymentRow key={event.id} event={event} network={chainInfo?.network} />)}</ul>
                )}
              </section>
            </div>
          </div>
        )}

        {tab === 'subscribers' && (
          <section className="glass panel">
            <SectionHead
              title="Subscribers on this plan"
              description={`${planSubs.length} mandate${planSubs.length === 1 ? '' : 's'} linked to ${plan.name}.`}
              action={<CopyButton text={checkoutLink(plan.id)} label="Copy checkout link" copiedLabel="Link copied" showLabel onCopied={() => toast({ title: 'Checkout link copied', tone: 'info' })} />}
            />
            {planSubs.length === 0 ? (
              <EmptyState
                title="No subscribers yet"
                description={archived ? 'This plan is archived, so new subscribers cannot join it.' : 'Share the checkout link with your first subscriber. Once they sign the mandate and approve allowance, they will show up here.'}
                action={!archived ? <CopyButton text={checkoutLink(plan.id)} label="Copy checkout link" copiedLabel="Link copied" showLabel onCopied={() => toast({ title: 'Checkout link copied', tone: 'info' })} /> : undefined}
              />
            ) : (
              <ul className="sub-rows">
                {planSubs.map((sub) => {
                  const subCycle = cycleSummary(sub, plan.cycles);
                  return (
                    <li key={sub.id}>
                      <a className="sub-row" href={`#/subscribers/${encodeURIComponent(sub.id)}`}>
                        <Avatar name={sub.mail} size="sm" />
                        <span className="sub-row-main">
                          <strong>{sub.mail}</strong>
                          <span className="mono muted">{sub.id}</span>
                        </span>
                        <span className="sub-row-cycles">
                          <span>{subCycle.unlimited ? `${subCycle.completed} billed · open-ended` : `${subCycle.completed} / ${plan.cycles} cycles`}</span>
                          {!subCycle.unlimited && <ProgressBar value={subCycle.pct} label="Cycles completed" />}
                        </span>
                        <span className="sub-row-next">
                          <span>Next</span>
                          <strong>{relativeDay(sub.next)}</strong>
                        </span>
                        <StatusPill tone={sub.state === 'Active' ? 'ok' : sub.state === 'Pending' ? 'warn' : 'muted'}>{sub.state}</StatusPill>
                        <Icon name="chevronRight" size={15} className="row-chevron" />
                      </a>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        )}

        {tab === 'payments' && (
          <section className="glass panel">
            <SectionHead title="Payment history" description="Every charge attempt linked to this plan, confirmed or failed. Open a row for its receipt." />
            {payments.length === 0 ? (
              <EmptyState title="No payments recorded" description="When the keeper charges a mandate on this plan, the confirmed receipt or failed attempt appears here." />
            ) : (
              <ul className="pay-list pay-list--full">{payments.map((event) => <PaymentRow key={event.id} event={event} network={chainInfo?.network} />)}</ul>
            )}
          </section>
        )}

        {tab === 'settings' && (
          <div className="plan-settings-grid">
            <section className="glass panel">
              <SectionHead title="Plan metadata" description="Billing details stored with this plan." action={<GlassButton size="sm" icon={<Icon name="edit" size={14} />} onClick={() => setEditOpen(true)}>{plan.chain_id ? 'Edit' : 'Deploy plan'}</GlassButton>} />
              <dl className="kv-list">
                <KeyValue label="Plan ID" mono wide>{plan.id} <CopyButton text={plan.id} label="Copy plan ID" /></KeyValue>
                <KeyValue label="On-chain plan ID" mono>{plan.chain_id ? `#${plan.chain_id}` : 'Not registered on-chain'}</KeyValue>
                <KeyValue label="Status"><StatusPill tone={planTone(plan.status)}>{plan.status}</StatusPill></KeyValue>
                <KeyValue label="Price" mono>{formatUsd(plan.amount)} {plan.currency}</KeyValue>
                <KeyValue label="Interval">{interval.every}</KeyValue>
                <KeyValue label="Cycle cap">{cycle.unlimited ? 'Open-ended' : `${plan.cycles} cycles`}</KeyValue>
                <KeyValue label="Checkout link" wide>
                  <span className="mono addr-break">{checkoutLink(plan.id)}</span>
                  <CopyButton text={checkoutLink(plan.id)} label="Copy checkout link" />
                </KeyValue>
              </dl>
              <Callout tone="info" className="plan-note">
                The price is immutable once a plan is registered on-chain. Name, interval and cycle cap are workspace billing metadata and can be edited; create a replacement plan to change the price.
              </Callout>
            </section>

            <div className="plan-settings-side">
              <section className="glass panel">
                <SectionHead title="Availability" description="Control whether new subscribers can join." />
                {archived ? (
                  <Callout tone="neutral" title="Archived">
                    This plan is closed to new subscribers. Checkout links are rejected with a clear message while existing mandates keep billing normally.
                  </Callout>
                ) : (
                  <>
                    <p className="panel-copy">Archiving stops new subscribers from joining. {planSubs.length} existing mandate{planSubs.length === 1 ? '' : 's'} continue to be billed, with history intact.</p>
                    <GlassButton icon={<Icon name="archive" size={15} />} onClick={() => { setModalError(null); setArchiveOpen(true); }}>Archive</GlassButton>
                  </>
                )}
              </section>
              <section className="glass panel panel--danger">
                <SectionHead title="Delete plan" description="Remove this plan from the workspace." />
                {planSubs.length > 0 ? (
                  <Callout tone="warn" title="Subscribers are attached">
                    Deleting archives this plan automatically instead of removing it, so the {planSubs.length} linked mandate{planSubs.length === 1 ? '' : 's'} and their receipts stay intact.
                  </Callout>
                ) : (
                  <p className="panel-copy">This plan has no subscribers and will be removed from the workspace. The record on Stellar cannot be erased, but it will no longer be tracked here.</p>
                )}
                <GlassButton variant="danger" icon={<Icon name="trash" size={15} />} onClick={() => { setModalError(null); setDeleteOpen(true); }}>Delete</GlassButton>
              </section>
            </div>
          </div>
        )}
      </div>

      <PlanFormModal open={editOpen} plan={plan} onClose={() => setEditOpen(false)} />

      <GlassModal
        open={archiveOpen}
        onClose={() => { if (!busy) setArchiveOpen(false); }}
        dismissible={!busy}
        size="sm"
        eyebrow="Close to new subscribers"
        title="Archive this plan?"
        description={`“${plan.name}” will stop accepting new subscribers.`}
      >
        <div className="confirm-body">
          <ul className="consequence-list">
            <li><Icon name="archive" size={15} /> New checkout links for this plan will be rejected with a clear message.</li>
            <li><Icon name="subscribers" size={15} /> {planSubs.length} existing subscriber{planSubs.length === 1 ? '' : 's'} keep their mandates, schedules and payment history.</li>
            <li><Icon name="info" size={15} /> The on-chain plan record is untouched, and the plan stays visible under the Archived filter.</li>
          </ul>
          {modalError && <Callout tone="error" title="Could not archive">{modalError}</Callout>}
          <div className="modal-actions-row">
            <GlassButton variant="ghost" onClick={() => setArchiveOpen(false)} disabled={busy}>Cancel</GlassButton>
            <GlassButton variant="primary" icon={<Icon name="archive" size={15} />} loading={busy} onClick={() => void confirmArchive()}>Archive</GlassButton>
          </div>
        </div>
      </GlassModal>

      <GlassModal
        open={deleteOpen}
        onClose={() => { if (!busy) setDeleteOpen(false); }}
        dismissible={!busy}
        size="sm"
        eyebrow="Remove plan"
        title="Delete this plan?"
        description={`“${plan.name}” will be removed from your workspace.`}
      >
        <div className="confirm-body">
          {planSubs.length > 0 ? (
            <Callout tone="warn" title="Subscribers are attached — this plan will be archived instead">
              {planSubs.length} subscriber{planSubs.length === 1 ? ' has a mandate' : 's have mandates'} on this plan. To keep their schedules, payment history and receipts intact, Renew archives the plan instead of deleting it. No new subscribers can join.
            </Callout>
          ) : (
            <ul className="consequence-list">
              <li><Icon name="trash" size={15} /> The plan disappears from Renew and its checkout link stops working.</li>
              <li><Icon name="info" size={15} /> The plan record already registered on Stellar cannot be erased from the chain, but it will no longer be tracked in this workspace.</li>
              <li><Icon name="shield" size={15} /> This action cannot be undone.</li>
            </ul>
          )}
          {modalError && <Callout tone="error" title="Could not delete">{modalError}</Callout>}
          <div className="modal-actions-row">
            <GlassButton variant="ghost" onClick={() => setDeleteOpen(false)} disabled={busy}>Cancel</GlassButton>
            <GlassButton variant="danger" icon={<Icon name={planSubs.length > 0 ? 'archive' : 'trash'} size={15} />} loading={busy} onClick={() => void confirmDelete()}>Delete</GlassButton>
          </div>
        </div>
      </GlassModal>
    </div>
  );
}
