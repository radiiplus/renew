import type { ReactNode } from 'react';
import { Icon } from '../brand/icons';
import type { IconName } from '../brand/icons';
import { EmptyStateArt, LoadingOrbit } from '../brand/illustrations';

export type PillTone = 'ok' | 'warn' | 'bad' | 'neutral' | 'muted';

export function Spinner({ size = 20, className }: { size?: number; className?: string }) {
  return (
    <span className={`spinner${className ? ` ${className}` : ''}`} role="status" aria-label="Loading">
      <LoadingOrbit size={size} />
    </span>
  );
}

export function StatusPill({ tone = 'neutral', children, dot = true, className }: { tone?: PillTone; children: ReactNode; dot?: boolean; className?: string }) {
  return (
    <span className={`pill pill--${tone}${className ? ` ${className}` : ''}`}>
      {dot && <i className="pill-dot" aria-hidden="true" />}
      {children}
    </span>
  );
}

export function subTone(state?: string): PillTone {
  switch ((state || '').toLowerCase()) {
    case 'active': return 'ok';
    case 'pending': return 'warn';
    case 'cancelled':
    case 'canceled': return 'muted';
    default: return 'neutral';
  }
}

export function planTone(status?: string): PillTone {
  switch ((status || '').toLowerCase()) {
    case 'active': return 'ok';
    case 'archived': return 'muted';
    default: return 'neutral';
  }
}

const CALLOUT_ICON: Record<string, IconName> = {
  info: 'info',
  warn: 'alert',
  error: 'alert',
  success: 'check',
  neutral: 'info',
};

export function Callout({
  tone = 'info',
  title,
  children,
  icon,
  action,
  className,
}: {
  tone?: 'info' | 'warn' | 'error' | 'success' | 'neutral';
  title?: ReactNode;
  children?: ReactNode;
  icon?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div className={`callout callout--${tone}${className ? ` ${className}` : ''}`} role={tone === 'error' ? 'alert' : undefined}>
      <span className="callout-icon" aria-hidden="true">{icon || <Icon name={CALLOUT_ICON[tone] || 'info'} size={17} />}</span>
      <div className="callout-body">
        {title && <strong className="callout-title">{title}</strong>}
        {children && <div className="callout-text">{children}</div>}
      </div>
      {action && <div className="callout-action">{action}</div>}
    </div>
  );
}

export function EmptyState({
  illustration,
  title,
  description,
  action,
  compact = false,
  className,
}: {
  illustration?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  compact?: boolean;
  className?: string;
}) {
  return (
    <div className={`empty${compact ? ' empty--compact' : ''}${className ? ` ${className}` : ''}`}>
      <div className="empty-art" aria-hidden="true">{illustration || <EmptyStateArt />}</div>
      <h3 className="empty-title">{title}</h3>
      {description && <p className="empty-desc">{description}</p>}
      {action && <div className="empty-action">{action}</div>}
    </div>
  );
}

export function SkeletonBlock({ lines = 3, className }: { lines?: number; className?: string }) {
  return (
    <div className={`skeleton${className ? ` ${className}` : ''}`} aria-hidden="true">
      {Array.from({ length: lines }).map((_, index) => (
        <span key={index} className="skeleton-line" style={{ width: `${[92, 74, 58, 84, 66][index % 5]}%` }} />
      ))}
    </div>
  );
}

export function LoadingState({ label = 'Loading…', rows = 3, className }: { label?: string; rows?: number; className?: string }) {
  return (
    <div className={`loading-state${className ? ` ${className}` : ''}`} role="status" aria-live="polite">
      <div className="loading-state-head">
        <Spinner size={22} />
        <span>{label}</span>
      </div>
      <SkeletonBlock lines={rows} />
    </div>
  );
}
