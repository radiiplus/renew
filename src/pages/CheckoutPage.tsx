import { useCallback, useEffect, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { useRenew } from '../state/RenewProvider';
import { api } from '../lib/api';
import type { BillingInterval, Plan, TxResult } from '../types';
import {
  authorizationTotal, cycleSummary, errorMessage, formatDate, formatUsd, intervalInfo,
} from '../lib/format';
import { navigate } from '../lib/router';
import { Icon } from '../components/brand/icons';
import { GlassButton } from '../components/ui/GlassButton';
import { Callout, EmptyState, StatusPill } from '../components/ui/Feedback';
import { AddressChip, Field, HashLink, KeyValue, SectionHead } from '../components/ui/Bits';
import { TxTimeline } from '../components/ui/Timeline';
import type { Phase, PhaseInfo } from '../components/ui/Timeline';
import { ConnectGate } from '../components/layout/ConnectGate';
import { SubscriberShell } from '../components/layout/SubscriberShell';
import { DitherTile } from '../components/ui/DitherBackground';
import { PaymentSuccessArt } from '../components/brand/illustrations';
import { useToast } from '../components/ui/Toast';

type Step = 'review' | 'mandate' | 'allowance' | 'complete';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const STEP_ORDER: { id: Step; label: string }[] = [
  { id: 'review', label: 'Review' },
  { id: 'mandate', label: 'Mandate' },
  { id: 'allowance', label: 'Allowance' },
  { id: 'complete', label: 'Receipt' },
];

function stepIndex(step: Step): number {
  return STEP_ORDER.findIndex((item) => item.id === step);
}

function nextChargeDate(interval: string): string {
  const info = intervalInfo(interval);
  const date = new Date(Date.now() + info.seconds * 1000);
  return formatDate(date.toISOString());
}

export function CheckoutPage({ planId }: { planId: string }) {
  const {
    isAuthed, booted, loading, plans, address, profile, openWalletModal, chainInfo,
    startSubscription, approveAllowance, checkTx, refreshMySubs, dataWarning,
  } = useRenew();
  const { toast } = useToast();

  const [publicPlan, setPublicPlan] = useState<Plan | undefined>();
  const [planError, setPlanError] = useState<string | null>(null);
  const [planLoading, setPlanLoading] = useState(true);
  useEffect(() => {
    let active = true;
    setPublicPlan(undefined); setPlanError(null); setPlanLoading(true);
    void api<{plan: Plan}>(`/api/checkout/${encodeURIComponent(planId)}`, {auth:false})
      .then(data => { if (active) setPublicPlan(data.plan); })
      .catch(error => { if (active) setPlanError(errorMessage(error, 'Unable to load checkout terms.')); })
      .finally(() => { if (active) setPlanLoading(false); });
    return () => { active = false; };
  }, [planId]);
  const plan: Plan | undefined = plans.find((item) => item.id === planId) || publicPlan;

  const [step, setStep] = useState<Step>('review');
  const [email, setEmail] = useState('');
  const [emailTouched, setEmailTouched] = useState(false);
  const [emailError, setEmailError] = useState<string | null>(null);

  const [mandatePhase, setMandatePhase] = useState<Phase>('idle');
  const [mandateInfo, setMandateInfo] = useState<PhaseInfo>({});
  const [mandateResult, setMandateResult] = useState<TxResult | null>(null);
  const [mandateError, setMandateError] = useState<string | null>(null);
  const [checkingMandate, setCheckingMandate] = useState(false);

  const [allowPhase, setAllowPhase] = useState<Phase>('idle');
  const [allowInfo, setAllowInfo] = useState<PhaseInfo>({});
  const [allowResult, setAllowResult] = useState<TxResult | null>(null);
  const [allowError, setAllowError] = useState<string | null>(null);
  const [checkingAllow, setCheckingAllow] = useState(false);

  const [subId, setSubId] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<{ email: string; mandateHash?: string; mandateLedger?: number; allowanceHash?: string; allowanceLedger?: number } | null>(null);

  const mandatePhaseRef = useRef<Phase>('idle');
  const mandateInfoRef = useRef<PhaseInfo>({});
  const allowPhaseRef = useRef<Phase>('idle');
  const allowInfoRef = useRef<PhaseInfo>({});

  /* Reset everything when the plan or connected wallet changes. */
  useEffect(() => {
    setStep('review'); setEmail(''); setEmailTouched(false); setEmailError(null);
    setMandatePhase('idle'); setMandateInfo({}); setMandateResult(null); setMandateError(null); setCheckingMandate(false);
    setAllowPhase('idle'); setAllowInfo({}); setAllowResult(null); setAllowError(null); setCheckingAllow(false);
    setSubId(null); setReceipt(null);
    mandatePhaseRef.current = 'idle'; mandateInfoRef.current = {};
    allowPhaseRef.current = 'idle'; allowInfoRef.current = {};
  }, [planId, address]);

  /* ---- Mandate confirmation polling ---- */
  const checkMandateConfirmation = useCallback(async (hash: string) => {
    setCheckingMandate(true);
    try {
      const status = await checkTx(hash);
      if (status.state === 'confirmed') {
        mandateInfoRef.current = { ...mandateInfoRef.current, ledger: status.ledger };
        setMandateInfo(mandateInfoRef.current);
        setMandateResult((prev) => ({ ...(prev || { hash }), ...status, state: 'confirmed' }));
        setMandatePhase('confirmed');
        setAllowPhase('idle'); setAllowInfo({}); setAllowResult(null); setAllowError(null);
        allowPhaseRef.current = 'idle'; allowInfoRef.current = {};
        setStep('allowance');
        toast({ title: 'Mandate confirmed', detail: 'Now approve the token allowance for recurring charges.', tone: 'success' });
      } else if (status.state === 'failed') {
        mandatePhaseRef.current = 'error';
        mandateInfoRef.current = { ...mandateInfoRef.current, errorAt: 3, error: 'The mandate transaction failed on chain. No mandate was created.' };
        setMandateInfo(mandateInfoRef.current);
        setMandatePhase('error');
        setMandateError('The mandate transaction failed on chain. No mandate was created and no funds moved.');
      } else {
        toast({ title: 'Still confirming', detail: 'The network has not included the transaction yet — try again in a few seconds.', tone: 'info' });
      }
    } catch (err) {
      toast({ title: 'Could not check status', detail: errorMessage(err, 'Try again.'), tone: 'error' });
    } finally {
      setCheckingMandate(false);
    }
  }, [checkTx, toast]);

  /* ---- Allowance confirmation polling ---- */
  const checkAllowanceConfirmation = useCallback(async (hash: string) => {
    setCheckingAllow(true);
    try {
      const status = await checkTx(hash);
      if (status.state === 'confirmed') {
        allowInfoRef.current = { ...allowInfoRef.current, ledger: status.ledger };
        setAllowInfo(allowInfoRef.current);
        setAllowResult((prev) => ({ ...(prev || { hash }), ...status, state: 'confirmed' }));
        setAllowPhase('confirmed');
        setReceipt((prev) => ({
          email: prev?.email || email.trim(),
          mandateHash: prev?.mandateHash,
          mandateLedger: prev?.mandateLedger,
          allowanceHash: hash,
          allowanceLedger: status.ledger,
        }));
        setStep('complete');
        void refreshMySubs();
        toast({ title: 'Subscription active', detail: 'Mandate and allowance are confirmed on Stellar.', tone: 'success' });
      } else if (status.state === 'failed') {
        allowPhaseRef.current = 'error';
        allowInfoRef.current = { ...allowInfoRef.current, errorAt: 3, error: 'The allowance transaction failed on chain. No allowance was granted.' };
        setAllowInfo(allowInfoRef.current);
        setAllowPhase('error');
        setAllowError('The allowance transaction failed on chain. No allowance was granted; the mandate exists but the keeper cannot charge it until an allowance is approved.');
      } else {
        toast({ title: 'Still confirming', detail: 'The network has not included the transaction yet — try again in a few seconds.', tone: 'info' });
      }
    } catch (err) {
      toast({ title: 'Could not check status', detail: errorMessage(err, 'Try again.'), tone: 'error' });
    } finally {
      setCheckingAllow(false);
    }
  }, [checkTx, email, refreshMySubs, toast]);

  /* ---- Step 1 → mandate ---- */
  const runMandate = async (targetEmail: string) => {
    const currentMandate = mandatePhaseRef.current as Phase;
    if (currentMandate === 'preparing' || currentMandate === 'signing' || currentMandate === 'submitting' || currentMandate === 'confirming') return;
    setMandateError(null); setMandateResult(null); setMandateInfo({});
    mandateInfoRef.current = {};
    mandatePhaseRef.current = 'preparing'; setMandatePhase('preparing');
    try {
      const res = await startSubscription(planId, targetEmail, (phase, info) => {
        mandatePhaseRef.current = phase;
        if (info) {
          mandateInfoRef.current = { ...mandateInfoRef.current, ...info };
          setMandateInfo(mandateInfoRef.current);
        }
        setMandatePhase(phase);
      });
      setSubId(res.subId);
      const finalHash = res.tx.hash || mandateInfoRef.current.hash;
      setMandateResult(res.tx);
      if (res.tx.state === 'confirmed') {
        const nextInfo = { ...mandateInfoRef.current, hash: finalHash, ledger: res.tx.ledger };
        mandateInfoRef.current = nextInfo;
        setMandateInfo(nextInfo);
        setAllowPhase('idle'); setAllowInfo({}); setAllowResult(null); setAllowError(null);
        allowPhaseRef.current = 'idle'; allowInfoRef.current = {};
        setStep('allowance');
      } else {
        mandateInfoRef.current = { ...mandateInfoRef.current, hash: finalHash };
        setMandateInfo(mandateInfoRef.current);
        mandatePhaseRef.current = 'pending';
        setMandatePhase('pending');
      }
    } catch (err) {
      const message = errorMessage(err, 'The subscription could not be created.');
      const prev = mandatePhaseRef.current as Phase;
      const at = prev === 'preparing' ? 0 : prev === 'signing' ? 1 : prev === 'submitting' ? 2 : 3;
      mandateInfoRef.current = { ...mandateInfoRef.current, errorAt: at, error: message };
      setMandateInfo(mandateInfoRef.current);
      mandatePhaseRef.current = 'error';
      setMandatePhase('error');
      setMandateError(message);
    }
  };

  const onReviewSubmit = (event: FormEvent) => {
    event.preventDefault();
    setEmailTouched(true);
    const trimmed = email.trim();
    const problem = !trimmed ? 'Email is required for your receipts.' : !EMAIL_RE.test(trimmed) ? 'Enter a valid email address, like you@example.com.' : null;
    if (problem) { setEmailError(problem); return; }
    setEmail(trimmed);
    setEmailError(null);
    setStep('mandate');
    void runMandate(trimmed);
  };

  /* ---- Step 2 → allowance ---- */
  const runAllowance = async () => {
    if (!subId) return;
    const prev = allowPhaseRef.current as Phase;
    if (prev === 'preparing' || prev === 'signing' || prev === 'submitting' || prev === 'confirming') return;
    setAllowError(null); setAllowResult(null); setAllowInfo({});
    allowInfoRef.current = {};
    allowPhaseRef.current = 'preparing'; setAllowPhase('preparing');
    try {
      const tx = await approveAllowance(subId, (phase, info) => {
        allowPhaseRef.current = phase;
        if (info) {
          allowInfoRef.current = { ...allowInfoRef.current, ...info };
          setAllowInfo(allowInfoRef.current);
        }
        setAllowPhase(phase);
      });
      const finalHash = tx.hash || allowInfoRef.current.hash;
      setAllowResult(tx);
      if (tx.state === 'confirmed') {
        const nextInfo = { ...allowInfoRef.current, hash: finalHash, ledger: tx.ledger };
        allowInfoRef.current = nextInfo;
        setAllowInfo(nextInfo);
        setAllowPhase('confirmed');
        setReceipt({
          email,
          mandateHash: mandateResult?.hash || mandateInfoRef.current.hash,
          mandateLedger: mandateResult?.ledger ?? mandateInfoRef.current.ledger,
          allowanceHash: finalHash,
          allowanceLedger: tx.ledger,
        });
        setStep('complete');
        void refreshMySubs();
        toast({ title: 'Subscription active', detail: 'Mandate and allowance are confirmed on Stellar.', tone: 'success' });
      } else {
        allowInfoRef.current = { ...allowInfoRef.current, hash: finalHash };
        setAllowInfo(allowInfoRef.current);
        allowPhaseRef.current = 'pending';
        setAllowPhase('pending');
      }
    } catch (err) {
      const message = errorMessage(err, 'The allowance could not be approved.');
      const prevPhase = allowPhaseRef.current as Phase;
      const at = prevPhase === 'preparing' ? 0 : prevPhase === 'signing' ? 1 : prevPhase === 'submitting' ? 2 : 3;
      allowInfoRef.current = { ...allowInfoRef.current, errorAt: at, error: message };
      setAllowInfo(allowInfoRef.current);
      allowPhaseRef.current = 'error';
      setAllowPhase('error');
      setAllowError(message);
    }
  };

  /* ---- Shell for unauthenticated visitors ---- */
  if (!isAuthed) {
    return (
      <SubscriberShell active="checkout">
        <ConnectGate
          eyebrow="Checkout"
          title={plan ? <>Subscribe to <em>{plan.name}</em></> : 'Subscriber checkout'}
          description="Connect the wallet that will hold the mandate. You will review the exact amount, interval, cycle cap and total authorization before signing anything."
        >
          {planLoading && <p role="status">Loading plan terms?</p>}
          {planError && <Callout tone="error">{planError}</Callout>}
          {plan && (
            <div className="gate-plan-chip">
              <span className="eyebrow">Plan</span>
              <strong>{plan.name}</strong>
              <span className="mono">{formatUsd(plan.amount)} {plan.currency || 'USDC'} {intervalInfo(plan.interval).per}</span>
            </div>
          )}
        </ConnectGate>
      </SubscriberShell>
    );
  }

  /* ---- Not found / unavailable states ---- */
  if (!booted || planLoading || (loading && !plan && plans.length === 0)) {
    return (
      <SubscriberShell active="checkout">
        <div className="glass panel checkout-state">
          <div className="checkout-state-art" aria-hidden="true"><DitherTile level={4} className="empty-glyph"><Icon name="plans" size={26} /></DitherTile></div>
          <h1 className="serif-h">Loading plan…</h1>
          <p className="muted">Fetching the latest plan terms from the workspace.</p>
        </div>
      </SubscriberShell>
    );
  }

  if (!plan) {
    return (
      <SubscriberShell active="checkout">
        <div className="glass panel checkout-state">
          <EmptyState
            illustration={<DitherTile level={4} className="empty-glyph"><Icon name="search" size={26} /></DitherTile>}
            title="Checkout link not found"
            description={planError || `No plan matches “${planId}”. The link may be out of date, or the plan may have been deleted.`}
            action={
              <GlassButton variant="primary" icon={<Icon name="repeat" size={15} />} onClick={() => navigate('/portal')}>
                Open subscriber portal
              </GlassButton>
            }
          />
        </div>
      </SubscriberShell>
    );
  }

  if (!plan.chain_id) {
    return <SubscriberShell active="checkout"><div className="glass panel checkout-state"><EmptyState title="This plan is not deployed yet" description="The merchant must deploy this saved plan on Stellar before subscribers can sign up." /></div></SubscriberShell>;
  }

  if (plan.status !== 'Active') {
    return (
      <SubscriberShell active="checkout">
        <div className="glass panel checkout-state">
          <EmptyState
            illustration={<DitherTile level={3} className="empty-glyph"><Icon name="archive" size={26} /></DitherTile>}
            title="This plan is no longer accepting subscribers"
            description={`${plan.name} has been archived by the merchant. Existing mandates keep their terms, but new subscriptions cannot be created.`}
            action={
              <GlassButton variant="primary" icon={<Icon name="repeat" size={15} />} onClick={() => navigate('/portal')}>
                View my subscriptions
              </GlassButton>
            }
          />
        </div>
      </SubscriberShell>
    );
  }

  const interval = intervalInfo(plan.interval as BillingInterval | string);
  const currency = plan.currency || 'USDC';
  const unlimited = !plan.cycles || plan.cycles <= 0;
  const total = authorizationTotal(plan.amount, plan.cycles);
  const cycle = cycleSummary({ used: 0 }, plan.cycles);
  const busyMandate = ['preparing', 'signing', 'submitting', 'confirming', 'pending'].includes(mandatePhase);
  const busyAllow = ['preparing', 'signing', 'submitting', 'confirming', 'pending'].includes(allowPhase);
  const currentIndex = stepIndex(step);

  const emailValid = EMAIL_RE.test(email.trim());

  return (
    <SubscriberShell active="checkout">
      <div className="checkout page-enter">
        <header className="checkout-head">
          <div>
            <div className="eyebrow">Secure checkout · {chainInfo?.network ? chainInfo.network : 'Stellar Testnet'}</div>
            <h1 className="checkout-title">Subscribe to <em>{plan.name}</em></h1>
          </div>
          <ol className="checkout-steps" aria-label="Checkout progress">
            {STEP_ORDER.map((item, index) => {
              const state = index < currentIndex ? 'done' : index === currentIndex ? 'active' : 'todo';
              return (
                <li key={item.id} className={`checkout-step checkout-step--${state}`} aria-current={state === 'active' ? 'step' : undefined}>
                  <span className="checkout-step-num mono">{state === 'done' ? <Icon name="check" size={12} strokeWidth={2.4} /> : `0${index + 1}`}</span>
                  <span>{item.label}</span>
                </li>
              );
            })}
          </ol>
        </header>

        {dataWarning && <Callout tone="info" className="checkout-warn">{dataWarning}</Callout>}

        <div className="checkout-grid">
          <div className="checkout-main">
            {step === 'review' && (
              <form className="glass glass--raised checkout-card" onSubmit={onReviewSubmit} noValidate>
                <SectionHead
                  title="Review & authorize"
                  description="Read the terms below. Nothing is signed until you continue and approve in your wallet."
                />

                <div className="checkout-auth" role="group" aria-label="Total authorization">
                  <span className="eyebrow">Total authorization</span>
                  <div className="checkout-auth-figure">
                    <span className="checkout-auth-amount">{formatUsd(total)}</span>
                    <span className="checkout-auth-unit">{currency}</span>
                  </div>
                  <p className="checkout-auth-formula mono">
                    {unlimited
                      ? `${formatUsd(plan.amount)} per cycle × open-ended billing · allowance covers ${formatUsd(plan.amount)} per approval`
                      : `${formatUsd(plan.amount)} × ${plan.cycles} cycles = ${formatUsd(total)}`}
                  </p>
                  <p className="checkout-auth-note">
                    This is the ceiling. The keeper can never pull more than this allowance, at most {unlimited ? 'one charge per cycle until you cancel' : `${plan.cycles} ${plan.cycles === 1 ? 'time' : 'times'}`}, and only at or after each billing date.
                  </p>
                </div>

                <dl className="kv-list kv-grid checkout-terms">
                  <KeyValue label="Plan">{plan.name}</KeyValue>
                  <KeyValue label="Price per cycle" mono>{formatUsd(plan.amount)} {currency}</KeyValue>
                  <KeyValue label="Billing interval">{interval.every}</KeyValue>
                  <KeyValue label="Cycle cap">{unlimited ? 'Open-ended (no cap)' : `${plan.cycles} cycles`}</KeyValue>
                  <KeyValue label="First charge">{unlimited ? 'When the keeper bills after the first interval' : `Earliest ${nextChargeDate(plan.interval)}`}</KeyValue>
                  <KeyValue label="Token">{currency} on Stellar</KeyValue>
                </dl>

                <div className="checkout-signs">
                  <h3 className="checkout-subtitle">What you will sign — two separate transactions</h3>
                  <ol className="checkout-sign-list">
                    <li>
                      <span className="checkout-sign-num mono">01</span>
                      <div>
                        <strong>Create the mandate</strong>
                        <p>Registers the plan, amount, interval and cycle cap on-chain. No USDC moves in this step.</p>
                      </div>
                    </li>
                    <li>
                      <span className="checkout-sign-num mono">02</span>
                      <div>
                        <strong>Approve the {currency} token allowance</strong>
                        <p>Lets the Renew contract pull up to <strong>{formatUsd(total)} {currency}</strong> from your wallet. Each charge is a separate keeper transaction that needs no signature from you.</p>
                      </div>
                    </li>
                  </ol>
                </div>

                <div className="checkout-wallet-row">
                  <div>
                    <span className="eyebrow">Signing wallet</span>
                    <div className="checkout-wallet-line">
                      <AddressChip address={address} head={6} tail={5} />
                      <span className="muted">· {profile?.providerName || 'Wallet'}</span>
                    </div>
                  </div>
                  <GlassButton type="button" size="sm" variant="ghost" icon={<Icon name="repeat" size={14} />} onClick={() => openWalletModal('subscriber')}>
                    Change wallet
                  </GlassButton>
                </div>

                <Field
                  label="Email for receipts"
                  htmlFor="checkout-email"
                  error={emailTouched && (emailError || (!emailValid && email.trim() ? 'Enter a valid email address, like you@example.com.' : undefined)) || undefined}
                  hint="Used to identify your subscription in the merchant's records. No marketing email is sent by Renew."
                >
                  <input
                    id="checkout-email"
                    className="input"
                    type="email"
                    inputMode="email"
                    autoComplete="email"
                    placeholder="you@example.com"
                    value={email}
                    onChange={(event) => { setEmail(event.target.value); setEmailTouched(true); setEmailError(null); }}
                    onBlur={() => setEmailTouched(true)}
                    aria-invalid={Boolean(emailTouched && !emailValid)}
                  />
                </Field>

                <div className="checkout-submit-row">
                  <GlassButton type="submit" variant="primary" size="lg" icon={<Icon name="shield" size={17} />} iconRight={<Icon name="arrowRight" size={16} />}>
                    Approve subscription
                  </GlassButton>
                  <span className="checkout-submit-note"><Icon name="lock" size={13} /> Non-custodial · signed only in your wallet</span>
                </div>
              </form>
            )}

            {step === 'mandate' && (
              <section className="glass glass--raised checkout-card" aria-live="polite">
                <SectionHead
                  title="Step 1 · Create the mandate"
                  description="Your wallet signs the mandate transaction. Renew submits it and waits for Stellar to confirm."
                />
                <div className="checkout-amount-strip">
                  <span className="eyebrow">Mandate</span>
                  <strong>{plan.name}</strong>
                  <span className="mono">{formatUsd(plan.amount)} {currency} {interval.per}{unlimited ? ' · open-ended' : ` · max ${plan.cycles} cycles`}</span>
                </div>
                <TxTimeline
                  phase={mandatePhase}
                  info={mandateInfo}
                  successLabel="Confirm mandate"
                  labels={['Prepare mandate', 'Sign in wallet', 'Submit to Stellar', 'Confirm mandate']}
                />

                {mandatePhase === 'pending' && (
                  <Callout
                    tone="info"
                    title="Mandate submitted — confirmation pending"
                    action={
                      <GlassButton
                        size="sm"
                        loading={checkingMandate}
                        icon={<Icon name="refresh" size={14} />}
                        onClick={() => { const hash = mandateResult?.hash || mandateInfo.hash; if (hash) void checkMandateConfirmation(hash); }}
                      >
                        Check confirmation
                      </GlassButton>
                    }
                  >
                    The transaction was broadcast to Stellar but the network has not confirmed it yet. Your subscription is not active until the mandate is confirmed. You can check again in a few seconds.
                  </Callout>
                )}

                {mandatePhase === 'error' && (
                  <>
                    <Callout tone="error" title="The mandate was not created">
                      {mandateError || 'The transaction could not be completed.'} No funds moved and no subscription was activated.
                      {mandateInfo.hash && <> Transaction: <HashLink hash={mandateInfo.hash} network={chainInfo?.network} /></>}
                    </Callout>
                    <div className="modal-actions-row">
                      <GlassButton variant="primary" icon={<Icon name="refresh" size={15} />} onClick={() => void runMandate(email)}>
                        Try again
                      </GlassButton>
                      <GlassButton variant="ghost" onClick={() => { setStep('review'); setMandatePhase('idle'); setMandateError(null); setMandateInfo({}); mandatePhaseRef.current = 'idle'; }}>
                        Back to review
                      </GlassButton>
                    </div>
                  </>
                )}

                {mandatePhase === 'idle' && (
                  <div className="modal-actions-row">
                    <GlassButton variant="primary" onClick={() => void runMandate(email)}>Continue</GlassButton>
                  </div>
                )}
              </section>
            )}

            {step === 'allowance' && (
              <section className="glass glass--raised checkout-card" aria-live="polite">
                <div className="checkout-done-banner">
                  <StatusPill tone="ok">Mandate confirmed</StatusPill>
                  <span className="muted">Mandate created{mandateResult?.ledger ? ` at ledger ${mandateResult.ledger}` : ''}. One more signature activates billing.</span>
                </div>
                <SectionHead
                  title="Step 2 · Approve the token allowance"
                  description="This is a separate transaction from the mandate. It authorizes the Renew contract to pull USDC from your wallet when a charge is due."
                />

                <div className="checkout-auth checkout-auth--compact" role="group" aria-label="Allowance to approve">
                  <span className="eyebrow">Allowance to approve</span>
                  <div className="checkout-auth-figure">
                    <span className="checkout-auth-amount">{formatUsd(total)}</span>
                    <span className="checkout-auth-unit">{currency}</span>
                  </div>
                  <p className="checkout-auth-note">
                    {unlimited
                      ? `Open-ended plan: this approval covers ${formatUsd(plan.amount)} ${currency} (one cycle). Each confirmed charge consumes part of the allowance; you can revoke whatever remains at any time from your portal.`
                      : `Covers all ${plan.cycles} authorized cycles (${formatUsd(plan.amount)} × ${plan.cycles}). Each confirmed charge reduces the remaining allowance. You can revoke whatever remains at any time from your portal.`}
                  </p>
                </div>

                <div className="checkout-wallet-row">
                  <div>
                    <span className="eyebrow">Signing wallet</span>
                    <div className="checkout-wallet-line">
                      <AddressChip address={address} head={6} tail={5} />
                      <span className="muted">· {profile?.providerName || 'Wallet'}</span>
                    </div>
                  </div>
                  <GlassButton type="button" size="sm" variant="ghost" icon={<Icon name="repeat" size={14} />} onClick={() => openWalletModal('subscriber')}>
                    Change wallet
                  </GlassButton>
                </div>

                {allowPhase === 'idle' && (
                  <>
                    <Callout tone="info" title="Why a second transaction?">
                      The mandate says <em>how</em> you are billed; the allowance says <em>how much</em> the contract may move. Keeping them separate means cancelling a mandate never silently changes your token approval, and revoking an allowance never hides whether your mandate is still active.
                    </Callout>
                    <div className="checkout-submit-row">
                      <GlassButton variant="primary" size="lg" icon={<Icon name="shield" size={17} />} onClick={() => void runAllowance()}>
                        Approve allowance
                      </GlassButton>
                      <span className="checkout-submit-note"><Icon name="lock" size={13} /> Until confirmed, the keeper cannot charge this mandate</span>
                    </div>
                  </>
                )}

                {allowPhase !== 'idle' && (
                  <TxTimeline
                    phase={allowPhase}
                    info={allowInfo}
                    successLabel="Confirm allowance"
                    labels={['Prepare allowance', 'Sign in wallet', 'Submit to Stellar', 'Confirm allowance']}
                  />
                )}

                {allowPhase === 'pending' && (
                  <Callout
                    tone="info"
                    title="Allowance submitted — confirmation pending"
                    action={
                      <GlassButton
                        size="sm"
                        loading={checkingAllow}
                        icon={<Icon name="refresh" size={14} />}
                        onClick={() => { const hash = allowResult?.hash || allowInfo.hash; if (hash) void checkAllowanceConfirmation(hash); }}
                      >
                        Check confirmation
                      </GlassButton>
                    }
                  >
                    The allowance transaction was broadcast. Your subscription is not marked active until Stellar confirms it. If you leave now, you can approve the allowance again from your portal — the mandate already exists.
                  </Callout>
                )}

                {allowPhase === 'error' && (
                  <>
                    <Callout tone="error" title="The allowance was not approved">
                      {allowError || 'The transaction could not be completed.'} The mandate exists{mandateResult?.hash ? <> (<HashLink hash={mandateResult.hash} network={chainInfo?.network} />)</> : null} but the keeper cannot charge it without an allowance.
                      {allowInfo.hash && <> Allowance transaction: <HashLink hash={allowInfo.hash} network={chainInfo?.network} /></>}
                    </Callout>
                    <div className="modal-actions-row">
                      <GlassButton variant="primary" icon={<Icon name="refresh" size={15} />} onClick={() => void runAllowance()}>
                        Try again
                      </GlassButton>
                      {subId && (
                        <GlassButton variant="ghost" onClick={() => navigate(`/portal/${encodeURIComponent(subId)}`)}>
                          Open subscription
                        </GlassButton>
                      )}
                    </div>
                  </>
                )}

                {allowPhase === 'idle' && (
                  <div className="checkout-escape">
                    <GlassButton variant="ghost" size="sm" onClick={() => navigate('/portal')}>
                      I&apos;ll approve later in the portal
                    </GlassButton>
                  </div>
                )}
              </section>
            )}

            {step === 'complete' && receipt && (
              <section className="glass glass--raised checkout-card checkout-receipt" aria-live="polite">
                <div className="checkout-receipt-hero">
                  <div className="checkout-receipt-art" aria-hidden="true"><PaymentSuccessArt /></div>
                  <div>
                    <StatusPill tone="ok">Confirmed on-chain</StatusPill>
                    <h2 className="serif-h checkout-receipt-title">Subscription active</h2>
                    <p className="muted">
                      Your mandate is live and the {currency} allowance is approved. The first charge can happen on or after {nextChargeDate(plan.interval)} — only after Stellar confirms it will it count as collected.
                    </p>
                  </div>
                </div>

                <dl className="kv-list kv-grid">
                  <KeyValue label="Plan">{plan.name}</KeyValue>
                  <KeyValue label="Receipt email">{receipt.email}</KeyValue>
                  <KeyValue label="Amount per cycle" mono>{formatUsd(plan.amount)} {currency}</KeyValue>
                  <KeyValue label="Billing interval">{interval.every}</KeyValue>
                  <KeyValue label="Total authorized" mono>{unlimited ? `${formatUsd(plan.amount)} per approval · open-ended` : formatUsd(total)}</KeyValue>
                  <KeyValue label="Subscription id" mono>{subId || '—'}</KeyValue>
                  <KeyValue label="Mandate transaction" wide>
                    {receipt.mandateHash ? (
                      <span className="checkout-receipt-hash">
                        <HashLink hash={receipt.mandateHash} network={chainInfo?.network} />
                        {receipt.mandateLedger ? <span className="muted mono">ledger {receipt.mandateLedger}</span> : null}
                      </span>
                    ) : <span className="muted">—</span>}
                  </KeyValue>
                  <KeyValue label="Allowance transaction" wide>
                    {receipt.allowanceHash ? (
                      <span className="checkout-receipt-hash">
                        <HashLink hash={receipt.allowanceHash} network={chainInfo?.network} />
                        {receipt.allowanceLedger ? <span className="muted mono">ledger {receipt.allowanceLedger}</span> : null}
                      </span>
                    ) : <span className="muted">—</span>}
                  </KeyValue>
                </dl>

                <Callout tone="info" title="What happens next">
                  The Renew keeper attempts each charge only when it is due, and at most {unlimited ? 'one charge per billing cycle until you cancel' : `${plan.cycles} ${plan.cycles === 1 ? 'time' : 'times'} in total`}. You can cancel the mandate or revoke the remaining allowance at any time from your portal — both are signed by your wallet.
                </Callout>

                <div className="modal-actions-row">
                  <GlassButton variant="primary" icon={<Icon name="repeat" size={16} />} onClick={() => navigate(subId ? `/portal/${encodeURIComponent(subId)}` : '/portal')}>
                    Manage subscription
                  </GlassButton>
                  <GlassButton variant="ghost" icon={<Icon name="link" size={15} />} onClick={() => navigate('/portal')}>
                    All my subscriptions
                  </GlassButton>
                </div>
              </section>
            )}
          </div>

          <aside className="checkout-aside" aria-label="Order summary">
            <section className="glass panel checkout-summary">
              <span className="eyebrow">Order summary</span>
              <h2 className="checkout-summary-name">{plan.name}</h2>
              <div className="checkout-summary-price">
                <span className="plan-hero-amount">{formatUsd(plan.amount)}</span>
                <span className="plan-hero-per">{interval.per} · {currency}</span>
              </div>
              <dl className="kv-list">
                <KeyValue label="Billing">{interval.every}</KeyValue>
                <KeyValue label="Cycle cap">{cycle.unlimited ? 'Open-ended' : `${plan.cycles} cycles`}</KeyValue>
                <KeyValue label="Total authorization" mono><strong>{formatUsd(total)}</strong> {currency}</KeyValue>
                <KeyValue label="Network">{chainInfo?.network || 'Stellar Testnet'}</KeyValue>
              </dl>
              <div className="checkout-summary-art" aria-hidden="true"><RecurringMini /></div>
              <p className="panel-copy panel-copy--small">
                Renew never holds your keys or funds. Charges are pulled by the contract from your approved allowance, and only after you sign the mandate and the allowance.
              </p>
            </section>
          </aside>
        </div>
      </div>
    </SubscriberShell>
  );
}

/* Small decorative local SVG for the summary card. */
function RecurringMini() {
  return (
    <svg viewBox="0 0 320 84" fill="none" aria-hidden="true" focusable="false">
      <defs>
        <pattern id="checkout-mini-dots" width="5" height="5" patternUnits="userSpaceOnUse">
          <circle cx="1" cy="1" r="0.85" fill="currentColor" />
        </pattern>
      </defs>
      <rect x="0" y="0" width="320" height="84" fill="url(#checkout-mini-dots)" opacity="0.35" />
      <path d="M20 58 C 64 58, 70 26, 112 26 S 174 58, 214 58 S 270 36, 300 36" stroke="currentColor" strokeWidth="1.4" />
      {[[20, 58], [112, 26], [214, 58], [300, 36]].map(([cx, cy]) => (
        <rect key={`${cx}-${cy}`} x={cx - 4} y={cy - 4} width="8" height="8" fill="#050505" stroke="currentColor" strokeWidth="1.4" />
      ))}
      <path d="M292 28 L300 36 L292 44" stroke="currentColor" strokeWidth="1.4" />
    </svg>
  );
}
