import { useEffect, useMemo, useState } from 'react';
import type { NormalizedEvent } from '../../lib/activity';
import { categoryLabel } from '../../lib/activity';
import type { Receipt } from '../../types';
import {
  eventTimeLabel, explorerContract, explorerTx, formatAmount, formatDateTime, isFullHash,
  networkLabel, prettyJson, safeJson, shortAddress,
} from '../../lib/format';
import { navigate } from '../../lib/router';
import { GlassModal } from '../ui/GlassModal';
import { GlassButton } from '../ui/GlassButton';
import { AddressChip, CopyButton, KeyValue } from '../ui/Bits';
import { StatusPill } from '../ui/Feedback';
import type { PillTone } from '../ui/Feedback';
import { Icon } from '../brand/icons';
import type { IconName } from '../brand/icons';
import { DitherTile } from '../ui/DitherBackground';
import { useRenew } from '../../state/RenewProvider';

const CATEGORY_META: Record<string, { icon: IconName; tone: PillTone; status: string }> = {
  plan: { icon: 'plans', tone: 'ok', status: 'Plan deployed' },
  update: { icon: 'edit', tone: 'neutral', status: 'Metadata recorded' },
  subscribe: { icon: 'user', tone: 'ok', status: 'Mandate created' },
  approve: { icon: 'shield', tone: 'ok', status: 'Allowance approved' },
  charge: { icon: 'bolt', tone: 'ok', status: 'Confirmed on-chain' },
  charge_submitted: { icon: 'clock', tone: 'warn', status: 'Submitted — awaiting confirmation' },
  fail: { icon: 'alert', tone: 'bad', status: 'Charge failed' },
  cancel: { icon: 'pause', tone: 'muted', status: 'Mandate deactivated' },
  revoke: { icon: 'lock', tone: 'muted', status: 'Allowance revoked' },
  other: { icon: 'activity', tone: 'neutral', status: 'Recorded' },
};

const ADDRESS_RE = /^[GC][A-Z2-7]{55}$/;

function collectAddresses(topics: unknown[]): { account: string[]; contract: string[] } {
  const accounts = new Set<string>();
  const contracts = new Set<string>();
  const walk = (value: unknown, depth: number) => {
    if (depth > 4 || value === null || value === undefined) return;
    if (typeof value === 'string') {
      if (ADDRESS_RE.test(value)) {
        if (value.startsWith('G')) accounts.add(value);
        else contracts.add(value);
      }
      return;
    }
    if (Array.isArray(value)) { value.forEach((item) => walk(item, depth + 1)); return; }
    if (typeof value === 'object') Object.values(value as Record<string, unknown>).forEach((item) => walk(item, depth + 1));
  };
  walk(topics, 0);
  return { account: [...accounts], contract: [...contracts] };
}

