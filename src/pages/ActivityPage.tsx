import { useMemo, useState } from 'react';
import { useRenew } from '../state/RenewProvider';
import { ACTIVITY_FILTERS, categoryLabel } from '../lib/activity';
import type { ActivityCategory, NormalizedEvent } from '../lib/activity';
import { formatDate, formatRelative } from '../lib/format';
import { navigate } from '../lib/router';
import { Icon } from '../components/brand/icons';
import type { IconName } from '../components/brand/icons';
import { GlassButton } from '../components/ui/GlassButton';
import { EmptyState, StatusPill } from '../components/ui/Feedback';
import { FilterChips, PageHeading } from '../components/ui/Bits';
import type { PillTone } from '../components/ui/Feedback';
import { DitherTile } from '../components/ui/DitherBackground';
import { GlassModal } from '../components/ui/GlassModal';
import { ReceiptModal } from '../components/activity/ReceiptModal';

type FilterValue = 'all' | ActivityCategory;

const CATEGORY_ICON: Record<ActivityCategory, IconName> = {
  plan: 'plans', update: 'edit', subscribe: 'user', approve: 'shield', charge: 'bolt',
  charge_submitted: 'clock', fail: 'alert', cancel: 'pause', revoke: 'lock', other: 'activity',
};

const CATEGORY_TONE: Record<ActivityCategory, PillTone> = {
  plan: 'ok', update: 'neutral', subscribe: 'ok', approve: 'ok', charge: 'ok',
  charge_submitted: 'warn', fail: 'bad', cancel: 'muted', revoke: 'muted', other: 'neutral',
};

const CATEGORY_TITLE: Record<ActivityCategory, string> = {
  plan: 'Plan deployed', update: 'Plan updated', subscribe: 'Subscription created', approve: 'Mandate approved',
  charge: 'Charge confirmed', charge_submitted: 'Charge submitted', fail: 'Charge failed',
  cancel: 'Subscription cancelled', revoke: 'Allowance revoked', other: 'Activity',
};

