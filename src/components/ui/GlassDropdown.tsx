import { useEffect, useId, useRef, useState } from 'react';
import type { ReactNode } from 'react';

type Props = {
  trigger: (args: { open: boolean; toggle: () => void; id: string }) => ReactNode;
  children: (close: () => void) => ReactNode;
  align?: 'left' | 'right';
  className?: string;
  menuClassName?: string;
  width?: number | string;
};

export function GlassDropdown({ trigger, children, align = 'right', className, menuClassName, width }: Props) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return undefined;
    const onPointer = (event: PointerEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        const triggerEl = wrapRef.current?.querySelector<HTMLElement>('[aria-controls]');
        triggerEl?.focus();
      }
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const close = () => setOpen(false);
  const toggle = () => setOpen((value) => !value);

  return (
    <div className={`dropdown${className ? ` ${className}` : ''}`} ref={wrapRef}>
      {trigger({ open, toggle, id })}
      {open && (
        <div
          id={id}
          className={`dropdown-menu glass glass--raised dropdown-menu--${align}${menuClassName ? ` ${menuClassName}` : ''}`}
          style={width !== undefined ? { width } : undefined}
        >
          {children(close)}
        </div>
      )}
    </div>
  );
}
