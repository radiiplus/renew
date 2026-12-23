import type { ReactNode } from 'react';
import { Icon } from '../brand/icons';
import { LoadingOrbit } from '../brand/illustrations';

export type StepState = 'pending' | 'active' | 'done' | 'error' | 'pending-confirm';
export type TimelineStep = { key: string; label: string; detail?: ReactNode; state: StepState };

export function ProgressTimeline({ steps, className }: { steps: TimelineStep[]; className?: string }) {
  return (
    <ol className={`timeline${className ? ` ${className}` : ''}`}>
      {steps.map((step) => (
        <li
          key={step.key}
          className={`tl-step tl-step--${step.state}`}
          aria-current={step.state === 'active' ? 'step' : undefined}
        >
          <span className="tl-marker" aria-hidden="true">
            {step.state === 'done' ? <Icon name="check" size={13} strokeWidth={2.4} /> : null}
            {step.state === 'error' ? <Icon name="close" size={13} strokeWidth={2.4} /> : null}
            {step.state === 'active' ? <LoadingOrbit size={16} /> : null}
            {step.state === 'pending-confirm' ? <Icon name="clock" size={13} /> : null}
            {step.state === 'pending' ? <span className="tl-num" aria-hidden="true" /> : null}
          </span>
          <div className="tl-body">
            <span className="tl-label">{step.label}</span>
            {step.detail && <div className="tl-detail">{step.detail}</div>}
          </div>
        </li>
      ))}
    </ol>
  );
}

export type Phase = 'idle' | 'preparing' | 'signing' | 'submitting' | 'confirming' | 'confirmed' | 'pending' | 'error';
export type PhaseInfo = { hash?: string; ledger?: number; error?: string; errorAt?: number };

/** Four-step timeline shared by plan deployment, checkout, cancellation and
 * allowance flows. Step 4 uses `successLabel` so each flow can name the
 * confirmed outcome precisely. */
export function TxTimeline({
  phase,
  info,
  successLabel = 'Confirm on-chain',
  labels = ['Prepare transaction', 'Sign in wallet', 'Submit to Stellar', 'Confirm on-chain'],
}: {
  phase: Phase;
  info?: PhaseInfo;
  successLabel?: string;
  labels?: [string, string, string, string];
}) {
  const order: Phase[] = ['preparing', 'signing', 'submitting', 'confirming'];
  const stepLabels: [string, string, string, string] = [labels[0], labels[1], labels[2], successLabel];
  const currentIndex = phase === 'idle' ? -1 : order.indexOf(phase);
  const failAt = info?.errorAt ?? 3;

  const steps: TimelineStep[] = stepLabels.map((label, index) => {
    let state: StepState = 'pending';
    if (phase === 'error') state = index < failAt ? 'done' : index === failAt ? 'error' : 'pending';
    else if (phase === 'confirmed') state = 'done';
    else if (phase === 'pending') state = index < 3 ? 'done' : 'pending-confirm';
    else if (currentIndex >= 0) state = index < currentIndex ? 'done' : index === currentIndex ? 'active' : 'pending';

    let detail: ReactNode;
    if (index === 1 && state !== 'pending') detail = 'Your wallet signs — Renew never holds keys.';
    if (index === 2 && (state === 'active' || state === 'done')) detail = info?.hash ? <span className="mono">{info.hash.slice(0, 12)}…</span> : 'Broadcasting signed XDR';
    if (index === 3 && state === 'done' && info?.ledger) detail = <span className="mono">Ledger {info.ledger}</span>;
    if (index === 3 && state === 'pending-confirm') detail = 'Submitted. Waiting for ledger confirmation.';
    return { key: label, label, detail, state };
  });

  return <ProgressTimeline steps={steps} />;
}
