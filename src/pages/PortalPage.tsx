import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRenew } from '../state/RenewProvider';
import type { MySub, OnChainMandate, Plan } from '../types';
import { api } from '../lib/api';
import { eventsForSub } from '../lib/activity';
import type { NormalizedEvent } from '../lib/activity';
import {
  authorizationTotal, cycleSummary, daysUntil, errorMessage, formatDate, formatDateTime, formatRelative,
  formatUsd, intervalInfo, relativeDay, shortAddress,
} from '../lib/format';
import { navigate } from '../lib/router';
import { Icon } from '../components/brand/icons';
import { GlassButton } from '../components/ui/GlassButton';
import { Callout, EmptyState, LoadingState, StatusPill, subTone } from '../components/ui/Feedback';
import { AddressChip, Avatar, KeyValue, PageHeading, ProgressBar, SectionHead } from '../components/ui/Bits';
import { ConnectGate } from '../components/layout/ConnectGate';
import { SubscriberShell } from '../components/layout/SubscriberShell';
import { DitherTile } from '../components/ui/DitherBackground';
import { CancelSubscriptionModal, RevokeAllowanceModal } from '../components/subscriptions/SubscriptionModals';

/* ------------------------------------------------------------------ */
/*  Helpers                                                            */
/* ------------------------------------------------------------------ */
function intervalLabel(seconds: number): string {
  if (!seconds) return '—';
  const days = seconds / 86400;
  if (Number.isInteger(days) && days >= 1) return `${days} day${days === 1 ? '' : 's'}`;
  const hours = seconds / 3600;
  if (Number.isInteger(hours)) return `${hours} hour${hours === 1 ? '' : 's'}`;
  return `${seconds} seconds`;
}

function SubCard({ sub, merchantName }: { sub: MySub; merchantName: string }) {
  const plan = sub.plan;
  const cancelled = sub.state === 'Cancelled';
  const pending = sub.state === 'Pending';
  const interval = intervalInfo(String(plan?.interval || 'Monthly'));
  const cycle = plan ? cycleSummary(sub, plan.cycles) : null;
  const days = daysUntil(sub.next);
  const due = !cancelled && !pending && days !== null && days <= 0;

  return (
    <article className={`glass glass--interactive portal-card${cancelled ? ' portal-card--cancelled' : ''}`}>
      <div className="portal-card-top">
        <div className="portal-card-title-row">
          <DitherTile level={cancelled ? 2 : 5} className="portal-card-glyph">
            <Icon name={cancelled ? 'pause' : pending ? 'clock' : 'repeat'} size={18} />
          </DitherTile>
          <div>
            <h2 className="portal-card-plan">{plan ? plan.name : 'Plan unavailable'}</h2>
            <span className="muted portal-card-merchant">{merchantName}</span>
          </div>
        </div>
        <StatusPill tone={subTone(sub.state)}>{sub.state === 'Pending' ? 'Awaiting allowance' : sub.state}</StatusPill>
      </div>

      {plan ? (
        <>
          <div className="portal-card-price">
            <span className="plan-hero-amount">{formatUsd(plan.amount)}</span>
            <span className="plan-hero-per">{interval.per} · {plan.currency || 'USDC'}</span>
          </div>

          {cycle && (
            <div className="portal-card-cycle">
              <div className="queue-cycles-head">
                <span>{cycle.unlimited ? 'Open-ended billing' : cycle.exhausted ? 'Cycle cap reached' : `${cycle.completed} of ${plan.cycles} cycles done`}</span>
                <span className="mono">{cycle.unlimited ? `${cycle.completed} billed` : `${cycle.completed} of ${plan.cycles} billed`}</span>
              </div>
              <ProgressBar value={cycle.unlimited ? 100 : Math.max(cycle.pct, 3)} tone={cycle.exhausted ? 'warn' : 'default'} label={`${plan.name} cycle progress`} />
            </div>
          )}

          <dl className="portal-card-facts">
            <div>
              <dt className="eyebrow">Next payment</dt>
              <dd>{cancelled ? 'None — cancelled' : pending ? 'After allowance approval' : relativeDay(sub.next)}</dd>
              <small className="mono">{cancelled || pending ? '—' : sub.next}</small>
            </div>
            <div>
              <dt className="eyebrow">Total authorized</dt>
              <dd className="mono">{cycle?.unlimited ? `${formatUsd(plan.amount)} / approval` : formatUsd(authorizationTotal(plan.amount, plan.cycles))}</dd>
              <small>{cycle?.unlimited ? 'Open-ended mandate' : `${plan.currency || 'USDC'} · ${plan.cycles} cycles`}</small>
            </div>
          </dl>
        </>
      ) : (
        <p className="muted panel-copy">The merchant&apos;s plan for this mandate is no longer published, so billing terms cannot be shown here.</p>
      )}

      <div className="portal-card-foot">
        {due && <span className="portal-card-due"><i className="pill-dot" aria-hidden="true" /> Due now</span>}
        <GlassButton
          variant={cancelled ? 'secondary' : 'primary'}
          icon={<Icon name="arrowRight" size={15} />}
          onClick={() => navigate(`/portal/${encodeURIComponent(sub.id)}`)}
        >
          Manage
        </GlassButton>
      </div>
    </article>
  );
}

