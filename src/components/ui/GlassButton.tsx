import type { ComponentPropsWithRef, ReactNode } from 'react';
import { LoadingOrbit } from '../brand/illustrations';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'quiet';
export type ButtonSize = 'sm' | 'md' | 'lg';

export function buttonClass(opts: { variant?: ButtonVariant; size?: ButtonSize; block?: boolean; className?: string } = {}): string {
  const { variant = 'secondary', size = 'md', block, className } = opts;
  return ['btn', `btn--${variant}`, `btn--${size}`, block ? 'btn--block' : '', className || ''].filter(Boolean).join(' ');
}

type Props = ComponentPropsWithRef<'button'> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  loading?: boolean;
  icon?: ReactNode;
  iconRight?: ReactNode;
  block?: boolean;
};

export function GlassButton({
  variant = 'secondary',
  size = 'md',
  loading = false,
  icon,
  iconRight,
  block = false,
  className,
  children,
  disabled,
  type = 'button',
  ...rest
}: Props) {
  return (
    <button
      type={type}
      className={buttonClass({ variant, size, block, className: `${loading ? 'is-loading' : ''} ${className || ''}` })}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      {loading ? <LoadingOrbit size={size === 'sm' ? 15 : 17} className="btn-orbit" /> : icon ? <span className="btn-icon">{icon}</span> : null}
      {children !== undefined && children !== null && <span className="btn-label">{children}</span>}
      {iconRight && !loading ? <span className="btn-icon btn-icon--right">{iconRight}</span> : null}
    </button>
  );
}
