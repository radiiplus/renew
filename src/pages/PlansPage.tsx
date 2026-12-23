import { useMemo, useState } from 'react';
import { useRenew } from '../state/RenewProvider';
import type { Plan } from '../types';
import { authorizationTotal, cycleSummary, formatInteger, formatUsd, intervalInfo } from '../lib/format';
import { checkoutLink } from '../lib/clipboard';
import { navigate } from '../lib/router';
import { Icon } from '../components/brand/icons';
import { GlassButton } from '../components/ui/GlassButton';
import { Callout, EmptyState, StatusPill, planTone } from '../components/ui/Feedback';
import { CopyButton, FilterChips, PageHeading } from '../components/ui/Bits';
import { GlassModal } from '../components/ui/GlassModal';
import { useToast } from '../components/ui/Toast';
import { PlanFormModal } from '../components/plans/PlanFormModal';
import { DitherStrip } from '../components/ui/DitherBackground';

type PlanFilter = 'all' | 'active' | 'archived';

export function PlansPage() {
  const { plans, deletePlan, archivePlan } = useRenew();
  const { toast } = useToast();
  const [filter, setFilter] = useState<PlanFilter>('all');
  const [createOpen, setCreateOpen] = useState(false);
  const [editPlan, setEditPlan] = useState<Plan | null>(null);
  const [archiveTarget, setArchiveTarget] = useState<Plan | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Plan | null>(null);
  const [busy, setBusy] = useState(false);
  const [modalError, setModalError] = useState<string | null>(null);

  const counts = useMemo(() => ({
    all: plans.length,
    active: plans.filter((plan) => plan.status === 'Active').length,
    archived: plans.filter((plan) => plan.status !== 'Active').length,
  }), [plans]);

  const filtered = useMemo(() => {
    const list = plans.filter((plan) => filter === 'all' ? true : filter === 'active' ? plan.status === 'Active' : plan.status !== 'Active');
    return [...list].sort((a, b) => Number(b.status === 'Active') - Number(a.status === 'Active'));
  }, [plans, filter]);

  const confirmArchive = async () => {
    if (!archiveTarget) return;
    setBusy(true); setModalError(null);
    try {
      await archivePlan(archiveTarget.id);
      toast({ title: 'Plan archived', detail: `${archiveTarget.name} is closed to new subscribers.`, tone: 'success' });
      setArchiveTarget(null);
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Unable to archive the plan.');
    } finally { setBusy(false); }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setBusy(true); setModalError(null);
    try {
      const res = await deletePlan(deleteTarget.id);
      if (res.archived) {
        toast({ title: 'Plan archived instead of deleted', detail: res.reason ? `${res.reason} — existing mandates were kept intact.` : 'Subscribers are attached, so the plan was kept.', tone: 'info' });
      } else {
        toast({ title: 'Plan deleted', detail: `${deleteTarget.name} was removed from the workspace.`, tone: 'success' });
      }
      setDeleteTarget(null);
    } catch (err) {
      setModalError(err instanceof Error ? err.message : 'Unable to delete the plan.');
    } finally { setBusy(false); }
  };

  return (
    <div className="plans-page">
      <PageHeading
        eyebrow="Catalog"
        title="Plans"
        description="Bounded subscription products. Every plan fixes a price, a billing interval and a cycle cap — subscribers authorize the ceiling before anything is charged."
        actions={<GlassButton variant="primary" icon={<Icon name="plus" size={16} />} onClick={() => setCreateOpen(true)}>Create a plan</GlassButton>}
      />

      <div className="toolbar">
        <FilterChips<PlanFilter>
          ariaLabel="Filter plans by status"
          value={filter}
          onChange={setFilter}
          options={[
            { value: 'all', label: 'All plans', count: counts.all },
            { value: 'active', label: 'Active', count: counts.active },
            { value: 'archived', label: 'Archived', count: counts.archived },
          ]}
        />
        <span className="toolbar-note mono">{counts.active} LIVE · {counts.archived} ARCHIVED</span>
      </div>

      {plans.length === 0 ? (
        <div className="glass panel">
          <EmptyState
            title="No plans yet"
            description="Create your first subscription plan. You will sign one transaction to register it on Stellar Testnet, and then you can share its checkout link."
            action={<GlassButton variant="primary" icon={<Icon name="plus" size={16} />} onClick={() => setCreateOpen(true)}>Create a plan</GlassButton>}
          />
        </div>
      ) : filtered.length === 0 ? (
        <div className="glass panel">
          <EmptyState
            compact
            title={filter === 'archived' ? 'No archived plans' : 'No active plans'}
            description={filter === 'archived' ? 'Archived plans appear here once you close one to new subscribers.' : 'Create a plan or switch the filter to see archived plans.'}
            action={<GlassButton size="sm" variant="secondary" onClick={() => setFilter('all')}>Show all plans</GlassButton>}
          />
        </div>
      ) : (
        <div className="plan-grid">
          {filtered.map((plan) => {
            const archived = plan.status !== 'Active';
            const interval = intervalInfo(plan.interval);
            const cycle = cycleSummary({ used: 0 }, plan.cycles);
            const total = authorizationTotal(plan.amount, plan.cycles);
            return (
              <article key={plan.id} className={`glass plan-card${archived ? ' is-archived' : ''}`}>
                <div className="plan-card-top">
                  <div className="plan-badges">
                    <StatusPill tone={planTone(plan.status)}>{plan.status}</StatusPill>
                    <span className="plan-interval mono">{interval.adjective.toUpperCase()}</span>
                  </div>
                  {plan.chain_id ? <span className="plan-chain mono" title="On-chain plan id">#{plan.chain_id}</span> : <span className="plan-chain mono muted" title="No on-chain id">OFF-CHAIN</span>}
                </div>

                <div className="plan-card-title">
                  <h3><a href={`#/plans/${encodeURIComponent(plan.id)}`}>{plan.name}</a></h3>
                  <p className="plan-card-id mono" title={plan.id}>{plan.id}</p>
                </div>

                <div className="plan-price-row">
                  <div className="plan-price">
                    <span className="plan-amount">{formatUsd(plan.amount)}</span>
                    <span className="plan-per">{interval.per} · {plan.currency}</span>
                  </div>
                  <div className="plan-cycle">
                    <strong>{cycle.unlimited ? '∞' : formatInteger(plan.cycles)}</strong>
                    <span>{cycle.unlimited ? 'open-ended' : plan.cycles === 1 ? 'cycle max' : 'cycles max'}</span>
                  </div>
                </div>

                <DitherStrip level={archived ? 2 : 4} height={8} className="plan-card-strip" />

                <dl className="plan-facts">
                  <div><dt>Subscribers</dt><dd>{formatInteger(plan.subscribers)}</dd></div>
                  <div><dt>Max authorization</dt><dd className="mono">{cycle.unlimited ? `${formatUsd(total)} / cycle` : formatUsd(total)}</dd></div>
                </dl>
                <p className="plan-auth-line">
                  {cycle.unlimited
                    ? `Open-ended · allowance requested ${formatUsd(plan.amount)} ${plan.currency} (one cycle at a time).`
                    : `${formatUsd(plan.amount)} × ${plan.cycles} = ${formatUsd(total)} ${plan.currency} max allowance per subscriber.`}
                </p>

                <div className="plan-copy-row">
                  <CopyButton text={plan.id} label="Copy ID" copiedLabel="ID copied" showLabel onCopied={() => toast({ title: 'Plan ID copied', tone: 'info' })} />
                  <CopyButton text={checkoutLink(plan.id)} label="Copy checkout link" copiedLabel="Link copied" showLabel onCopied={() => toast({ title: 'Checkout link copied', detail: 'Share it with subscribers to start a mandate.', tone: 'info' })} />
                </div>

                <div className="plan-card-actions">
                  <GlassButton variant="primary" size="sm" iconRight={<Icon name="arrowRight" size={14} />} onClick={() => navigate(`/plans/${encodeURIComponent(plan.id)}`)}>
                    Checkout &amp; details
                  </GlassButton>
                  <GlassButton size="sm" icon={<Icon name="edit" size={14} />} onClick={() => { setModalError(null); setEditPlan(plan); }}>
                    {plan.chain_id ? 'Edit' : 'Deploy plan'}
                  </GlassButton>
                  {!archived && (
                    <GlassButton size="sm" variant="ghost" icon={<Icon name="archive" size={14} />} onClick={() => { setModalError(null); setArchiveTarget(plan); }}>
                      Archive
                    </GlassButton>
                  )}
                  <GlassButton size="sm" variant="ghost" className="btn--danger-text" icon={<Icon name="trash" size={14} />} onClick={() => { setModalError(null); setDeleteTarget(plan); }} aria-label={`Delete ${plan.name}`}>
                    Delete
                  </GlassButton>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <PlanFormModal open={createOpen} onClose={() => setCreateOpen(false)} />
      <PlanFormModal open={Boolean(editPlan)} plan={editPlan} onClose={() => setEditPlan(null)} />

      <GlassModal
        open={Boolean(archiveTarget)}
        onClose={() => { if (!busy) setArchiveTarget(null); }}
        dismissible={!busy}
        size="sm"
        eyebrow="Close to new subscribers"
        title="Archive this plan?"
        description={archiveTarget ? `“${archiveTarget.name}” will stop accepting new subscribers.` : undefined}
      >
        <div className="confirm-body">
          <ul className="consequence-list">
            <li><Icon name="archive" size={15} /> New checkout links for this plan will be rejected with a clear message.</li>
            <li><Icon name="subscribers" size={15} /> {archiveTarget?.subscribers || 0} existing subscriber{archiveTarget?.subscribers === 1 ? '' : 's'} keep their mandates, schedules and payment history.</li>
            <li><Icon name="info" size={15} /> The on-chain plan record is untouched, and archived plans stay visible under the Archived filter.</li>
          </ul>
          {modalError && <Callout tone="error" title="Could not archive">{modalError}</Callout>}
          <div className="modal-actions-row">
            <GlassButton variant="ghost" onClick={() => setArchiveTarget(null)} disabled={busy}>Cancel</GlassButton>
            <GlassButton variant="primary" icon={<Icon name="archive" size={15} />} loading={busy} onClick={() => void confirmArchive()}>Archive</GlassButton>
          </div>
        </div>
      </GlassModal>

      <GlassModal
        open={Boolean(deleteTarget)}
        onClose={() => { if (!busy) setDeleteTarget(null); }}
        dismissible={!busy}
        size="sm"
        eyebrow="Remove plan"
        title="Delete this plan?"
        description={deleteTarget ? `“${deleteTarget.name}” will be removed from your workspace.` : undefined}
      >
        <div className="confirm-body">
          {deleteTarget && Number(deleteTarget.subscribers) > 0 ? (
            <Callout tone="warn" title="Subscribers are attached — this plan will be archived instead">
              {deleteTarget.subscribers} subscriber{deleteTarget.subscribers === 1 ? ' has a mandate' : 's have mandates'} on this plan. To keep their schedules, payment history and receipts intact, Renew archives the plan instead of deleting it. No new subscribers can join.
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
            <GlassButton variant="ghost" onClick={() => setDeleteTarget(null)} disabled={busy}>Cancel</GlassButton>
            <GlassButton variant="danger" icon={<Icon name={deleteTarget && Number(deleteTarget.subscribers) > 0 ? 'archive' : 'trash'} size={15} />} loading={busy} onClick={() => void confirmDelete()}>
              Delete
            </GlassButton>
          </div>
        </div>
      </GlassModal>
    </div>
  );
}