function dayLabel(value: string): string {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return 'Undated';
  const today = new Date();
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
  const day = new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate()).getTime();
  const diff = Math.round((start - day) / 86_400_000);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  return formatDate(value, { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' });
}

function ActivityRow({ event }: { event: NormalizedEvent }) {
  return (
    <li>
      <a className="ledger-row" href={`#/activity/${encodeURIComponent(event.id)}`}>
        <DitherTile level={event.category === 'fail' || event.category === 'charge_submitted' ? 3 : 5} className="ledger-glyph">
          <Icon name={CATEGORY_ICON[event.category]} size={16} />
        </DitherTile>
        <span className="ledger-main">
          <span className="ledger-title-line">
            <strong>{event.title}</strong>
            <StatusPill tone={CATEGORY_TONE[event.category]} dot={false}>{event.onChain ? 'On-chain' : categoryLabel(event.category)}</StatusPill>
          </span>
          <span className="ledger-desc">{event.description || '—'}</span>
          <span className="ledger-meta">
            <span>{formatRelative(event.time)}</span>
            {event.plan && <span>· {event.plan.name}</span>}
            {event.sub && <span>· {event.sub.mail}</span>}
            {event.hash && <span className="mono ledger-hash">· {event.hash.slice(0, 14)}{event.hash.length > 14 ? '…' : ''}</span>}
          </span>
        </span>
        <span className={`ledger-amount mono${event.positive ? ' is-positive' : ''}`}>{event.amount && event.amount !== '—' ? event.amount : '—'}</span>
        <Icon name="chevronRight" size={15} className="ledger-chevron" />
      </a>
    </li>
  );
}

export function ActivityPage({ id }: { id?: string }) {
  const { events, loading, refresh } = useRenew();
  const [filter, setFilter] = useState<FilterValue>('all');
  const [query, setQuery] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const sorted = useMemo(
    () => [...events].sort((a, b) => (Date.parse(b.time) || 0) - (Date.parse(a.time) || 0)),
    [events],
  );

  const counts = useMemo(() => {
    const map = new Map<ActivityCategory, number>();
    for (const event of events) map.set(event.category, (map.get(event.category) || 0) + 1);
    return map;
  }, [events]);

  const filterOptions: { value: FilterValue; label: string; count: number }[] = useMemo(() => {
    const options: { value: FilterValue; label: string; count: number }[] = [
      { value: 'all', label: 'All activity', count: events.length },
      ...ACTIVITY_FILTERS.map((item) => ({ value: item.id as FilterValue, label: item.label, count: counts.get(item.id) || 0 })),
    ];
    return options;
  }, [events.length, counts]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return sorted.filter((event) => {
      if (filter !== 'all' && event.category !== filter) return false;
      if (!q) return true;
      return [event.title, event.description, event.amount, event.hash, event.plan?.name, event.sub?.mail, event.raw.kind]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(q));
    });
  }, [sorted, filter, query]);

  const groups = useMemo(() => {
    const out: { key: string; label: string; items: NormalizedEvent[] }[] = [];
    for (const event of filtered) {
      const key = (() => {
        const parsed = new Date(event.time);
        return Number.isNaN(parsed.getTime()) ? 'undated' : `${parsed.getFullYear()}-${parsed.getMonth()}-${parsed.getDate()}`;
      })();
      const last = out[out.length - 1];
      if (last && last.key === key) last.items.push(event);
      else out.push({ key, label: dayLabel(event.time), items: [event] });
    }
    return out;
  }, [filtered]);

  const selected = id ? events.find((event) => event.id === id) || null : null;
  const closeReceipt = () => navigate('/activity');

  return (
    <div className="activity-page page-enter">
      <PageHeading
        eyebrow="Ledger"
        title="Activity"
        description="Every contract event and workspace action, newest first. Open any row for its receipt: hashes, ledger, addresses and the raw payload."
        actions={
          <GlassButton
            variant="secondary"
            icon={<Icon name="refresh" size={15} />}
            loading={refreshing}
            onClick={async () => { setRefreshing(true); try { await refresh(); } finally { setRefreshing(false); } }}
          >
            Refresh
          </GlassButton>
        }
      />

      <section className="glass panel ledger-panel" aria-label="Activity ledger">
        <div className="ledger-toolbar">
          <div className="search-box ledger-search">
            <Icon name="search" size={16} />
            <input
              className="search-input"
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search by email, plan, hash or description…"
              aria-label="Search activity"
            />
            {query && (
              <button type="button" className="icon-btn search-clear" onClick={() => setQuery('')} aria-label="Clear search">
                <Icon name="close" size={14} />
              </button>
            )}
          </div>
          <span className="toolbar-note mono">{filtered.length} of {events.length} events</span>
        </div>

        <FilterChips
          options={filterOptions}
          value={filter}
          onChange={setFilter}
          ariaLabel="Filter activity by category"
          className="ledger-chips"
        />

        {loading && events.length === 0 ? (
          <div className="queue-skeleton" aria-hidden="true">
            {[0, 1, 2, 3].map((index) => <span key={index} className="skeleton-line" style={{ width: `${94 - index * 9}%` }} />)}
          </div>
        ) : filtered.length === 0 ? (
          events.length === 0 ? (
            <EmptyState
              illustration={<DitherTile level={4} className="empty-glyph"><Icon name="activity" size={26} /></DitherTile>}
              title="No activity recorded yet"
              description="Deploy a plan or approve a subscription and every event will appear here with a receipt."
              action={<GlassButton variant="primary" icon={<Icon name="plans" size={15} />} onClick={() => navigate('/plans')}>Go to plans</GlassButton>}
            />
          ) : (
            <EmptyState
              compact
              illustration={<DitherTile level={3} className="empty-glyph"><Icon name="search" size={22} /></DitherTile>}
              title="No events match these filters"
              description="Try another category or clear the search."
              action={<GlassButton variant="secondary" size="sm" onClick={() => { setFilter('all'); setQuery(''); }}>Clear filters</GlassButton>}
            />
          )
        ) : (
          <div className="ledger-groups">
            {groups.map((group) => (
              <section key={group.key} className="ledger-group" aria-label={group.label}>
                <h3 className="ledger-day"><span>{group.label}</span><small className="mono">{group.items.length} {group.items.length === 1 ? 'event' : 'events'}</small></h3>
                <ul className="ledger-list">
                  {group.items.map((event) => <ActivityRow key={event.id} event={event} />)}
                </ul>
              </section>
            ))}
          </div>
        )}
      </section>

      {id && selected && <ReceiptModal event={selected} onClose={closeReceipt} />}
      {id && !selected && (
        <GlassModal
          open
          onClose={closeReceipt}
          size="sm"
          eyebrow="Receipt"
          title="Event not found"
          description="This receipt may belong to an older activity window, or the link is out of date."
        >
          <EmptyState
            compact
            illustration={<DitherTile level={3} className="empty-glyph"><Icon name="receipt" size={22} /></DitherTile>}
            title="No receipt with that id"
            description="The ledger currently loaded in this workspace does not contain the requested event."
            action={<GlassButton variant="primary" onClick={closeReceipt}>Back to activity</GlassButton>}
          />
        </GlassModal>
      )}
    </div>
  );
}