/* ------------------------------------------------------------------ */
/*  List                                                               */
/* ------------------------------------------------------------------ */
export function PortalPage() {
  const { isAuthed, mySubs, refreshMySubs, merchant, address, profile, openWalletModal } = useRenew();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      await refreshMySubs();
    } catch (err) {
      setError(errorMessage(err, 'Could not load your subscriptions.'));
    } finally {
      setLoading(false);
    }
  }, [refreshMySubs]);

  useEffect(() => {
    if (!isAuthed) return undefined;
    let cancelled = false;
    setLoading(true);
    void refreshMySubs().finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [isAuthed, address, refreshMySubs]);

  if (!isAuthed) {
    return (
      <SubscriberShell active="portal">
        <ConnectGate
          eyebrow="Subscriber portal"
          title={<>Your subscriptions, <em>in one place.</em></>}
          description="Connect the wallet you subscribed with to see active mandates, remaining cycles, your on-chain allowance and every charge — and to cancel or revoke at any time."
        />
      </SubscriberShell>
    );
  }

  const sorted = [...mySubs].sort((a, b) => {
    const order = (state: string) => (state === 'Active' ? 0 : state === 'Pending' ? 1 : 2);
    const diff = order(a.state) - order(b.state);
    if (diff !== 0) return diff;
    return (daysUntil(a.next) ?? 99999) - (daysUntil(b.next) ?? 99999);
  });
  const active = sorted.filter((sub) => sub.state === 'Active');
  const pending = sorted.filter((sub) => sub.state === 'Pending');
  const cancelledList = sorted.filter((sub) => sub.state !== 'Active' && sub.state !== 'Pending');
  const nextSub = [...active].sort((a, b) => (daysUntil(a.next) ?? 99999) - (daysUntil(b.next) ?? 99999))[0];
  const merchantName = merchant?.name || 'Renew merchant';

  return (
    <SubscriberShell active="portal">
      <div className="portal page-enter">
        <PageHeading
          eyebrow={`Subscriber portal · ${profile?.providerName || 'Wallet'} ${shortAddress(address, 4, 4)}`}
          title="My subscriptions"
          description="Mandates linked to your connected wallet. You sign every cancellation and allowance revocation yourself."
          actions={
            <>
              <GlassButton variant="ghost" icon={<Icon name="refresh" size={15} />} loading={loading} onClick={() => void load()}>
                Refresh
              </GlassButton>
              <GlassButton variant="secondary" icon={<Icon name="repeat" size={15} />} onClick={() => openWalletModal('subscriber')}>
                Change wallet
              </GlassButton>
            </>
          }
        />

        <section className="portal-stats" aria-label="Your subscription summary">
          <div className="glass queue-stat queue-stat--accent">
            <span className="eyebrow">Active mandates</span>
            <strong className="num">{active.length}</strong>
            <small>{pending.length ? `${pending.length} awaiting allowance` : 'Confirmed on-chain'}</small>
          </div>
          <div className="glass queue-stat">
            <span className="eyebrow">Next payment</span>
            <strong className="num portal-stat-text">{nextSub ? relativeDay(nextSub.next) : '—'}</strong>
            <small>{nextSub ? `${nextSub.plan?.name || 'Mandate'} · ${nextSub.next}` : 'No active billing scheduled'}</small>
          </div>
          <div className="glass queue-stat">
            <span className="eyebrow">Cancelled</span>
            <strong className="num">{cancelledList.length}</strong>
            <small>Kept here for your records</small>
          </div>
        </section>

        {error && <Callout tone="error" title="Could not refresh" action={<GlassButton size="sm" variant="secondary" onClick={() => void load()}>Retry</GlassButton>}>{error}</Callout>}

        {loading && sorted.length === 0 ? (
          <div className="glass panel"><LoadingState label="Loading subscriptions for this wallet…" rows={4} /></div>
        ) : sorted.length === 0 ? (
          <div className="glass panel">
            <EmptyState
              illustration={<DitherTile level={4} className="empty-glyph"><Icon name="repeat" size={26} /></DitherTile>}
              title="No subscriptions for this wallet yet"
              description="When you complete a checkout with this wallet, the mandate appears here. Subscriptions created with a different wallet stay with that wallet; older workspace records without a linked wallet are not shown."
              action={
                <>
                  <GlassButton variant="primary" icon={<Icon name="repeat" size={15} />} onClick={() => openWalletModal('subscriber')}>
                    Change wallet
                  </GlassButton>
                  <GlassButton variant="ghost" icon={<Icon name="link" size={15} />} onClick={() => navigate('/')}>
                    Back to Renew
                  </GlassButton>
                </>
              }
            />
          </div>
        ) : (
          <>
            {active.length > 0 && (
              <section aria-labelledby="portal-active-title">
                <SectionHead title={<span id="portal-active-title">Active</span>} description="Billing is enabled on these mandates." />
                <div className="portal-grid">
                  {active.map((sub) => <SubCard key={sub.id} sub={sub} merchantName={merchantName} />)}
                </div>
              </section>
            )}
            {pending.length > 0 && (
              <section aria-labelledby="portal-pending-title">
                <SectionHead title={<span id="portal-pending-title">Awaiting allowance</span>} description="The mandate exists, but billing starts only after the USDC allowance is approved and confirmed." />
                <div className="portal-grid">
                  {pending.map((sub) => <SubCard key={sub.id} sub={sub} merchantName={merchantName} />)}
                </div>
              </section>
            )}
            {cancelledList.length > 0 && (
              <section aria-labelledby="portal-cancelled-title">
                <SectionHead title={<span id="portal-cancelled-title">Cancelled</span>} description="These mandates are deactivated. Any remaining token allowance can still be revoked from the subscription page." />
                <div className="portal-grid">
                  {cancelledList.map((sub) => <SubCard key={sub.id} sub={sub} merchantName={merchantName} />)}
                </div>
              </section>
            )}
          </>
        )}

        <p className="portal-foot-note">
          <Icon name="shield" size={14} /> Only subscriptions created with your connected wallet are listed. Renew never holds your keys or funds.
        </p>
      </div>
    </SubscriberShell>
  );
}

