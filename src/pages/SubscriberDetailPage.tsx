import { navigate } from '../lib/router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRenew } from '../state/RenewProvider';
import type { OnChainMandate, Sub } from '../types';
import { api } from '../lib/api';
import { eventsForSub } from '../lib/activity';
import type { NormalizedEvent } from '../lib/activity';
import {
  authorizationTotal, cycleSummary, errorMessage, formatDateTime, formatRelative, formatUsd,
  intervalInfo, relativeDay, shortAddress,
} from '../lib/format';
import { Icon } from '../components/brand/icons';
import { GlassButton } from '../components/ui/GlassButton';
import { Callout, EmptyState, LoadingState, StatusPill, subTone } from '../components/ui/Feedback';
import { AddressChip, Avatar, CopyButton, HashLink, KeyValue, ProgressBar, SectionHead } from '../components/ui/Bits';
import { ChargeModal } from '../components/collections/ChargeModal';
import { CancelSubscriptionModal, RevokeAllowanceModal } from '../components/subscriptions/SubscriptionModals';

function intervalLabel(seconds: number): string {
  if (!seconds) return '—';
  const days = seconds / 86400;
  if (Number.isInteger(days) && days >= 1) return `${days} day${days === 1 ? '' : 's'}`;
  const hours = seconds / 3600;
  if (Number.isInteger(hours)) return `${hours} hour${hours === 1 ? '' : 's'}`;
  return `${seconds} seconds`;
}

function HistoryRow({ event, network }: { event: NormalizedEvent; network?: string }) {
  return (
    <li>
      <a className="pay-row" href={`/activity/${encodeURIComponent(event.id)}`}>
        <span className={`pay-icon pay-icon--${event.category}`} aria-hidden="true">
          <Icon name={event.category === 'fail' ? 'alert' : event.category === 'charge_submitted' ? 'clock' : event.category === 'approve' ? 'shield' : event.category === 'cancel' ? 'pause' : 'bolt'} size={16} />
        </span>
        <span className="pay-text">
          <strong>{event.title}</strong>
          <span>{event.description}</span>
          <small>{formatRelative(event.time)}{event.hash ? <> · <span className="mono">{event.hash.slice(0, 10)}…</span></> : null}</small>
        </span>
        <span className={`pay-amount mono${event.positive ? ' is-positive' : ''}`}>{event.amount && event.amount !== '—' ? event.amount : '—'}</span>
        <Icon name="chevronRight" size={15} className="pay-chevron" />
      </a>
    </li>
  );
}

