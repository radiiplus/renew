import { useEffect, useRef, useState } from 'react';
import { useRenew } from '../../state/RenewProvider';
import type { Plan, Sub, TxResult } from '../../types';
import { authorizationTotal, cycleSummary, formatDate, formatUsd, intervalInfo, shortAddress } from '../../lib/format';
import { GlassModal } from '../ui/GlassModal';
import { GlassButton } from '../ui/GlassButton';
import { Callout } from '../ui/Feedback';
import { HashLink } from '../ui/Bits';
import { TxTimeline } from '../ui/Timeline';
import type { Phase, PhaseInfo } from '../ui/Timeline';
import { useToast } from '../ui/Toast';
import { Icon } from '../brand/icons';
import { CancelledSubscriptionArt, PaymentSuccessArt } from '../brand/illustrations';

export type SignedActionKind = 'cancel' | 'revoke';

type Props = {
  open: boolean;
  onClose: () => void;
  sub: Sub | null;
  plan: Plan | null;
  kind: SignedActionKind;
  mode: 'merchant' | 'subscriber';
  onChainAllowance?: number | null;
  onUpdated?: (tx: TxResult) => void;
};

function phaseErrorIndex(phase: Phase): number {
  if (phase === 'preparing') return 0;
  if (phase === 'signing') return 1;
  if (phase === 'submitting') return 2;
  return 3;
}

export function CancelSubscriptionModal(props: Props) {
  return <SignedActionModal {...props} kind="cancel" />;
}

export function RevokeAllowanceModal(props: Props) {
  return <SignedActionModal {...props} kind="revoke" />;
}