/* ------------------------------------------------------------------ */
/*  Detail                                                             */
/* ------------------------------------------------------------------ */
const HISTORY_CATEGORIES = ['charge', 'charge_submitted', 'fail', 'approve', 'revoke', 'cancel', 'subscribe'];

function PortalHistoryRow({ event }: { event: NormalizedEvent }) {
  const icon = event.category === 'fail' ? 'alert' : event.category === 'charge_submitted' ? 'clock' : event.category === 'approve' ? 'shield' : event.category === 'cancel' ? 'pause' : event.category === 'revoke' ? 'lock' : event.category === 'subscribe' ? 'user' : 'bolt';
  const href = event.id ? `#/activity/${encodeURIComponent(event.id)}` : undefined;
  const inner = (
    <>
      <span className={`pay-icon pay-icon--${event.category}`} aria-hidden="true"><Icon name={icon} size={16} /></span>
      <span className="pay-text">
        <strong>{event.title}</strong>
        <span>{event.description}</span>
        <small>{formatRelative(event.time)}{event.hash ? <> · <span className="mono">{event.hash.slice(0, 10)}…</span></> : null}</small>
      </span>
      <span className={`pay-amount mono${event.positive ? ' is-positive' : ''}`}>{event.amount && event.amount !== '—' ? event.amount : '—'}</span>
    </>
  );
  return <li>{href ? <a className="pay-row" href={href}>{inner}</a> : <div className="pay-row">{inner}</div>}</li>;
}