export function ReceiptModal({ event, onClose }: { event: NormalizedEvent | null; onClose: () => void }) {
  const { chainInfo, fetchReceipts } = useRenew();
  const [receipts, setReceipts] = useState<Receipt[] | null>(null);
  const [receiptsLoaded, setReceiptsLoaded] = useState(false);
  const network = chainInfo?.network;
  const hash = event?.hash || '';
  const fullHash = isFullHash(hash);

  useEffect(() => {
    if (!event) return undefined;
    if (!fullHash) { setReceipts(null); setReceiptsLoaded(true); return undefined; }
    let cancelled = false;
    setReceiptsLoaded(false);
    setReceipts(null);
    void fetchReceipts().then((items) => {
      if (cancelled) return;
      setReceipts(items);
      setReceiptsLoaded(true);
    });
    return () => { cancelled = true; };
  }, [event, fullHash, fetchReceipts]);

  const receipt = useMemo(() => {
    if (!receipts || !hash) return null;
    return receipts.find((item) => item.hash === hash) || receipts.find((item) => item.id === `tx-${hash}`) || null;
  }, [receipts, hash]);

  if (!event) return null;

  const meta = CATEGORY_META[event.category] || CATEGORY_META.other;
  const isOnChain = Boolean(event.onChain) || fullHash;
  const addresses = event.onChain ? collectAddresses(event.onChain.topics) : { account: [], contract: [] };
  const parsedDetail = safeJson(event.raw.detail);

  return (
    <GlassModal open onClose={onClose} size="lg" eyebrow={`Receipt · ${categoryLabel(event.category)}`} title={event.title} description={event.description || undefined}>
      <div className="receipt">
        <div className="receipt-hero">
          <DitherTile level={5} className="receipt-glyph"><Icon name={meta.icon} size={22} /></DitherTile>
          <div className="receipt-hero-text">
            <StatusPill tone={meta.tone}>{meta.status}</StatusPill>
            <span className="muted receipt-time">{eventTimeLabel(event.time)}</span>
          </div>
          <div className={`receipt-amount${event.positive ? ' is-positive' : ''}`}>{event.amount && event.amount !== '—' ? event.amount : <span className="muted">No amount</span>}</div>
        </div>

        <dl className="kv-list receipt-grid">
          <KeyValue label="Event type">{meta.status === 'Recorded' ? (event.raw.title || categoryLabel(event.category)) : categoryLabel(event.category)}</KeyValue>
          <KeyValue label="Amount">{event.amount && event.amount !== '—' ? <span className="mono">{event.amount}</span> : <span className="muted">—</span>}</KeyValue>
          <KeyValue label="Timestamp">{formatDateTime(event.time)}</KeyValue>
          <KeyValue label="Network">{networkLabel(network)}</KeyValue>
          <KeyValue label="Ledger">
            {receipt?.ledger ? <span className="mono">{receipt.ledger}</span> : receiptsLoaded && fullHash ? <span className="muted">Not indexed — RPC unavailable</span> : fullHash ? <span className="muted">Looking up…</span> : <span className="muted">Off-chain event</span>}
          </KeyValue>
          <KeyValue label="Recorded by">{event.onChain ? 'Soroban contract event' : isOnChain ? 'Confirmed Stellar transaction' : 'Renew API (off-chain)'}</KeyValue>
          <KeyValue label="Transaction hash" wide>
            {hash ? (
              <div className="receipt-hash">
                {fullHash ? (
                  <>
                    <span className="mono addr-break">{hash}</span>
                    <CopyButton text={hash} label="Copy transaction hash" />
                    <a className="btn btn--secondary btn--sm" href={explorerTx(hash, network)} target="_blank" rel="noreferrer">
                      <Icon name="external" size={14} /> <span className="btn-label">View on Stellar Expert</span>
                    </a>
                  </>
                ) : (
                  <>
                    <span className="mono addr-break">{hash}</span>
                    <CopyButton text={hash} label="Copy reference" />
                    <span className="muted receipt-hash-note">Off-chain reference — no explorer link.</span>
                  </>
                )}
              </div>
            ) : (
              <span className="muted">No transaction hash recorded for this event.</span>
            )}
          </KeyValue>
          <KeyValue label="Related plan" wide>
            {event.plan ? (
              <a className="link-btn" href={`#/plans/${encodeURIComponent(event.plan.id)}`} onClick={onClose}>
                {event.plan.name} <span className="mono muted">({formatAmount(event.plan.amount)} {event.plan.currency})</span> <Icon name="arrowUpRight" size={13} />
              </a>
            ) : <span className="muted">Not linked to a current plan</span>}
          </KeyValue>
          <KeyValue label="Related subscriber" wide>
            {event.sub ? (
              <a className="link-btn" href={`#/subscribers/${encodeURIComponent(event.sub.id)}`} onClick={onClose}>
                {event.sub.mail} <span className="muted">· {event.sub.state}</span> <Icon name="arrowUpRight" size={13} />
              </a>
            ) : <span className="muted">Not linked to a current subscriber</span>}
          </KeyValue>
        </dl>

        <section className="receipt-addresses" aria-labelledby="receipt-addresses-title">
          <h3 id="receipt-addresses-title" className="receipt-subtitle">Addresses in this event</h3>
          {addresses.account.length === 0 && addresses.contract.length === 0 ? (
            <p className="muted receipt-addresses-empty">No contract addresses are attached to this event. Off-chain workspace actions are attributed to the merchant wallet that was connected when the action was recorded.</p>
          ) : (
            <ul className="receipt-address-list">
              {addresses.account.map((account) => (
                <li key={account}>
                  <span className="receipt-address-role"><Icon name="user" size={14} /> Account</span>
                  <AddressChip address={account} head={8} tail={6} linkAccount network={network} />
                </li>
              ))}
              {addresses.contract.map((contract) => (
                <li key={contract}>
                  <span className="receipt-address-role"><Icon name="terminal" size={14} /> Contract</span>
                  <span className="addr-chip">
                    <span className="mono addr-text" title={contract}>{shortAddress(contract, 8, 6)}</span>
                    <a className="icon-link" href={explorerContract(contract, network)} target="_blank" rel="noreferrer" aria-label="View contract on Stellar Expert" title="View contract on Stellar Expert">
                      <Icon name="external" size={13} />
                    </a>
                    <CopyButton text={contract} label="Copy contract address" />
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        {event.raw.detail && (
          <details className="receipt-raw">
            <summary>Raw event payload</summary>
            <pre className="mono">{prettyJson(parsedDetail ?? event.raw.detail)}</pre>
          </details>
        )}

        <div className="modal-actions-row">
          <GlassButton variant="ghost" onClick={onClose}>Close receipt</GlassButton>
          {event.plan && (
            <GlassButton variant="secondary" iconRight={<Icon name="arrowRight" size={14} />} onClick={() => { const id = event.plan?.id; onClose(); if (id) navigate(`/plans/${encodeURIComponent(id)}`); }}>
              Open plan
            </GlassButton>
          )}
        </div>
      </div>
    </GlassModal>
  );
}
