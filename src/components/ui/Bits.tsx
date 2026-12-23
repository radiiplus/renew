import { useEffect, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent, MouseEvent as ReactMouseEvent, ReactNode } from 'react';
import { Icon } from '../brand/icons';
import { copyText } from '../../lib/clipboard';
import { explorerAccount, explorerTx, initials, isFullHash, shortAddress, shortHash, truncate } from '../../lib/format';
import { GlassButton } from './GlassButton';

/* ------------------------------------------------------------------ */
/*  Field                                                              */
/* ------------------------------------------------------------------ */
export function Field({
  label,
  htmlFor,
  hint,
  error,
  optional,
  children,
  className,
}: {
  label: ReactNode;
  htmlFor?: string;
  hint?: ReactNode;
  error?: ReactNode;
  optional?: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={`field${error ? ' field--error' : ''}${className ? ` ${className}` : ''}`}>
      <label className="field-label" htmlFor={htmlFor}>
        <span>{label}</span>
        {optional && <span className="field-optional">Optional</span>}
      </label>
      {children}
      {error ? (
        <p className="field-msg field-msg--error" role="alert">{error}</p>
      ) : hint ? (
        <p className="field-msg">{hint}</p>
      ) : null}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Copy                                                               */
/* ------------------------------------------------------------------ */
export function CopyButton({
  text,
  label,
  copiedLabel = 'Copied',
  showLabel = false,
  className,
  onCopied,
}: {
  text: string;
  label?: string;
  copiedLabel?: string;
  showLabel?: boolean;
  className?: string;
  onCopied?: () => void;
}) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<number | null>(null);
  useEffect(() => () => { if (timer.current) window.clearTimeout(timer.current); }, []);
  const onClick = async (event: ReactMouseEvent) => {
    event.stopPropagation();
    const ok = await copyText(text);
    if (!ok) return;
    setCopied(true);
    onCopied?.();
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setCopied(false), 1600);
  };
  const accessibleLabel = label || 'Copy';
  return (
    <GlassButton
      variant="ghost"
      size="sm"
      className={`copy-btn${copied ? ' is-copied' : ''}${className ? ` ${className}` : ''}`}
      icon={<Icon name={copied ? 'check' : 'copy'} size={14} />}
      onClick={onClick}
      aria-label={copied ? copiedLabel : accessibleLabel}
      title={copied ? copiedLabel : accessibleLabel}
    >
      {showLabel ? (copied ? copiedLabel : label) : undefined}
    </GlassButton>
  );
}

/* ------------------------------------------------------------------ */
/*  Address + hash displays                                            */
/* ------------------------------------------------------------------ */
export function AddressChip({
  address,
  head = 5,
  tail = 4,
  copy = true,
  network,
  linkAccount = false,
  className,
}: {
  address?: string | null;
  head?: number;
  tail?: number;
  copy?: boolean;
  network?: string;
  linkAccount?: boolean;
  className?: string;
}) {
  if (!address) return <span className="muted">—</span>;
  return (
    <span className={`addr-chip${className ? ` ${className}` : ''}`}>
      <span className="mono addr-text" title={address}>{shortAddress(address, head, tail)}</span>
      {linkAccount && (
        <a className="icon-link" href={explorerAccount(address, network)} target="_blank" rel="noreferrer" aria-label="View account on Stellar Expert" title="View account on Stellar Expert">
          <Icon name="external" size={13} />
        </a>
      )}
      {copy && <CopyButton text={address} label="Copy address" />}
    </span>
  );
}

export function HashLink({
  hash,
  network,
  showCopy = true,
  prefixLength = 10,
  className,
}: {
  hash?: string;
  network?: string;
  showCopy?: boolean;
  prefixLength?: number;
  className?: string;
}) {
  if (!hash) return <span className="muted">—</span>;
  const full = isFullHash(hash);
  if (!full) {
    return <span className={`mono hash-offchain${className ? ` ${className}` : ''}`} title={hash}>{truncate(hash, Math.max(prefixLength + 6, 18))}</span>;
  }
  return (
    <span className={`hash-chip${className ? ` ${className}` : ''}`}>
      <a className="mono hash-link" href={explorerTx(hash, network)} target="_blank" rel="noreferrer" title={`${hash} — open in Stellar Expert`}>
        {hash.length > prefixLength + 8 ? `${hash.slice(0, prefixLength)}…${hash.slice(-6)}` : shortHash(hash)}
        <Icon name="external" size={12} />
      </a>
      {showCopy && <CopyButton text={hash} label="Copy transaction hash" />}
    </span>
  );
}

