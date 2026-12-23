import { useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { useRenew } from '../../state/RenewProvider';
import type { BillingInterval, Plan, PlanDraft, TxResult } from '../../types';
import { authorizationTotal, cycleSummary, formatUsd, intervalInfo, networkLabel } from '../../lib/format';
import { navigate } from '../../lib/router';
import { GlassModal } from '../ui/GlassModal';
import { GlassButton } from '../ui/GlassButton';
import { Callout } from '../ui/Feedback';
import { Field, HashLink } from '../ui/Bits';
import { TxTimeline } from '../ui/Timeline';
import type { Phase, PhaseInfo } from '../ui/Timeline';
import { useToast } from '../ui/Toast';
import { Icon } from '../brand/icons';
import { PaymentSuccessArt } from '../brand/illustrations';

const INTERVALS: BillingInterval[] = ['Weekly', 'Monthly', 'Yearly'];

function asInterval(value?: string): BillingInterval {
  return value === 'Weekly' || value === 'Yearly' ? value : 'Monthly';
}

function phaseIndex(phase: Phase): number {
  switch (phase) {
    case 'preparing': return 0;
    case 'signing': return 1;
    case 'submitting': return 2;
    default: return 3;
  }
}

type Props = {
  open: boolean;
  onClose: () => void;
  plan?: Plan | null;
  onSaved?: (plan: Plan) => void;
};

export function PlanFormModal({ open, onClose, plan, onSaved }: Props) {
  const { createPlan, updatePlan, checkTx, chainInfo } = useRenew();
  const { toast } = useToast();
  const publishing = Boolean(plan && !plan.chain_id);
  const editing = Boolean(plan) && !publishing;

  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [interval, setInterval] = useState<BillingInterval>('Monthly');
  const [cycles, setCycles] = useState('6');
  const [touched, setTouched] = useState<{ name?: boolean; amount?: boolean; cycles?: boolean }>({});

  const [phase, setPhase] = useState<Phase>('idle');
  const [info, setInfo] = useState<PhaseInfo>({});
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ plan: Plan; tx: TxResult } | null>(null);
  const [checking, setChecking] = useState(false);
  const [saving, setSaving] = useState(false);
  const phaseRef = useRef<Phase>('idle');
  const infoRef = useRef<PhaseInfo>({});

  useEffect(() => {
    if (!open) return;
    setName(plan?.name || '');
    setAmount(plan ? String(plan.amount) : '');
    setInterval(asInterval(plan?.interval));
    setCycles(plan ? String(plan.cycles ?? 0) : '6');
    setTouched({}); setPhase('idle'); setInfo({}); setError(null); setResult(null);
    setChecking(false); setSaving(false);
    phaseRef.current = 'idle'; infoRef.current = {};
  }, [open, plan]);

  const errors = useMemo(() => {
    const next: { name?: string; amount?: string; cycles?: string } = {};
    if (!name.trim()) next.name = 'Give the plan a name.';
    else if (name.trim().length > 60) next.name = 'Keep the name to 60 characters or fewer.';
    if (!editing) {
      const value = Number(amount);
      if (!amount.trim()) next.amount = 'Enter a price in USDC.';
      else if (!/^\d+(\.\d{1,2})?$/.test(amount.trim())) next.amount = 'Use a positive amount with up to 2 decimals.';
      else if (!Number.isFinite(value) || value <= 0) next.amount = 'Price must be greater than 0.';
      else if (value > 1_000_000) next.amount = 'Price must be 1,000,000 USDC or less.';
    }
    if (!/^\d+$/.test(cycles.trim())) next.cycles = 'Enter a whole number of cycles (0 for open-ended).';
    else if (Number(cycles) > 999) next.cycles = 'Maximum cycles is 999. Use 0 for open-ended.';
    return next;
  }, [name, amount, cycles, editing]);

  const amountNum = editing ? Number(plan?.amount || 0) : Number(amount);
  const cyclesNum = /^\d+$/.test(cycles.trim()) ? Number(cycles) : 0;
  const safeAmount = Number.isFinite(amountNum) && amountNum > 0 ? amountNum : 0;
  const total = authorizationTotal(safeAmount, cyclesNum);
  const unlimited = cyclesNum === 0;
  const valid = Object.keys(errors).length === 0;

  const busy = ['preparing', 'signing', 'submitting', 'confirming'].includes(phase);

  const handleClose = () => {
    if (busy || saving) return;
    onClose();
  };

  const progress = (nextPhase: 'preparing' | 'signing' | 'submitting' | 'confirming' | 'confirmed', nextInfo?: { hash?: string; ledger?: number }) => {
    phaseRef.current = nextPhase;
    infoRef.current = { ...infoRef.current, ...(nextInfo || {}) };
    setPhase(nextPhase);
    setInfo((prev) => ({ ...prev, ...(nextInfo || {}) }));
  };

  const submitCreate = async () => {
    if (!valid) { setTouched({ name: true, amount: true, cycles: true }); return; }
    setError(null); setInfo({}); setResult(null);
    phaseRef.current = 'preparing'; infoRef.current = {};
    setPhase('preparing');
    const draft: PlanDraft = { name: name.trim(), amount: Math.round(Number(amount) * 100) / 100, interval, cycles: cyclesNum };
    try {
      const created = await createPlan(draft, progress, publishing ? plan?.id : undefined);
      setResult(created);
      if (created.tx.state === 'pending') {
        setInfo((prev) => ({ ...prev, hash: created.tx.hash, ledger: created.tx.ledger }));
        phaseRef.current = 'pending';
        setPhase('pending');
      } else if (created.tx.state === 'failed') {
        phaseRef.current = 'error';
        setInfo((prev) => ({ ...prev, errorAt: 3, error: 'The plan transaction failed on chain.' }));
        setPhase('error');
      } else {
        setPhase('confirmed');
      }
      if (created.tx.state === 'confirmed') toast({ title: 'Plan deployed', detail: `${draft.name} is live on-chain.`, tone: 'success' });
      else toast({ title: 'Plan submitted', detail: 'Waiting for Stellar confirmation.', tone: 'info' });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Plan deployment failed.';
      const at = phaseIndex(phaseRef.current);
      infoRef.current = { ...infoRef.current, errorAt: at, error: message };
      setInfo(infoRef.current);
      setPhase('error');
    }
  };

  const submitEdit = async () => {
    if (!plan) return;
    if (!valid) { setTouched({ name: true, cycles: true }); return; }
    setError(null); setSaving(true);
    try {
      const updated = await updatePlan(plan.id, { name: name.trim() });
      toast({ title: 'Plan updated', detail: `${updated.name} · display name saved.`, tone: 'success' });
      onSaved?.(updated);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update the plan.');
    } finally {
      setSaving(false);
    }
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (editing) void submitEdit();
    else void submitCreate();
  };

  const retry = () => {
    setPhase('idle'); setError(null); setInfo({}); phaseRef.current = 'idle'; infoRef.current = {};
  };

  const checkConfirmation = async () => {
    const hash = result?.tx.hash || info.hash;
    if (!hash) return;
    setChecking(true);
    try {
      const status = await checkTx(hash);
      if (status.state === 'confirmed') {
        setResult((prev) => (prev ? { ...prev, tx: { ...prev.tx, ...status, state: 'confirmed' } } : prev));
        setInfo((prev) => ({ ...prev, ledger: status.ledger }));
        setPhase('confirmed');
        toast({ title: 'Plan confirmed', detail: 'The network confirmed your plan deployment.', tone: 'success' });
      } else if (status.state === 'failed') {
        setInfo((prev) => ({ ...prev, errorAt: 3, error: 'The plan transaction failed on chain.' }));
        setPhase('error');
      } else {
        toast({ title: 'Still confirming', detail: 'The network has not reported a final result yet. Try again in a few seconds.', tone: 'info' });
      }
    } catch (err) {
      toast({ title: 'Could not check status', detail: err instanceof Error ? err.message : 'Try again.', tone: 'error' });
    } finally {
      setChecking(false);
    }
  };

  const title = editing ? 'Edit plan' : phase === 'idle' ? (publishing ? 'Deploy plan' : 'Create a plan') : phase === 'confirmed' ? 'Plan deployed' : phase === 'pending' ? 'Confirming plan' : phase === 'error' ? 'Deployment interrupted' : 'Deploying plan';
  const eyebrow = editing ? 'Plan settings' : 'New subscription plan';
  const description = editing
    ? 'Update the display name. Price, billing interval and cycle cap are immutable on-chain.'
    : phase === 'idle'
      ? 'Define the price, cadence and cycle cap. The plan is registered on Stellar by signing one transaction.'
      : 'Preparing, signing, submitting and confirming your plan on Stellar Testnet.';

  return (
    <GlassModal
      open={open}
      onClose={handleClose}
      dismissible={!busy && !saving}
      size="lg"
      eyebrow={eyebrow}
      title={title}
      description={description}
    >
      {!editing && phase !== 'idle' ? (
        <div className="deploy-view">
          {phase === 'confirmed' ? (
            <div className="deploy-success">
              <div className="deploy-success-art" aria-hidden="true"><PaymentSuccessArt /></div>
              <div className="deploy-success-copy">
                <span className="eyebrow">Confirmed on {networkLabel(chainInfo?.network)}</span>
                <h3 className="serif-h">“{result?.plan.name || name}” is live.</h3>
                <p>Subscribers can now authorize this plan. Share the checkout link when you are ready to collect.</p>
                <dl className="kv-list">
                  <div className="kv"><dt>Authorization</dt><dd className="mono">{formatUsd(safeAmount)} × {Math.max(1, cyclesNum)} = {formatUsd(total)}</dd></div>
                  <div className="kv"><dt>Transaction</dt><dd><HashLink hash={result?.tx.hash || info.hash} network={chainInfo?.network} /></dd></div>
                  {result?.tx.ledger && <div className="kv"><dt>Ledger</dt><dd className="mono">{result.tx.ledger}</dd></div>}
                </dl>
              </div>
            </div>
          ) : (
            <div className="deploy-progress">
              <div className="deploy-summary">
                <div>
                  <span className="eyebrow">Deploying</span>
                  <strong className="deploy-plan-name">{name.trim() || 'Untitled plan'}</strong>
                </div>
                <span className="mono deploy-plan-terms">{formatUsd(safeAmount)} {intervalInfo(interval).per} · {unlimited ? 'open-ended' : `${cyclesNum} cycles`}</span>
              </div>
              <TxTimeline phase={phase} info={info} successLabel="Confirm plan on-chain" />
              {phase === 'pending' && (
                <Callout
                  tone="info"
                  title="Submitted — confirmation pending"
                  action={<GlassButton size="sm" loading={checking} icon={<Icon name="refresh" size={14} />} onClick={() => void checkConfirmation()}>Check confirmation</GlassButton>}
                >
                  The transaction {info.hash ? <span className="mono">{info.hash.slice(0, 12)}…</span> : null} was broadcast, but the network has not reported a final result yet. The plan is only shown as deployed after confirmation.
                </Callout>
              )}
              {phase === 'error' && (
                <>
                  <Callout tone="error" title="The plan was not deployed">
                    {info.error || 'The transaction could not be completed.'}
                  </Callout>
                  <div className="modal-actions-row">
                    {info.hash ? (
                      <GlassButton variant="primary" icon={<Icon name="refresh" size={15} />} loading={checking} onClick={() => void checkConfirmation()}>
                        Refresh status
                      </GlassButton>
                    ) : (
                      <GlassButton variant="primary" icon={<Icon name="refresh" size={15} />} onClick={retry}>Try again</GlassButton>
                    )}
                    <GlassButton variant="ghost" onClick={handleClose}>Back to form</GlassButton>
                  </div>
                </>
              )}
            </div>
          )}
          {phase === 'confirmed' && (
            <div className="modal-actions-row">
              <GlassButton
                variant="primary"
                iconRight={<Icon name="arrowRight" size={15} />}
                onClick={() => { const id = result?.plan.id; onClose(); if (id) navigate(`/plans/${encodeURIComponent(id)}`); }}
              >
                View plan
              </GlassButton>
              <GlassButton variant="ghost" onClick={handleClose}>Done</GlassButton>
            </div>
          )}
        </div>
      ) : (
        <form className="form" onSubmit={onSubmit} noValidate id="plan-form">
          {error && <Callout tone="error" title="Could not save the plan">{error}</Callout>}
          <Field label="Plan name" htmlFor="plan-name" error={touched.name ? errors.name : undefined}>
            <input
              id="plan-name"
              className="input"
              value={name}
              onChange={(event) => setName(event.target.value)}
              onBlur={() => setTouched((prev) => ({ ...prev, name: true }))}
              placeholder="e.g. Pro workspace"
              maxLength={60}
              autoComplete="off"
              data-autofocus
              aria-invalid={Boolean(touched.name && errors.name)}
            />
          </Field>

          <div className="form-row">
            <Field
              label="Price"
              htmlFor="plan-amount"
              error={!editing && touched.amount ? errors.amount : undefined}
              hint={editing ? 'On-chain plan amounts are immutable. Create a replacement plan to change the price.' : 'Charged in USDC on Stellar Testnet.'}
            >
              <div className={`money-input${editing ? ' is-readonly' : ''}`}>
                <span className="money-prefix" aria-hidden="true">$</span>
                <input
                  id="plan-amount"
                  className="input money-field"
                  value={amount}
                  onChange={(event) => setAmount(event.target.value.replace(/[^\d.]/g, '').slice(0, 12))}
                  onBlur={() => setTouched((prev) => ({ ...prev, amount: true }))}
                  inputMode="decimal"
                  placeholder="10.00"
                  disabled={editing}
                  aria-invalid={Boolean(!editing && touched.amount && errors.amount)}
                />
                <span className="money-suffix" aria-hidden="true">USDC</span>
              </div>
            </Field>
            <Field label="Billing interval" htmlFor="plan-interval">
              <select id="plan-interval" className="select" value={interval} disabled={editing} onChange={(event) => setInterval(event.target.value as BillingInterval)}>
                {INTERVALS.map((item) => <option key={item} value={item}>{item}</option>)}
              </select>
            </Field>
          </div>

          <Field
            label="Maximum cycles"
            htmlFor="plan-cycles"
            error={touched.cycles ? errors.cycles : undefined}
            hint={editing ? 'The on-chain cycle cap cannot be edited. Create a replacement plan to change it.' : 'How many times a subscriber can be charged before the mandate stops. Use 0 for open-ended billing.'}
          >
            <input
              id="plan-cycles"
              disabled={editing}
              className="input"
              value={cycles}
              onChange={(event) => setCycles(event.target.value.replace(/[^\d]/g, '').slice(0, 3))}
              onBlur={() => setTouched((prev) => ({ ...prev, cycles: true }))}
              inputMode="numeric"
              placeholder="0 for open-ended"
              aria-invalid={Boolean(touched.cycles && errors.cycles)}
            />
          </Field>

          <div className="auth-preview" aria-live="polite">
            <div className="auth-preview-head">
              <span className="eyebrow">Live authorization preview</span>
              <span className="mono auth-preview-tag">SUBSCRIBER ALLOWANCE</span>
            </div>
            <div className="auth-formula" aria-label={`${formatUsd(safeAmount)} times ${Math.max(1, cyclesNum)} equals ${formatUsd(total)}`}>
              <span className="auth-term">{formatUsd(safeAmount)}</span>
              <span className="auth-op" aria-hidden="true">×</span>
              <span className="auth-term">{Math.max(1, cyclesNum)}</span>
              <span className="auth-op" aria-hidden="true">=</span>
              <span className="auth-total">{formatUsd(total)}</span>
            </div>
            <p className="auth-preview-copy">
              {unlimited ? (
                <>Open-ended plan, billed {intervalInfo(interval).per}. The token allowance requested from each subscriber is <strong>{formatUsd(total)}</strong> — one cycle at a time — and renews only when the subscriber approves again.</>
              ) : (
                <>Each subscriber approves a token allowance of at most <strong>{formatUsd(total)}</strong> to the Renew contract: {formatUsd(safeAmount)} billed {intervalInfo(interval).per} for {cyclesNum} {cyclesNum === 1 ? 'cycle' : 'cycles'}.</>
              )}
            </p>
            <ul className="auth-preview-points">
              <li><Icon name="shield" size={14} /> Capped at {formatUsd(total)} and revocable by the subscriber at any time.</li>
              <li><Icon name="lock" size={14} /> Creating or editing a plan moves no funds.</li>
            </ul>
          </div>

          <div className="modal-actions-row">
            <GlassButton variant="ghost" onClick={handleClose} disabled={saving}>Cancel</GlassButton>
            {editing ? (
              <GlassButton type="submit" variant="primary" loading={saving} icon={<Icon name="check" size={16} />}>
                Save changes
              </GlassButton>
            ) : (
              <GlassButton type="submit" variant="primary" icon={<Icon name="send" size={16} />} iconRight={<Icon name="arrowUpRight" size={15} />}>
                {publishing ? 'Deploy plan' : 'Create a plan'}
              </GlassButton>
            )}
          </div>
          {editing && plan && (
            <p className="form-footnote">
              <Icon name="info" size={13} /> {cycleSummary({ used: 0 }, plan.cycles).unlimited ? 'Open-ended plan' : `${plan.cycles} cycle cap`} · {plan.subscribers} subscriber{plan.subscribers === 1 ? '' : 's'} attached. Only the display name can be edited. Create a replacement plan to change billing terms.
            </p>
          )}
        </form>
      )}
    </GlassModal>
  );
}
