import { useMemo, useState } from 'react';
import { useRenew } from '../state/RenewProvider';
import type { Sub } from '../types';
import { cycleSummary, formatDate, formatUsd, intervalInfo, relativeDay } from '../lib/format';
import { navigate } from '../lib/router';
import { Icon } from '../components/brand/icons';
import { GlassButton } from '../components/ui/GlassButton';
import { EmptyState, StatusPill, subTone } from '../components/ui/Feedback';
import { Avatar, FilterChips, PageHeading, ProgressBar } from '../components/ui/Bits';
import { ChargeModal } from '../components/collections/ChargeModal';

type StateFilter = 'all' | 'Active' | 'Pending' | 'Cancelled';

export function SubscribersPage() {
  const { subs, plans } = useRenew();
  const [query, setQuery] = useState('');
  const [stateFilter, setStateFilter] = useState<StateFilter>('all');
  const [planFilter, setPlanFilter] = useState('all');
  const [chargeSub, setChargeSub] = useState<Sub | null>(null);

  const planById = useMemo(() => new Map(plans.map((plan) => [plan.id, plan])), [plans]);
  const counts = useMemo(() => ({
    all: subs.length,
    Active: subs.filter((sub) => sub.state === 'Active').length,
    Pending: subs.filter((sub) => sub.state === 'Pending').length,
    Cancelled: subs.filter((sub) => sub.state === 'Cancelled').length,
  }), [subs]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const list = subs.filter((sub) => {
      if (stateFilter !== 'all' && sub.state !== stateFilter) return false;
      if (planFilter !== 'all' && sub.plan !== planFilter) return false;
      if (!needle) return true;
      const plan = planById.get(sub.plan);
      return [sub.mail, sub.id, sub.subscriber || '', plan?.name || '', sub.state].some((value) => value.toLowerCase().includes(needle));
    });
    return [...list].sort((a, b) => {
      const rank = (state: string) => (state === 'Active' ? 0 : state === 'Pending' ? 1 : 2);
      return rank(a.state) - rank(b.state) || (Date.parse(a.next) || 0) - (Date.parse(b.next) || 0);
    });
  }, [subs, query, stateFilter, planFilter, planById]);

  const hasFilters = Boolean(query.trim()) || stateFilter !== 'all' || planFilter !== 'all';
  const clearFilters = () => { setQuery(''); setStateFilter('all'); setPlanFilter('all'); };

  return (
    <div className="subscribers-page">
      <PageHeading
        eyebrow="Mandates"
        title="Subscribers"
        description="Every recurring mandate, its billing state, remaining cycles and the wallet behind it."
        actions={<GlassButton variant="secondary" icon={<Icon name="collections" size={16} />} onClick={() => navigate('/collections')}>Collection queue</GlassButton>}
      />

      <div className="toolbar toolbar--stack">
        <div className="search-box">
          <Icon name="search" size={16} />
          <input
            type="search"
            className="search-input"
            placeholder="Search by email, subscription ID, wallet or plan"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            aria-label="Search subscribers"
          />
          {query && (
            <button type="button" className="icon-btn search-clear" onClick={() => setQuery('')} aria-label="Clear search"><Icon name="close" size={14} /></button>
          )}
        </div>
        <FilterChips<StateFilter>
          ariaLabel="Filter subscribers by status"
          value={stateFilter}
          onChange={setStateFilter}
          options={[
            { value: 'all', label: 'All', count: counts.all },
            { value: 'Active', label: 'Active', count: counts.Active },
            { value: 'Pending', label: 'Pending', count: counts.Pending },
            { value: 'Cancelled', label: 'Cancelled', count: counts.Cancelled },
          ]}
        />
        <label className="select-wrap">
          <span className="sr-only">Filter by plan</span>
          <select className="select select--sm" value={planFilter} onChange={(event) => setPlanFilter(event.target.value)}>
            <option value="all">All plans</option>
            {plans.map((plan) => <option key={plan.id} value={plan.id}>{plan.name}</option>)}
          </select>
        </label>
      </div>

      {subs.length === 0 ? (
        <div className="glass panel">
          <EmptyState
            title="No subscribers yet"
            description="Share a plan's checkout link and the first mandate will appear here as soon as a subscriber authorizes it."
            action={<GlassButton variant="primary" onClick={() => navigate('/plans')}>View plans</GlassButton>}
          />
        </div>
      ) : filtered.length === 0 ? (
        <div className="glass panel">
          <EmptyState
            compact
            title="No subscribers match these filters"
            description="Try a different search term, plan or state."
            action={<GlassButton size="sm" onClick={clearFilters}>Clear filters</GlassButton>}
          />
        </div>
      ) : (
        <section className="glass panel panel--flush-table" aria-label="Subscribers">
          <div className="sub-thead" aria-hidden="true">
            <span>Subscriber</span><span>Plan</span><span>Status</span><span>Cycles</span><span>Next payment</span><span />
          </div>
          <ul className="sub-table">
            {filtered.map((sub) => {
              const plan = planById.get(sub.plan);
              const cycle = plan ? cycleSummary(sub, plan.cycles) : null;
              const interval = plan ? intervalInfo(plan.interval) : null;
              return (
                <li key={sub.id} className="sub-tr">
                  <div className="sub-td sub-td--who" data-label="Subscriber">
                    <Avatar name={sub.mail} size="sm" />
                    <div className="sub-who-text">
                      <a className="sub-mail" href={`#/subscribers/${encodeURIComponent(sub.id)}`}>{sub.mail}</a>
                      <span className="mono muted">{sub.id}</span>
                    </div>
                  </div>
                  <div className="sub-td sub-td--plan" data-label="Plan">
                    {plan ? (
                      <>
                        <a className="sub-plan-link" href={`#/plans/${encodeURIComponent(plan.id)}`}>{plan.name}</a>
                        <span className="muted mono">{formatUsd(plan.amount)} {plan.currency} {interval?.per}</span>
                      </>
                    ) : (
                      <span className="muted">Unknown plan · {sub.plan}</span>
                    )}
                  </div>
                  <div className="sub-td sub-td--status" data-label="Status">
                    <StatusPill tone={subTone(sub.state)}>{sub.state}</StatusPill>
                  </div>
                  <div className="sub-td sub-td--cycles" data-label="Cycles">
                    {plan && cycle ? (
                      cycle.unlimited ? (
                        <span className="sub-cycle-text">{cycle.completed} billed <small>· open-ended</small></span>
                      ) : (
                        <div className="sub-cycle-wrap">
                          <span className="sub-cycle-text">{cycle.completed} / {plan.cycles} <small>· {cycle.remaining} left</small></span>
                          <ProgressBar value={cycle.pct} label={`${cycle.completed} of ${plan.cycles} cycles completed`} tone={cycle.exhausted ? 'warn' : 'default'} />
                        </div>
                      )
                    ) : <span className="muted">—</span>}
                  </div>
                  <div className="sub-td sub-td--next" data-label="Next payment">
                    <span>{formatDate(sub.next)}</span>
                    <small>{relativeDay(sub.next)}</small>
                  </div>
                  <div className="sub-td sub-td--actions">
                    {sub.state === 'Active' && plan && (
                      <GlassButton size="sm" variant="ghost" icon={<Icon name="bolt" size={14} />} onClick={() => setChargeSub(sub)} aria-label={`Charge ${sub.mail}`}>
                        Charge
                      </GlassButton>
                    )}
                    <a className="icon-btn" href={`#/subscribers/${encodeURIComponent(sub.id)}`} aria-label={`Open subscription for ${sub.mail}`} title="Open subscription">
                      <Icon name="chevronRight" size={17} />
                    </a>
                  </div>
                </li>
              );
            })}
          </ul>
          <div className="table-foot">
            <span className="mono">SHOWING {filtered.length} OF {subs.length}</span>
            <span className="muted">{hasFilters ? 'Filters active' : 'Ordered by status, then next payment date'}</span>
          </div>
        </section>
      )}

      <ChargeModal open={Boolean(chargeSub)} onClose={() => setChargeSub(null)} sub={chargeSub} />
    </div>
  );
}
