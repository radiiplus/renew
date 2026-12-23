import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useRenew } from '../../state/RenewProvider';
import type { Plan, Sub, TxResult } from '../../types';
import { cycleSummary, daysUntil, formatUsd, intervalInfo, relativeDay } from '../../lib/format';
import { isChargeable } from '../../lib/tx';
import { GlassModal } from '../ui/GlassModal';
import { GlassButton } from '../ui/GlassButton';
import { Callout } from '../ui/Feedback';
import { HashLink, ProgressBar } from '../ui/Bits';
import { ProgressTimeline } from '../ui/Timeline';
import type { Phase, PhaseInfo, StepState, TimelineStep } from '../ui/Timeline';
import { useToast } from '../ui/Toast';
import { Icon } from '../brand/icons';
import { PaymentSuccessArt } from '../brand/illustrations';

type ChargeResult = TxResult & { amount?: string; customer?: string; plan?: string };

const STEPS: { key: string; label: string }[] = [
  { key: 'prepare', label: 'Keeper prepares the charge' },
  { key: 'submit', label: 'Submit to Stellar' },
  { key: 'confirm', label: 'Confirm on chain' },
];

function buildSteps(phase: Phase, info: PhaseInfo): TimelineStep[] {
  const failAt = info.errorAt ?? 2;
  const states: StepState[] = STEPS.map((_, index) => {
    if (phase === 'error') return index < failAt ? 'done' : index === failAt ? 'error' : 'pending';
    if (phase === 'confirmed') return 'done';
    if (phase === 'pending') return index < 2 ? 'done' : 'pending-confirm';
    const activeAt = phase === 'preparing' ? 0 : phase === 'submitting' ? 1 : 2;
    return index < activeAt ? 'done' : index === activeAt ? 'active' : 'pending';
  });
  const details: (ReactNode | undefined)[] = [
    states[0] !== 'pending' ? 'Validates the mandate, cycle cap and due time by simulation.' : undefined,
    states[1] !== 'pending' ? (info.hash ? <span className="mono">{info.hash.slice(0, 12)}…</span> : 'Signed by the Renew keeper and broadcast') : undefined,
    states[2] === 'done' && info.ledger ? <span className="mono">Ledger {info.ledger}</span> : states[2] === 'pending-confirm' ? 'Submitted. Waiting for ledger confirmation.' : undefined,
  ];
  return STEPS.map((step, index) => ({ key: step.key, label: step.label, detail: details[index], state: states[index] }));
}

