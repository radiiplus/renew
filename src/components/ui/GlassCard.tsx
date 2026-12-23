import type { ComponentPropsWithoutRef, ElementType, ReactNode } from 'react';

type GlassCardProps<T extends ElementType> = {
  as?: T;
  tone?: 'default' | 'raised' | 'quiet' | 'outline' | 'dither';
  flat?: boolean;
  interactive?: boolean;
  padded?: boolean;
  className?: string;
  children?: ReactNode;
};

export function GlassCard<T extends ElementType = 'section'>({
  as,
  tone = 'default',
  flat = false,
  interactive = false,
  padded = true,
  className,
  children,
  ...rest
}: GlassCardProps<T> & Omit<ComponentPropsWithoutRef<T>, keyof GlassCardProps<T>>) {
  const Tag = (as || 'section') as ElementType;
  const classes = [
    'glass',
    tone !== 'default' ? `glass--${tone}` : '',
    flat ? 'glass--flat' : '',
    interactive ? 'glass--interactive' : '',
    padded ? 'glass--padded' : 'glass--flush',
    className || '',
  ].filter(Boolean).join(' ');
  return (
    <Tag className={classes} {...rest}>
      {children}
    </Tag>
  );
}