/* ------------------------------------------------------------------ */
/*  Key / value                                                        */
/* ------------------------------------------------------------------ */
export function KeyValue({ label, children, mono, wide, className }: { label: ReactNode; children: ReactNode; mono?: boolean; wide?: boolean; className?: string }) {
  return (
    <div className={`kv${wide ? ' kv--wide' : ''}${className ? ` ${className}` : ''}`}>
      <dt>{label}</dt>
      <dd className={mono ? 'mono' : undefined}>{children}</dd>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Avatar                                                             */
/* ------------------------------------------------------------------ */
export function Avatar({ name, size = 'md', className }: { name: string; size?: 'xs' | 'sm' | 'md' | 'lg'; className?: string }) {
  return (
    <span className={`avatar avatar--${size}${className ? ` ${className}` : ''}`} aria-hidden="true">
      <span>{initials(name || 'Renew')}</span>
    </span>
  );
}

/* ------------------------------------------------------------------ */
/*  Progress                                                           */
/* ------------------------------------------------------------------ */
export function ProgressBar({ value, label, tone = 'default' }: { value: number; label?: string; tone?: 'default' | 'ok' | 'warn' }) {
  const clamped = Math.max(0, Math.min(100, Number.isFinite(value) ? value : 0));
  return (
    <div className={`progress progress--${tone}`} role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={clamped} aria-label={label || 'Progress'}>
      <span style={{ width: `${clamped}%` }} />
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Tabs                                                               */
/* ------------------------------------------------------------------ */
export type TabItem = { id: string; label: string; count?: number };

export function Tabs({ tabs, active, onChange, ariaLabel, className }: { tabs: TabItem[]; active: string; onChange: (id: string) => void; ariaLabel: string; className?: string }) {
  const refs = useRef<Array<HTMLButtonElement | null>>([]);
  const onKeyDown = (event: ReactKeyboardEvent, index: number) => {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft' && event.key !== 'Home' && event.key !== 'End') return;
    event.preventDefault();
    let next = index;
    if (event.key === 'ArrowRight') next = (index + 1) % tabs.length;
    if (event.key === 'ArrowLeft') next = (index - 1 + tabs.length) % tabs.length;
    if (event.key === 'Home') next = 0;
    if (event.key === 'End') next = tabs.length - 1;
    onChange(tabs[next].id);
    refs.current[next]?.focus();
  };
  return (
    <div className={`tabs${className ? ` ${className}` : ''}`} role="tablist" aria-label={ariaLabel}>
      {tabs.map((tab, index) => {
        const selected = tab.id === active;
        return (
          <button
            key={tab.id}
            ref={(node) => { refs.current[index] = node; }}
            type="button"
            role="tab"
            id={`tab-${tab.id}`}
            aria-selected={selected}
            aria-controls={`panel-${tab.id}`}
            tabIndex={selected ? 0 : -1}
            className={`tab${selected ? ' is-active' : ''}`}
            onClick={() => onChange(tab.id)}
            onKeyDown={(event) => onKeyDown(event, index)}
          >
            <span>{tab.label}</span>
            {tab.count !== undefined && <span className="tab-count">{tab.count}</span>}
          </button>
        );
      })}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Filter chips                                                       */
/* ------------------------------------------------------------------ */
export function FilterChips<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  className,
}: {
  options: { value: T; label: string; count?: number }[];
  value: T;
  onChange: (value: T) => void;
  ariaLabel: string;
  className?: string;
}) {
  return (
    <div className={`chips${className ? ` ${className}` : ''}`} role="group" aria-label={ariaLabel}>
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            className={`chip${active ? ' is-active' : ''}`}
            aria-pressed={active}
            onClick={() => onChange(option.value)}
          >
            {option.label}
            {option.count !== undefined && <span className="chip-count">{option.count}</span>}
          </button>
        );
      })}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Headings                                                           */
/* ------------------------------------------------------------------ */
export function PageHeading({
  eyebrow,
  title,
  description,
  actions,
  className,
}: {
  eyebrow?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <header className={`page-head${className ? ` ${className}` : ''}`}>
      <div className="page-head-text">
        {eyebrow && <div className="eyebrow">{eyebrow}</div>}
        <h1 className="page-title">{title}</h1>
        {description && <p className="page-desc">{description}</p>}
      </div>
      {actions && <div className="page-head-actions">{actions}</div>}
    </header>
  );
}

export function SectionHead({ title, description, action, className }: { title: ReactNode; description?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={`section-head${className ? ` ${className}` : ''}`}>
      <div>
        <h2 className="section-title">{title}</h2>
        {description && <p className="section-desc">{description}</p>}
      </div>
      {action && <div className="section-action">{action}</div>}
    </div>
  );
}