export function SubscriberDetailPage({ id }: { id: string }) {
  const { subs, plans, events, address, chainInfo } = useRenew();
  const sub: Sub | undefined = subs.find((item) => item.id === id);
  const plan = sub ? plans.find((item) => item.id === sub.plan) : undefined;

  const [onchain, setOnchain] = useState<OnChainMandate | null>(null);
  const [onchainLoading, setOnchainLoading] = useState(false);
  const [nonce, setNonce] = useState(0);
  const [chargeOpen, setChargeOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [revokeOpen, setRevokeOpen] = useState(false);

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

  useEffect(() => { void loadOnchain(); }, [loadOnchain, nonce]);

  const related = useMemo(() => {
    if (!sub) return [];
    return eventsForSub(events, sub).sort((a, b) => (Date.parse(b.time) || 0) - (Date.parse(a.time) || 0));
  }, [events, sub]);
  const history = useMemo(() => related.filter((event) => ['charge', 'charge_submitted', 'fail', 'approve', 'revoke', 'cancel', 'subscribe'].includes(event.category)), [related]);

  if (!sub) {
    return (
      <div className="sub-detail">
        <a className="back-link" href="/subscribers"><Icon name="arrowLeft" size={15} /> All subscribers</a>
        <div className="glass panel">
          <EmptyState
            title="Subscription not found"
            description="This subscription may have been removed, or the link is out of date."
            action={<GlassButton variant="primary" onClick={() => { navigate('/subscribers'); }}>Back to subscribers</GlassButton>}
          />
        </div>
      </div>
    );
  }

  const interval = plan ? intervalInfo(plan.interval) : null;
  const cycle = plan ? cycleSummary(sub, plan.cycles) : null;
  const totalAuthorized = plan ? authorizationTotal(plan.amount, plan.cycles) : 0;
  const currency = plan?.currency || 'USDC';
  const mandate = onchain?.available && onchain.exists ? onchain.mandate : null;
  const allowance = onchain?.available && onchain.exists ? (onchain.allowance ?? null) : null;
  const mismatch = Boolean(sub.subscriber && address && sub.subscriber !== address);
  const legacy = !sub.subscriber;
  const cancelled = sub.state === 'Cancelled';

  return (
    <div className="sub-detail">
      <a className="back-link" href="/subscribers"><Icon name="arrowLeft" size={15} /> All subscribers</a>

      <section className="glass glass--raised sub-hero">
        <div className="sub-hero-main">
          <Avatar name={sub.mail} size="lg" />
          <div className="sub-hero-text">
            <div className="plan-badges">
              <StatusPill tone={subTone(sub.state)}>{sub.state}</StatusPill>
              {plan && <a className="hero-plan-chip" href={`/plans/${encodeURIComponent(plan.id)}`}><Icon name="plans" size={13} /> {plan.name} <Icon name="arrowUpRight" size={12} /></a>}
              {sub.chain_id ? <span className="plan-interval mono">MANDATE #{sub.chain_id}</span> : <span className="plan-interval mono">NO CHAIN ID</span>}
            </div>
            <h1 className="sub-hero-title">{sub.mail}</h1>
            <div className="sub-hero-ids">
              <span className="mono muted">{sub.id}</span>
              <CopyButton text={sub.id} label="Copy subscription ID" />
              <span className="sub-hero-sep" aria-hidden="true" />
              <span className="sub-hero-wallet-label">Subscriber wallet</span>
              {sub.subscriber ? <AddressChip address={sub.subscriber} head={6} tail={5} linkAccount network={chainInfo?.network} /> : <span className="muted">Not linked (legacy record)</span>}
            </div>
          </div>
        </div>
        <div className="sub-hero-side">
          {plan && interval ? (
            <>
              <div className="sub-hero-price">
                <span className="plan-hero-amount">{formatUsd(plan.amount)}</span>
                <span className="plan-hero-per">{interval.per} · {currency}</span>
              </div>
              <div className="sub-hero-next">
                <span className="eyebrow">Next payment</span>
                <strong>{cancelled ? 'No further charges' : `${relativeDay(sub.next)}`}</strong>
                <small>{cancelled ? 'Mandate cancelled' : sub.next}</small>
              </div>
              <div className="sub-hero-actions">
                {sub.state === 'Active' && (
                  <GlassButton variant="primary" icon={<Icon name="bolt" size={15} />} onClick={() => setChargeOpen(true)}>Charge</GlassButton>
                )}
                {!cancelled && (
                  <GlassButton variant="danger" icon={<Icon name="pause" size={15} />} onClick={() => setCancelOpen(true)}>Cancel subscription</GlassButton>
                )}
                <GlassButton variant={cancelled ? 'secondary' : 'ghost'} icon={<Icon name="shield" size={15} />} onClick={() => setRevokeOpen(true)}>Revoke allowance</GlassButton>
              </div>
            </>
          ) : (
            <Callout tone="warn" title="Plan missing">The plan for this subscription ({sub.plan}) is no longer in the workspace, so billing terms cannot be shown.</Callout>
          )}
        </div>
      </section>

      <div className="sub-detail-grid">
        <div className="sub-detail-main">
          {plan && interval && cycle && (
            <section className="glass panel">
              <SectionHead title="Mandate & schedule" description="Billing terms inherited from the plan and the subscriber's progress." />
              <div className="mandate-progress">
                <div className="mandate-progress-head">
                  <span className="eyebrow">Cycle progress</span>
                  <span className="mono">{cycle.unlimited ? `${cycle.completed} billed · open-ended` : `${cycle.completed} of ${plan.cycles} cycles completed`}</span>
                </div>
                <ProgressBar value={cycle.unlimited ? 100 : cycle.pct} tone={cycle.exhausted ? 'warn' : 'default'} label="Cycles completed" />
                {!cycle.unlimited && cycle.exhausted && <Callout tone="neutral" className="mandate-exhausted">Cycle cap reached — the keeper cannot charge this mandate again.</Callout>}
              </div>
              <dl className="kv-list kv-grid">
                <KeyValue label="Plan">{plan.name}</KeyValue>
                <KeyValue label="Amount per cycle" mono>{formatUsd(plan.amount)} {currency}</KeyValue>
                <KeyValue label="Billing interval">{interval.every}</KeyValue>
                <KeyValue label="Cycle cap">{cycle.unlimited ? 'Open-ended' : `${plan.cycles} cycles`}</KeyValue>
                <KeyValue label="Cycles completed" mono>{cycle.completed}</KeyValue>
                <KeyValue label="Remaining cycles" mono>{cycle.unlimited ? 'Unlimited' : cycle.remaining}</KeyValue>
                <KeyValue label="Next payment">{cancelled ? '—' : `${sub.next} · ${relativeDay(sub.next)}`}</KeyValue>
                <KeyValue label="Max authorization" mono>{cycle.unlimited ? `${formatUsd(totalAuthorized)} / cycle` : `${formatUsd(plan.amount)} × ${plan.cycles} = ${formatUsd(totalAuthorized)}`}</KeyValue>
              </dl>
            </section>
          )}

          <section className="glass panel">
            <SectionHead
              title="On-chain mandate"
              description="Read-only simulation of the Soroban contract and token allowance."
              action={<GlassButton size="sm" variant="ghost" icon={<Icon name="refresh" size={14} />} loading={onchainLoading} onClick={() => setNonce((value) => value + 1)}>Refresh</GlassButton>}
            />
            {!sub.chain_id ? (
              <Callout tone="neutral" title="No on-chain id">This subscription is a workspace record without a Soroban mandate, so there is no contract state to read.</Callout>
            ) : onchainLoading && !onchain ? (
              <LoadingState label="Reading mandate from Stellar Testnet…" rows={3} />
            ) : onchain && !onchain.available ? (
              <Callout tone="warn" title="On-chain read unavailable">
                {onchain.reason || 'The RPC endpoint did not answer.'} Renew keeps showing the workspace record above; on-chain values will appear when the RPC endpoint is reachable.
              </Callout>
            ) : onchain && onchain.available && !onchain.exists ? (
              <Callout tone="warn" title={`No mandate #${onchain.chainId} found on-chain`}>The contract returned no record for this id. It may not have been confirmed yet, or it belongs to another contract deployment.</Callout>
            ) : mandate && onchain ? (
              <>
                <div className="onchain-banner">
                  <StatusPill tone={mandate.active ? 'ok' : 'muted'}>{mandate.active ? 'Mandate active on-chain' : 'Mandate inactive on-chain'}</StatusPill>
                  <span className="muted">Mandate #{onchain.id ?? sub.chain_id}</span>
                  {onchainLoading && <span className="muted inline-loading"><Icon name="refresh" size={13} /> refreshing…</span>}
                </div>
                <dl className="kv-list kv-grid">
                  <KeyValue label="Subscriber" wide><AddressChip address={mandate.subscriber} head={7} tail={6} linkAccount network={chainInfo?.network} /></KeyValue>
                  <KeyValue label="Merchant" wide><AddressChip address={mandate.merchant} head={7} tail={6} linkAccount network={chainInfo?.network} /></KeyValue>
                  <KeyValue label="Token contract" wide><AddressChip address={mandate.token} head={7} tail={6} linkAccount network={chainInfo?.network} /></KeyValue>
                  <KeyValue label="Amount per charge" mono>{formatUsd(mandate.amount)}</KeyValue>
                  <KeyValue label="Interval on-chain">{intervalLabel(mandate.intervalSeconds)}</KeyValue>
                  <KeyValue label="Next billing (chain)">{formatDateTime(mandate.nextBillingAt)}</KeyValue>
                  <KeyValue label="Cycles completed" mono>{mandate.cyclesCompleted} / {mandate.maxCycles > 0 ? mandate.maxCycles : 'open-ended'}</KeyValue>
                  <KeyValue label="Token allowance" mono>{onchain.allowance !== null && onchain.allowance !== undefined ? `${formatUsd(onchain.allowance)} USDC` : '—'}</KeyValue>
                </dl>
              </>
            ) : null}
          </section>

          <section className="glass panel">
            <SectionHead title="Payment history" description="Charges, approvals, revocations and cancellations for this subscription." />
            {history.length === 0 ? (
              <EmptyState compact title="No history yet" description="Charges and authorization events for this mandate will be listed here with links to their receipts." />
            ) : (
              <ul className="pay-list pay-list--full">{history.map((event) => <HistoryRow key={event.id} event={event} network={chainInfo?.network} />)}</ul>
            )}
          </section>
        </div>

        <div className="sub-detail-side">
          <section className="glass panel allowance-card">
            <SectionHead title="Token allowance" description="What the Renew contract can still pull from the subscriber." />
            <div className="allowance-figure">
              <span className="allowance-value">{allowance !== null ? formatUsd(allowance) : onchainLoading ? '…' : '—'}</span>
              <span className="allowance-unit">USDC remaining{allowance !== null ? ' on-chain' : ''}</span>
            </div>
            {onchain?.allowanceRaw && <p className="allowance-raw mono">raw allowance · {onchain.allowanceRaw}</p>}
            <dl className="kv-list">
              <KeyValue label="Max authorized (mandate term)" mono>{formatUsd(totalAuthorized)} {currency}</KeyValue>
              <KeyValue label="Per cycle" mono>{formatUsd(Number(plan?.amount || 0))} {currency}</KeyValue>
              <KeyValue label="Allowance on-chain">{allowance !== null ? `${formatUsd(allowance)} USDC` : 'Unavailable'}</KeyValue>
            </dl>
            {allowance === 0 && !cancelled && (
              <Callout tone="warn" title="Allowance is 0">The next keeper charge will fail until the subscriber approves the allowance again.</Callout>
            )}
            <p className="panel-copy panel-copy--small">The allowance is a token approval to the Renew contract, separate from the mandate. Revoking it sets the allowance to 0 without cancelling the subscription.</p>
            <GlassButton variant="secondary" icon={<Icon name="shield" size={15} />} onClick={() => setRevokeOpen(true)}>Revoke allowance</GlassButton>
          </section>

          <section className={`glass panel${cancelled ? '' : ' panel--danger'}`}>
            <SectionHead title={cancelled ? 'Cancellation' : 'Cancel subscription'} description={cancelled ? 'This mandate is no longer active.' : 'Deactivate the mandate on-chain.'} />
            {cancelled ? (
              <Callout tone="neutral" title="Cancelled">
                No further charges are scheduled. The mandate was deactivated on-chain; any remaining token allowance stays until it is revoked.
              </Callout>
            ) : (
              <>
                <p className="panel-copy">
                  Cancelling deactivates the mandate on-chain, stops future charges and forfeits unused cycles. It does not revoke the token allowance. The subscriber wallet must sign the cancellation.
                </p>
                {mismatch && (
                  <Callout tone="info" title="Subscriber signature required">
                    This mandate belongs to <span className="mono">{shortAddress(sub.subscriber || '', 6, 5)}</span>. The subscriber can cancel from their portal, or you can connect that wallet to sign here.
                  </Callout>
                )}
                {legacy && (
                  <Callout tone="info" title="Legacy record">
                    No subscriber wallet is linked to this subscription. Cancellation is prepared for the connected wallet and only succeeds if it is the mandate&apos;s subscriber.
                  </Callout>
                )}
                <GlassButton variant="danger" icon={<Icon name="pause" size={15} />} onClick={() => setCancelOpen(true)}>Cancel subscription</GlassButton>
              </>
            )}
          </section>

          <section className="glass panel">
            <SectionHead title="Receipts" description="Newest events touching this subscription." action={<a className="link-btn" href="/activity">All activity <Icon name="arrowRight" size={13} /></a>} />
            {related.length === 0 ? (
              <p className="muted panel-copy">No activity recorded for this subscription yet.</p>
            ) : (
              <ul className="mini-timeline">
                {related.slice(0, 5).map((event) => (
                  <li key={event.id} className="mini-row">
                    <span className="mini-dot" aria-hidden="true" />
                    <a className="mini-link" href={`/activity/${encodeURIComponent(event.id)}`}>
                      <span className="mini-text"><strong>{event.title}</strong><small>{formatRelative(event.time)}</small></span>
                    </a>
                    {event.hash && <HashLink hash={event.hash} network={chainInfo?.network} showCopy={false} />}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>

      <ChargeModal open={chargeOpen} onClose={() => setChargeOpen(false)} sub={sub} onDone={() => setNonce((value) => value + 1)} />
      <CancelSubscriptionModal open={cancelOpen} onClose={() => setCancelOpen(false)} sub={sub} plan={plan || null} kind="cancel" mode="merchant" onUpdated={() => setNonce((value) => value + 1)} />
      <RevokeAllowanceModal open={revokeOpen} onClose={() => setRevokeOpen(false)} sub={sub} plan={plan || null} kind="revoke" mode="merchant" onChainAllowance={allowance} onUpdated={() => setNonce((value) => value + 1)} />
    </div>
  );
}
