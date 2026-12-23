import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Icon } from '../brand/icons';

type ToastTone = 'info' | 'success' | 'warn' | 'error';
type ToastItem = { id: number; title: string; detail?: string; tone: ToastTone };
type ToastContextValue = { toast: (input: { title: string; detail?: string; tone?: ToastTone }) => void };

const ToastContext = createContext<ToastContextValue | null>(null);

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used inside ToastProvider');
  return ctx;
}

const TONE_ICON = { info: 'info', success: 'check', warn: 'alert', error: 'alert' } as const;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const timers = useRef(new Map<number, number>());
  const counter = useRef(0);

  useEffect(() => () => {
    timers.current.forEach((timer) => window.clearTimeout(timer));
    timers.current.clear();
  }, []);

  const dismiss = useCallback((id: number) => {
    setItems((prev) => prev.filter((item) => item.id !== id));
    const timer = timers.current.get(id);
    if (timer) { window.clearTimeout(timer); timers.current.delete(id); }
  }, []);

  const toast = useCallback((input: { title: string; detail?: string; tone?: ToastTone }) => {
    counter.current += 1;
    const id = counter.current;
    const item: ToastItem = { id, title: input.title, detail: input.detail, tone: input.tone || 'info' };
    setItems((prev) => [...prev.slice(-3), item]);
    const timer = window.setTimeout(() => dismiss(id), 5600);
    timers.current.set(id, timer);
  }, [dismiss]);

  const value = useMemo(() => ({ toast }), [toast]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="toast-region" aria-live="polite" aria-atomic="false">
        {items.map((item) => (
          <div key={item.id} className={`toast toast--${item.tone}`} role="status">
            <span className="toast-icon" aria-hidden="true"><Icon name={TONE_ICON[item.tone]} size={16} /></span>
            <div className="toast-text">
              <strong>{item.title}</strong>
              {item.detail && <span>{item.detail}</span>}
            </div>
            <button type="button" className="icon-btn toast-close" onClick={() => dismiss(item.id)} aria-label="Dismiss notification">
              <Icon name="close" size={14} />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