export function ChargeModal({ open, onClose, sub, onDone }: { open: boolean; onClose: () => void; sub: Sub | null; onDone?: () => void }) {
  const { plans, chargeSubscription, checkTx, chainInfo } = useRenew();
  const { toast } = useToast();
  const plan: Plan | undefined = useMemo(() => plans.find((item) => item.id === sub?.plan), [plans, sub]);

  const [phase, setPhase] = useState<Phase>('idle');
  const [info, setInfo] = useState<PhaseInfo>({});
  const [result, setResult] = useState<ChargeResult | null>(null);
  const [checking, setChecking] = useState(false);
  const phaseRef = useRef<Phase>('idle');
  const infoRef = useRef<PhaseInfo>({});

  useEffect(() => {
    if (!open) return;
    setPhase('idle'); setInfo({}); setResult(null); setChecking(false);
    phaseRef.current = 'idle'; infoRef.current = {};
  }, [open, sub?.id]);

  const busy = ['preparing', 'submitting', 'confirming'].includes(phase);
  const chargeable = Boolean(sub && plan && isChargeable(sub, plan));
  const days = sub ? daysUntil(sub.next) : null;
  const early = Boolean(sub && Date.parse(sub.next) > Date.now());
  const cycle = sub && plan ? cycleSummary(sub, plan.cycles) : null;
  const amount = plan?.amount ?? 0;
  const currency = plan?.currency || 'USDC';

  const handleClose = () => { if (!busy) onClose(); };

  const runCharge = async () => {
    if (!sub || !plan || busy) return;
    setResult(null); setInfo({}); infoRef.current = {};
    phaseRef.current = 'preparing'; setPhase('preparing');
    try {
      const res = await chargeSubscription(sub.id, (nextPhase, nextInfo) => {
        if (nextPhase === 'signing') return;
        phaseRef.current = nextPhase;
        if (nextInfo) {
          infoRef.current = { ...infoRef.current, ...nextInfo };
          setInfo(infoRef.current);
        }
        setPhase(nextPhase);
      });
      setResult(res);
      if (res.state === 'pending') setPhase('pending');
      else setPhase('confirmed');
      onDone?.();
      if (res.state === 'confirmed') {
        toast({ title: 'Charge confirmed', detail: `${sub.mail} · ${formatUsd(plan.amount)} ${currency}`, tone: 'success' });
      } else if (res.state === 'pending') {
        toast({ title: 'Charge submitted', detail: 'Waiting for the ledger to confirm the transaction.', tone: 'info' });
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : 'The charge could not be completed.';
      const prev = phaseRef.current;
      const at = prev === 'preparing' ? 0 : prev === 'submitting' ? 1 : 2;
      infoRef.current = { ...infoRef.current, errorAt: at, error: message };
      setInfo(infoRef.current);
      phaseRef.current = 'error';
      setPhase('error');
      onDone?.();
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
        onDone?.();
        toast({ title: 'Charge confirmed', detail: 'The network confirmed the transaction.', tone: 'success' });
      } else if (status.state === 'failed') {
        infoRef.current = { ...infoRef.current, errorAt: 2, error: 'The charge transaction failed on chain.' };
        setInfo(infoRef.current);
        setPhase('error');
        onDone?.();
      } else {
        toast({ title: 'Still confirming', detail: 'No final result yet — try again in a few seconds.', tone: 'info' });
      }
    } catch (err) {
      toast({ title: 'Could not check status', detail: err instanceof Error ? err.message : 'Try again.', tone: 'error' });
    } finally {
      setChecking(false);
    }
  };

  const title = phase === 'idle' ? 'Charge a subscription' : phase === 'confirmed' ? 'Charge confirmed' : phase === 'pending' ? 'Confirming charge' : phase === 'error' ? 'Charge failed' : 'Charging subscription';
  const description = 'The Renew keeper submits the charge. Marking it complete happens only after Stellar confirms the transaction.';

  return (
    <GlassModal open={open} onClose={handleClose} dismissible={!busy} size="md" eyebrow="Keeper charge" title={title} description={description}>
      {sub && plan ? (
        <div className="charge-modal">
          <div className="charge-summary">
            <div className="charge-who">
              <span className="eyebrow">Subscriber</span>
              <strong>{sub.mail}</strong>
              <span className="muted">{plan.name} · {intervalInfo(plan.interval).adjective} billing</span>
            </div>
            <div className="charge-amount">
              <span className="serif-num">{formatUsd(amount)}</span>
              <span className="muted">{currency} {intervalInfo(plan.interval).per}</span>
            </div>
          </div>

          {cycle && (
            <div className="charge-progress">
              <div className="charge-progress-row">
                <span>Cycle {cycle.unlimited ? cycle.completed + 1 : Math.min(cycle.completed + 1, plan.cycles || cycle.completed + 1)} {cycle.unlimited ? '· open-ended' : `of ${plan.cycles}`}</span>
                <span className="mono">{cycle.unlimited ? `${cycle.completed} billed` : `${cycle.completed} / ${plan.cycles} billed`}</span>
              </div>
              <ProgressBar value={cycle.unlimited ? 0 : Math.max(cycle.pct, 4)} label="Cycles completed" />
            </div>
          )}

          {phase === 'idle' && (
            <>
              {!chargeable && (
                <Callout tone="warn" title="This subscription cannot be charged">
                  {sub.state !== 'Active' ? `The subscription is ${sub.state}. Only active mandates can be charged.` : `The mandate has reached its cycle cap (${plan.cycles} cycles).`}
                </Callout>
              )}
              {chargeable && early && (
                <Callout tone="warn" title={`Not due yet — ${relativeDay(sub.next)}`}>
                  The Renew billing schedule lists the next payment on <strong>{sub.next}</strong>. The Soroban contract only accepts a charge at or after the mandate&apos;s on-chain next billing time, so an early attempt can be rejected without moving funds and is recorded as a failed charge in Activity.
                </Callout>
              )}
              {chargeable && !early && (
                <Callout tone="info" title="Ready to collect">
                  The next payment date is {sub.next}. The keeper will simulate the charge, submit it and wait for ledger confirmation. Only a confirmed transaction counts as collected.
                </Callout>
              )}
              <div className="charge-facts">
                <div><span>Next scheduled</span><strong>{sub.next} <em>{relativeDay(sub.next)}</em></strong></div>
                <div><span>Remaining cycles</span><strong>{cycle?.unlimited ? 'Open-ended' : `${cycle?.remaining ?? 0} of ${plan.cycles}`}</strong></div>
                <div><span>Recipient</span><strong>{plan.name} treasury</strong></div>
                <div><span>Signer</span><strong>Renew keeper (relayer)</strong></div>
              </div>
              <div className="modal-actions-row">
                <GlassButton variant="ghost" onClick={handleClose}>Cancel</GlassButton>
                <GlassButton variant="primary" icon={<Icon name="bolt" size={16} />} disabled={!chargeable} onClick={() => void runCharge()}>
                  Charge a subscription
                </GlassButton>
              </div>
            </>
          )}

          {phase !== 'idle' && (
            <>
              {phase === 'confirmed' && (
                <div className="charge-success">
                  <div className="charge-success-art" aria-hidden="true"><PaymentSuccessArt /></div>
                  <div>
                    <h3 className="serif-h">{formatUsd(Number(result?.amount ? parseFloat(result.amount) : amount))} collected</h3>
                    <p>Confirmed on-chain for {sub.mail}. The receipt is in Activity and the cycle counter has advanced.</p>
                    <dl className="kv-list">
                      <div className="kv"><dt>Transaction</dt><dd><HashLink hash={result?.hash || info.hash} network={chainInfo?.network} /></dd></div>
                      {info.ledger && <div className="kv"><dt>Ledger</dt><dd className="mono">{info.ledger}</dd></div>}
                      <div className="kv"><dt>State</dt><dd><span className="pill pill--ok"><i className="pill-dot" aria-hidden="true" />Confirmed</span></dd></div>
                    </dl>
                  </div>
                </div>
              )}
              {phase !== 'confirmed' && (
                <>
                  <ProgressTimeline steps={buildSteps(phase, info)} />
                  {phase === 'pending' && (
                    <Callout
                      tone="info"
                      title="Submitted — confirmation pending"
                      action={<GlassButton size="sm" loading={checking} icon={<Icon name="refresh" size={14} />} onClick={() => void checkConfirmation()}>Check confirmation</GlassButton>}
                    >
                      The charge transaction was broadcast. It is not counted as collected until Stellar confirms it.
                    </Callout>
                  )}
                  {phase === 'error' && (
                    <Callout tone="error" title="The charge did not go through">
                      {info.error || 'The transaction could not be completed.'} No funds moved{info.hash ? <> — <HashLink hash={info.hash} network={chainInfo?.network} /></> : null}. The failed attempt is recorded in Activity.
                    </Callout>
                  )}
                </>
              )}
              {phase === 'error' && (
                <div className="modal-actions-row">
                  <GlassButton variant="primary" icon={<Icon name="refresh" size={15} />} onClick={() => { setPhase('idle'); setInfo({}); infoRef.current = {}; phaseRef.current = 'idle'; }}>
                    Back
                  </GlassButton>
                  <GlassButton variant="ghost" onClick={handleClose}>Close</GlassButton>
                </div>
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