function SignedActionModal({ open, onClose, sub, plan, kind, mode, onChainAllowance, onUpdated }: Props) {
  const { address, chainInfo, cancelSubscription, revokeAllowance, checkTx } = useRenew();
  const { toast } = useToast();

  const [phase, setPhase] = useState<Phase>('idle');
  const [info, setInfo] = useState<PhaseInfo>({});
  const [result, setResult] = useState<TxResult | null>(null);
  const [checking, setChecking] = useState(false);
  const phaseRef = useRef<Phase>('idle');
  const infoRef = useRef<PhaseInfo>({});

  useEffect(() => {
    if (!open) return;
    setPhase('idle'); setInfo({}); setResult(null); setChecking(false);
    phaseRef.current = 'idle'; infoRef.current = {};
  }, [open, sub?.id, kind]);

  const busy = ['preparing', 'signing', 'submitting', 'confirming'].includes(phase);
  const handleClose = () => { if (!busy) onClose(); };

  const mismatch = Boolean(sub?.subscriber && address && sub.subscriber !== address);
  const legacy = Boolean(sub && !sub.subscriber);
  const alreadyCancelled = kind === 'cancel' && sub?.state === 'Cancelled';
  const blocked = mismatch || alreadyCancelled || !sub || !plan;

  const cycle = sub && plan ? cycleSummary(sub, plan.cycles) : null;
  const total = plan ? authorizationTotal(plan.amount, plan.cycles) : 0;
  const currency = plan?.currency || 'USDC';
  const amount = Number(plan?.amount || 0);

  const copy = kind === 'cancel'
    ? {
        eyebrow: 'Cancel subscription',
        title: 'Cancel this subscription?',
        description: 'Deactivating a mandate is an on-chain action that the subscriber wallet must sign. Nothing changes until Stellar confirms the transaction.',
        art: <CancelledSubscriptionArt />,
        confirm: 'Sign & cancel subscription',
        successTitle: 'Subscription cancelled',
        successCopy: 'The mandate is deactivated on-chain. The keeper can no longer charge it. Any token allowance that remained is unchanged until it is revoked separately.',
        successLabel: 'Confirm cancellation',
      }
    : {
        eyebrow: 'Revoke allowance',
        title: 'Revoke token allowance?',
        description: 'Revoking sets the USDC allowance granted to the Renew contract to zero. The subscriber wallet signs this transaction and nothing changes until Stellar confirms it.',
        art: null,
        confirm: 'Sign & revoke allowance',
        successTitle: 'Allowance revoked',
        successCopy: 'The token allowance to the Renew contract is now 0 on-chain. Future charges will fail until an allowance is approved again. The mandate itself was not cancelled.',
        successLabel: 'Confirm revocation',
      };

  const run = async () => {
    if (!sub || !plan || busy) return;
    setResult(null); setInfo({}); infoRef.current = {};
    phaseRef.current = 'preparing'; setPhase('preparing');
    try {
      const action = kind === 'cancel' ? cancelSubscription : revokeAllowance;
      const tx = await action(sub.id, (nextPhase, nextInfo) => {
        phaseRef.current = nextPhase;
        if (nextInfo) {
          infoRef.current = { ...infoRef.current, ...nextInfo };
          setInfo(infoRef.current);
        }
        setPhase(nextPhase);
      });
      setResult(tx);
      setPhase(tx.state === 'pending' ? 'pending' : 'confirmed');
      onUpdated?.(tx);
      if (tx.state === 'confirmed') {
        toast({ title: copy.successTitle, detail: 'Confirmed on Stellar Testnet.', tone: 'success' });
      } else if (tx.state === 'pending') {
        toast({ title: 'Submitted — confirmation pending', detail: 'The network has not confirmed the transaction yet.', tone: 'info' });
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'The transaction could not be completed.';
      const at = phaseErrorIndex(phaseRef.current);
      infoRef.current = { ...infoRef.current, errorAt: at, error: message };
      setInfo(infoRef.current);
      phaseRef.current = 'error';
      setPhase('error');
    }
  };

  const checkConfirmation = async () => {
    const hash = result?.hash || info.hash;
    if (!hash) return;
    setChecking(true);
    try {
      const status = await checkTx(hash);
      if (status.state === 'confirmed') {
        infoRef.current = { ...infoRef.current, ledger: status.ledger };
        setInfo(infoRef.current);
        setResult((prev) => (prev ? { ...prev, ...status, state: 'confirmed' } : prev));
        setPhase('confirmed');
        onUpdated?.(status);
        toast({ title: copy.successTitle, detail: 'Confirmed on Stellar Testnet.', tone: 'success' });
      } else if (status.state === 'failed') {
        infoRef.current = { ...infoRef.current, errorAt: 3, error: 'The transaction failed on chain.' };
        setInfo(infoRef.current);
        setPhase('error');
      } else {
        toast({ title: 'Still confirming', detail: 'No final result yet — try again in a few seconds.', tone: 'info' });
      }
    } catch (err) {
      toast({ title: 'Could not check status', detail: err instanceof Error ? err.message : 'Try again.', tone: 'error' });
    } finally {
      setChecking(false);
    }
  };

  const modalTitle = phase === 'confirmed' ? copy.successTitle : phase === 'pending' ? 'Confirming on-chain' : phase === 'error' ? 'Transaction not completed' : copy.title;
  const modalEyebrow = phase === 'idle' ? copy.eyebrow : 'Subscriber signature';

  return (
    <GlassModal open={open} onClose={handleClose} dismissible={!busy} size="md" eyebrow={modalEyebrow} title={modalTitle} description={phase === 'idle' ? copy.description : undefined}>
      {sub && plan ? (
        <div className="signed-action">
          {phase === 'idle' && (
            <>
              <div className="action-summary">
                <div className="action-summary-main">
                  <span className="eyebrow">{kind === 'cancel' ? 'Mandate to deactivate' : 'Allowance to reset'}</span>
                  <strong className="action-plan">{plan.name}</strong>
                  <span className="muted">{sub.mail} · {formatUsd(amount)} {currency} {intervalInfo(plan.interval).per}</span>
                </div>
                <span className="serif-num action-amount">{kind === 'cancel' ? formatUsd(amount) : formatUsd(0)}</span>
              </div>

              {mismatch && (
                <Callout tone="warn" title="Subscriber wallet signature required">
                  This mandate belongs to subscriber wallet <span className="mono">{shortAddress(sub.subscriber || '', 6, 6)}</span>. You are connected as <span className="mono">{shortAddress(address, 6, 6)}</span>. Switch to the subscriber&apos;s wallet (Change wallet) to sign this transaction — the Renew keeper cannot authorize it on their behalf.
                </Callout>
              )}
              {legacy && !mismatch && (
                <Callout tone="info" title="Legacy subscription record">
                  This subscription was created before subscriber wallets were linked to Renew records. The transaction is prepared for the connected wallet and will only succeed on-chain if that wallet is the mandate&apos;s subscriber.
                </Callout>
              )}
              {alreadyCancelled && (
                <Callout tone="neutral" title="Already cancelled">This subscription is already cancelled. Nothing further is needed.</Callout>
              )}

              <div className="consequences">
                <h3 className="consequences-title">What happens when this confirms</h3>
                <ul>
                  {kind === 'cancel' ? (
                    <>
                      <li><Icon name="pause" size={15} /> The mandate is deactivated on-chain. The keeper can no longer submit charges for it.</li>
                      <li>
                        <Icon name="calendar" size={15} />
                        {cycle?.unlimited
                          ? 'Open-ended billing stops immediately. No further cycles will be billed.'
                          : `${cycle?.remaining ?? 0} unused ${cycle?.remaining === 1 ? 'cycle' : 'cycles'} of ${plan.cycles} will be forfeited. ${cycle?.completed ?? 0} ${cycle?.completed === 1 ? 'cycle was' : 'cycles were'} already billed.`}
                      </li>
                      <li><Icon name="shield" size={15} /><span>Cancelling does <strong>not</strong> revoke the token allowance. Revoke the allowance separately to reset it to 0.</span></li>
                      <li><Icon name="lock" size={15} /> Signed by the subscriber wallet. Nothing is marked cancelled in Renew or on-chain until Stellar confirms.</li>
                    </>
                  ) : (
                    <>
                      <li><Icon name="shield" size={15} /><span>The token allowance granted to the Renew contract is set to <strong>0 USDC</strong> on-chain{typeof onChainAllowance === 'number' ? ` (currently ${formatUsd(onChainAllowance)} USDC)` : ''}.</span></li>
                      <li><Icon name="bolt" size={15} /> Future keeper charges will fail while the allowance is 0 — even if the mandate is still active.</li>
                      <li><Icon name="repeat" size={15} /> The mandate itself is not cancelled. Cancel the subscription separately to deactivate it (allowance revoked now stays at 0).</li>
                      <li><Icon name="lock" size={15} /> Signed by the subscriber wallet. Only marked revoked in Renew after Stellar confirms the transaction.</li>
                    </>
                  )}
                </ul>
              </div>

              <dl className="kv-list action-facts">
                <div className="kv"><dt>Subscription</dt><dd className="mono">{sub.id}</dd></div>
                <div className="kv"><dt>Next scheduled payment</dt><dd>{formatDate(sub.next)}</dd></div>
                {kind === 'cancel'
                  ? <div className="kv"><dt>Cycles</dt><dd>{cycle?.unlimited ? `${cycle?.completed ?? 0} billed · open-ended` : `${cycle?.completed ?? 0} of ${plan.cycles} billed`}</dd></div>
                  : <div className="kv"><dt>Maximum allowance</dt><dd className="mono">{formatUsd(total)} {currency}</dd></div>}
                <div className="kv"><dt>Signing wallet</dt><dd className="mono">{shortAddress(sub.subscriber || address, 6, 6)}</dd></div>
              </dl>

              {phase === 'idle' && (
                <div className="modal-actions-row">
                  <GlassButton variant="ghost" onClick={handleClose}>{kind === 'cancel' ? 'Keep subscription' : 'Keep allowance'}</GlassButton>
                  <GlassButton
                    variant={kind === 'cancel' ? 'danger' : 'primary'}
                    icon={<Icon name={kind === 'cancel' ? 'pause' : 'shield'} size={16} />}
                    disabled={blocked}
                    onClick={() => void run()}
                  >
                    {copy.confirm}
                  </GlassButton>
                </div>
              )}
            </>
          )}

          {phase !== 'idle' && (
            <>
              {phase === 'confirmed' ? (
                <div className="action-success">
                  <div className="action-success-art" aria-hidden="true">{kind === 'cancel' ? copy.art : <PaymentSuccessArt />}</div>
                  <div>
                    <h3 className="serif-h">{copy.successTitle}</h3>
                    <p>{copy.successCopy}</p>
                    <dl className="kv-list">
                      <div className="kv"><dt>Transaction</dt><dd><HashLink hash={result?.hash || info.hash} network={chainInfo?.network} /></dd></div>
                      {info.ledger && <div className="kv"><dt>Ledger</dt><dd className="mono">{info.ledger}</dd></div>}
                      <div className="kv"><dt>State</dt><dd><span className="pill pill--ok"><i className="pill-dot" aria-hidden="true" />Confirmed on-chain</span></dd></div>
                    </dl>
                  </div>
                </div>
              ) : (
                <>
                  <TxTimeline phase={phase} info={info} successLabel={copy.successLabel} labels={['Prepare transaction', 'Sign in wallet', 'Submit to Stellar', copy.successLabel]} />
                  {phase === 'pending' && (
                    <Callout
                      tone="info"
                      title="Submitted — confirmation pending"
                      action={<GlassButton size="sm" loading={checking} icon={<Icon name="refresh" size={14} />} onClick={() => void checkConfirmation()}>Check confirmation</GlassButton>}
                    >
                      The transaction was broadcast to Stellar. Renew does not mark this {kind === 'cancel' ? 'subscription cancelled' : 'allowance revoked'} until the network confirms it.
                    </Callout>
                  )}
                  {phase === 'error' && (
                    <>
                      <Callout tone="error" title={kind === 'cancel' ? 'Subscription was not cancelled' : 'Allowance was not revoked'}>
                        {info.error || 'The transaction could not be completed.'}
                        {info.hash && <> Transaction: <HashLink hash={info.hash} network={chainInfo?.network} /></>}
                      </Callout>
                      <div className="modal-actions-row">
                        <GlassButton variant="primary" icon={<Icon name="refresh" size={15} />} onClick={() => { setPhase('idle'); setInfo({}); infoRef.current = {}; phaseRef.current = 'idle'; }}>
                          Try again
                        </GlassButton>
                        <GlassButton variant="ghost" onClick={handleClose}>Close</GlassButton>
                      </div>
                    </>
                  )}
                </>
              )}
              {(phase === 'confirmed' || phase === 'pending') && (
                <div className="modal-actions-row">
                  <GlassButton variant="primary" onClick={handleClose}>Done</GlassButton>
                </div>
              )}
            </>
          )}
        </div>
      ) : (
        <Callout tone="error" title="Subscription unavailable">This subscription or its plan could not be found.</Callout>
      )}
    </GlassModal>
  );
}