export function PortalDetailPage({ id }: { id: string }) {
  const {
    isAuthed, mySubs, refreshMySubs, merchant, address, profile, openWalletModal, events, chainInfo, booted,
  } = useRenew();
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [onchain, setOnchain] = useState<OnChainMandate | null>(null);
  const [onchainLoading, setOnchainLoading] = useState(false);
  const [nonce, setNonce] = useState(0);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [revokeOpen, setRevokeOpen] = useState(false);

  useEffect(() => {
    if (!isAuthed) return undefined;
    let cancelled = false;
    setLoading(true);
    void refreshMySubs().finally(() => { if (!cancelled) { setLoaded(true); setLoading(false); } });
    return () => { cancelled = true; };
  }, [isAuthed, address, refreshMySubs]);

  const sub = useMemo(() => mySubs.find((item) => item.id === id), [mySubs, id]);
  const plan: Plan | null = sub?.plan || null;
  const chainId = sub?.chain_id ?? null;

  const loadOnchain = useCallback(async () => {
    if (!id || !chainId) { setOnchain(null); setOnchainLoading(false); return; }
    setOnchainLoading(true);
    try {
      const data = await api<OnChainMandate>(`/api/sub/${encodeURIComponent(id)}/onchain`);
      setOnchain(data);
    } catch (err) {
      setOnchain({ sub: id, chainId: Number(chainId), available: false, reason: errorMessage(err, 'The on-chain read failed.') });
    } finally {
      setOnchainLoading(false);
    }
  }, [id, chainId]);

  useEffect(() => { if (sub) void loadOnchain(); }, [sub, loadOnchain, nonce]);

  const history = useMemo(() => {
    if (!sub) return [];
    return eventsForSub(events, sub)
      .filter((event) => HISTORY_CATEGORIES.includes(event.category))
      .sort((a, b) => (Date.parse(b.time) || 0) - (Date.parse(a.time) || 0));
  }, [events, sub]);

  if (!isAuthed) {
    return (
      <SubscriberShell active="portal">
        <ConnectGate
          eyebrow="Subscriber portal"
          title={<>Manage your <em>subscription.</em></>}
          description="Connect the wallet that owns this mandate to see its terms, on-chain allowance and charge history, or to cancel and revoke the allowance."
        />
      </SubscriberShell>
    );
  }

  if (!sub) {
    return (
      <SubscriberShell active="portal">
        <div className="portal-detail page-enter">
          <a className="back-link" href="#/portal"><Icon name="arrowLeft" size={15} /> My subscriptions</a>
          {loading || (!loaded && !booted) ? (
            <div className="glass panel"><LoadingState label="Looking up subscriptions for this wallet…" rows={4} /></div>
          ) : (
            <div className="glass panel">
              <EmptyState
                illustration={<DitherTile level={3} className="empty-glyph"><Icon name="search" size={26} /></DitherTile>}
                title="Subscription not found for this wallet"
                description="This mandate does not belong to the connected wallet, or it no longer exists. If you subscribed with a different wallet, switch to it and try again."
                action={
                  <>
                    <GlassButton variant="primary" icon={<Icon name="repeat" size={15} />} onClick={() => openWalletModal('subscriber')}>
                      Change wallet
                    </GlassButton>
                    <GlassButton variant="ghost" icon={<Icon name="arrowLeft" size={15} />} onClick={() => navigate('/portal')}>
                      Back to my subscriptions
                    </GlassButton>
                  </>
                }
              />
            </div>
          )}
        </div>
      </SubscriberShell>
    );
  }

  const interval = intervalInfo(String(plan?.interval || 'Monthly'));
  const currency = plan?.currency || 'USDC';
  const cycle = plan ? cycleSummary(sub, plan.cycles) : null;
  const totalAuthorized = plan ? authorizationTotal(plan.amount, plan.cycles) : 0;
  const cancelled = sub.state === 'Cancelled';
  const pendingSub = sub.state === 'Pending';
  const mandate = onchain?.available && onchain.exists ? onchain.mandate : null;
  const allowance = onchain?.available && onchain.exists ? (onchain.allowance ?? null) : null;
  const merchantName = merchant?.name || 'Renew merchant';
  const days = daysUntil(sub.next);
  const due = !cancelled && !pendingSub && days !== null && days <= 0;

  return (
    <SubscriberShell active="portal">
      <div className="portal-detail page-enter">
        <a className="back-link" href="#/portal"><Icon name="arrowLeft" size={15} /> My subscriptions</a>

        <section className="glass glass--raised sub-hero">
          <div className="sub-hero-main">
            <DitherTile level={cancelled ? 2 : 5} className="portal-hero-glyph">
              <Icon name={cancelled ? 'pause' : pendingSub ? 'clock' : 'repeat'} size={24} />
            </DitherTile>
            <div className="sub-hero-text">
              <div className="plan-badges">
                <StatusPill tone={subTone(sub.state)}>{pendingSub ? 'Awaiting allowance' : sub.state}</StatusPill>
                <span className="hero-plan-chip"><Icon name="user" size={13} /> {merchantName}</span>
                {sub.chain_id ? <span className="plan-interval mono">MANDATE #{sub.chain_id}</span> : <span className="plan-interval mono">NO CHAIN ID</span>}
              </div>
              <h1 className="sub-hero-title">{plan ? plan.name : 'Subscription'}</h1>
              <div className="sub-hero-ids">
                <span className="muted">Billed to {sub.mail}</span>
                <span className="sub-hero-sep" aria-hidden="true" />
                <Avatar name={sub.mail} size="xs" />
                <span className="sub-hero-wallet-label">Your wallet</span>
                <AddressChip address={sub.subscriber || address} head={6} tail={5} linkAccount network={chainInfo?.network} />
              </div>
            </div>
          </div>
          <div className="sub-hero-side">
            {plan ? (
              <>
                <div className="sub-hero-price">
                  <span className="plan-hero-amount">{formatUsd(plan.amount)}</span>
                  <span className="plan-hero-per">{interval.per} · {currency}</span>
                </div>
                <div className="sub-hero-next">
                  <span className="eyebrow">Next payment</span>
                  <strong>{cancelled ? 'No further charges' : pendingSub ? 'After allowance approval' : relativeDay(sub.next)}</strong>
                  <small>{cancelled ? 'Mandate cancelled' : pendingSub ? 'Billing not active yet' : sub.next}</small>
                </div>
                <div className="sub-hero-actions">
                  {!cancelled && (
                    <GlassButton variant="danger" icon={<Icon name="pause" size={15} />} onClick={() => setCancelOpen(true)}>
                      Cancel subscription
                    </GlassButton>
                  )}
                  <GlassButton variant={cancelled ? 'secondary' : 'ghost'} icon={<Icon name="shield" size={15} />} onClick={() => setRevokeOpen(true)}>
                    Revoke allowance
                  </GlassButton>
                </div>
              </>
            ) : (
              <Callout tone="warn" title="Plan not published">The merchant&apos;s plan for this mandate is no longer available, so billing terms cannot be shown.</Callout>
            )}
          </div>
        </section>

        {due && (
          <Callout tone="warn" title="A payment is due">
            The next scheduled charge date was {formatDate(sub.next)}. The merchant&apos;s keeper can submit the charge when the on-chain billing time is reached; it is only counted once Stellar confirms it.
          </Callout>
        )}

        <div className="sub-detail-grid">
          <div className="sub-detail-main">
            {plan && cycle && (
              <section className="glass panel">
                <SectionHead title="Your authorization" description="What you allowed, for how long, and how much of it has been used." />
                <div className="mandate-progress">
                  <div className="mandate-progress-head">
                    <span className="eyebrow">Cycle progress</span>
                    <span className="mono">{cycle.unlimited ? `${cycle.completed} billed · open-ended` : `${cycle.completed} of ${plan.cycles} cycles completed`}</span>
                  </div>
                  <ProgressBar value={cycle.unlimited ? 100 : cycle.pct} tone={cycle.exhausted ? 'warn' : 'default'} label="Cycles completed" />
                  {!cycle.unlimited && cycle.exhausted && !cancelled && (
                    <Callout tone="neutral" className="mandate-exhausted">All {plan.cycles} authorized cycles have been billed. No further charges are possible.</Callout>
                  )}
                </div>
                <dl className="kv-list kv-grid">
                  <KeyValue label="Plan">{plan.name}</KeyValue>
                  <KeyValue label="Merchant">{merchantName}</KeyValue>
                  <KeyValue label="Amount per cycle" mono>{formatUsd(plan.amount)} {currency}</KeyValue>
                  <KeyValue label="Billing interval">{interval.every}</KeyValue>
                  <KeyValue label="Cycle cap">{cycle.unlimited ? 'Open-ended (no cap)' : `${plan.cycles} cycles`}</KeyValue>
                  <KeyValue label="Cycles billed" mono>{cycle.completed}</KeyValue>
                  <KeyValue label="Remaining cycles" mono>{cycle.unlimited ? 'Until cancelled' : cycle.remaining}</KeyValue>
                  <KeyValue label="Next payment">{cancelled ? '—' : pendingSub ? 'Not scheduled yet' : `${sub.next} · ${relativeDay(sub.next)}`}</KeyValue>
                  <KeyValue label="Total authorized" mono wide>{cycle.unlimited ? `${formatUsd(plan.amount)} per approval · open-ended` : `${formatUsd(plan.amount)} × ${plan.cycles} = ${formatUsd(totalAuthorized)} ${currency}`}</KeyValue>
                </dl>
                <p className="panel-copy panel-copy--small">
                  You signed a mandate for these terms and approved a separate {currency} token allowance to the Renew contract. Cancelling or revoking never happens without a transaction signed by your wallet and confirmed on Stellar.
                </p>
              </section>
            )}

            <section className="glass panel">
              <SectionHead
                title="On-chain mandate & allowance"
                description="Live read from the Soroban contract for this mandate."
                action={<GlassButton size="sm" variant="ghost" icon={<Icon name="refresh" size={14} />} loading={onchainLoading} onClick={() => setNonce((value) => value + 1)}>Refresh</GlassButton>}
              />
              {!sub.chain_id ? (
                <Callout tone="neutral" title="No on-chain mandate id">This subscription is a workspace record without a Soroban mandate, so there is no contract state to read.</Callout>
              ) : onchainLoading && !onchain ? (
                <LoadingState label="Reading your mandate from Stellar…" rows={3} />
              ) : onchain && !onchain.available ? (
                <Callout tone="warn" title="On-chain read unavailable">
                  {onchain.reason || 'The RPC endpoint did not answer.'} Your workspace record is shown above; live contract values will appear when Stellar RPC is reachable again.
                </Callout>
              ) : onchain && onchain.available && !onchain.exists ? (
                <Callout tone="warn" title={`No mandate #${onchain.chainId} found on-chain`}>The contract returned no record for this id yet. If you just subscribed, refresh once the transaction is confirmed.</Callout>
              ) : mandate && onchain ? (
                <>
                  <div className="onchain-banner">
                    <StatusPill tone={mandate.active ? 'ok' : 'muted'}>{mandate.active ? 'Mandate active on-chain' : 'Mandate inactive on-chain'}</StatusPill>
                    <span className="muted">Mandate #{onchain.id ?? sub.chain_id}</span>
                  </div>
                  <dl className="kv-list kv-grid">
                    <KeyValue label="Your address" wide><AddressChip address={mandate.subscriber} head={7} tail={6} linkAccount network={chainInfo?.network} /></KeyValue>
                    <KeyValue label="Merchant address" wide><AddressChip address={mandate.merchant} head={7} tail={6} linkAccount network={chainInfo?.network} /></KeyValue>
                    <KeyValue label="Token contract" wide><AddressChip address={mandate.token} head={7} tail={6} linkAccount network={chainInfo?.network} /></KeyValue>
                    <KeyValue label="Amount per charge" mono>{formatUsd(mandate.amount)}</KeyValue>
                    <KeyValue label="Interval on-chain">{intervalLabel(mandate.intervalSeconds)}</KeyValue>
                    <KeyValue label="Next billing (chain)">{formatDateTime(mandate.nextBillingAt)}</KeyValue>
                    <KeyValue label="Cycles completed" mono>{mandate.cyclesCompleted} / {mandate.maxCycles > 0 ? mandate.maxCycles : 'open-ended'}</KeyValue>
                    <KeyValue label="Remaining allowance" mono>{onchain.allowance !== null && onchain.allowance !== undefined ? `${formatUsd(onchain.allowance)} USDC` : '—'}</KeyValue>
                  </dl>
                </>
              ) : null}
            </section>

            <section className="glass panel">
              <SectionHead title="Charge history" description="Every charge, approval, revocation and cancellation linked to this mandate." />
              {history.length === 0 ? (
                <EmptyState compact title="No charges or authorization events yet" description="When the keeper submits its first charge — or you approve, cancel or revoke — the event appears here with its transaction hash." />
              ) : (
                <ul className="pay-list pay-list--full">{history.map((event) => <PortalHistoryRow key={event.id} event={event} />)}</ul>
              )}
            </section>
          </div>

          <div className="sub-detail-side">
            <section className="glass panel allowance-card">
              <SectionHead title="Remaining allowance" description="What the Renew contract can still pull from your wallet." />
              <div className="allowance-figure">
                <span className="allowance-value">{allowance !== null ? formatUsd(allowance) : onchainLoading ? '…' : '—'}</span>
                <span className="allowance-unit">USDC remaining{allowance !== null ? ' on-chain' : ''}</span>
              </div>
              {onchain?.allowanceRaw && <p className="allowance-raw mono">raw allowance · {onchain.allowanceRaw}</p>}
              {plan && (
                <dl className="kv-list">
                  <KeyValue label="Approved per term" mono>{cycle?.unlimited ? `${formatUsd(plan.amount)} / approval` : `${formatUsd(totalAuthorized)} ${currency}`}</KeyValue>
                  <KeyValue label="Per charge" mono>{formatUsd(plan.amount)} {currency}</KeyValue>
                  <KeyValue label="Allowance on-chain">{allowance !== null ? `${formatUsd(allowance)} USDC` : 'Unavailable'}</KeyValue>
                </dl>
              )}
              {onchain && !onchain.available && <Callout tone="neutral" title="Allowance unavailable">Stellar RPC could not be reached, so your live allowance cannot be shown right now.</Callout>}
              {allowance === 0 && !cancelled && (
                <Callout tone="warn" title="Allowance is 0">
                  {pendingSub
                    ? 'No allowance has been approved yet. Charges will fail until you approve one — sign the mandate and allowance again from your checkout link, or contact the merchant.'
                    : 'The next charge will fail even though the mandate is still active, because there is no remaining token allowance. Approving again requires a new subscription authorization from the merchant.'}
                </Callout>
              )}
              {onchain && onchain.available && onchain.exists && !mandate && (
                <Callout tone="warn" title="Mandate not found">The contract has no record for this mandate id, so the allowance cannot be read.</Callout>
              )}
              <p className="panel-copy panel-copy--small">
                Revoking sets the allowance to 0. It does not cancel your mandate — cancel separately to stop billing.
              </p>
              <GlassButton variant="secondary" icon={<Icon name="shield" size={15} />} onClick={() => setRevokeOpen(true)}>
                Revoke allowance
              </GlassButton>
            </section>

            <section className={`glass panel${cancelled ? '' : ' panel--danger'}`}>
              <SectionHead title={cancelled ? 'Cancellation' : 'Cancel subscription'} description={cancelled ? 'This mandate is no longer active.' : 'Stop future billing. Signed by you.'} />
              {cancelled ? (
                <Callout tone="neutral" title="Cancelled">
                  This mandate is deactivated on-chain, so no further charges can be made. Any remaining token allowance stays until you revoke it.
                </Callout>
              ) : (
                <>
                  <p className="panel-copy">
                    Cancelling deactivates the mandate on-chain and stops future charges. Unused cycles are forfeited. It does not revoke your token allowance — do that separately if you want the remaining allowance reset to 0. You will sign the cancellation with your connected wallet, and it completes only after Stellar confirms it.
                  </p>
                  <ul className="consequence-list">
                    <li><Icon name="pause" size={14} /> No new keeper charges after confirmation</li>
                    <li><Icon name="calendar" size={14} /> {cycle?.unlimited ? 'Open-ended billing stops' : `${cycle?.remaining ?? 0} unused ${cycle?.remaining === 1 ? 'cycle' : 'cycles'} forfeited`}</li>
                    <li><Icon name="shield" size={14} /> Allowance is not revoked automatically</li>
                  </ul>
                  <GlassButton variant="danger" icon={<Icon name="pause" size={15} />} onClick={() => setCancelOpen(true)}>
                    Cancel subscription
                  </GlassButton>
                </>
              )}
            </section>

            <section className="glass panel">
              <SectionHead title="Signed in as" description="The wallet connected to this portal session." />
              <div className="portal-wallet-line">
                <AddressChip address={address} head={7} tail={5} linkAccount network={chainInfo?.network} />
                <span className="muted">{profile?.providerName || 'Wallet'}</span>
              </div>
              <GlassButton size="sm" variant="ghost" icon={<Icon name="repeat" size={14} />} onClick={() => openWalletModal('subscriber')}>
                Change wallet
              </GlassButton>
            </section>
          </div>
        </div>

        <CancelSubscriptionModal
          open={cancelOpen}
          onClose={() => setCancelOpen(false)}
          sub={sub}
          plan={plan}
          kind="cancel"
          mode="subscriber"
          onUpdated={() => { void refreshMySubs(); setNonce((value) => value + 1); }}
        />
        <RevokeAllowanceModal
          open={revokeOpen}
          onClose={() => setRevokeOpen(false)}
          sub={sub}
          plan={plan}
          kind="revoke"
          mode="subscriber"
          onChainAllowance={allowance}
          onUpdated={() => { void refreshMySubs(); setNonce((value) => value + 1); }}
        />
      </div>
    </SubscriberShell>
  );
}
