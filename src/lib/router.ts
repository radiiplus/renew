import { useEffect, useState } from 'react';
import type { Route } from '../types';

/** Renew uses hash based routing so deep links (checkout links, receipts,
 * subscriber portal) work on any static host without server rewrites. */
export function getHashPath(): string {
  if (typeof window === 'undefined') return '/';
  const hash = window.location.hash || '';
  if (hash.startsWith('#/')) return hash.slice(1).split('?')[0] || '/';
  return '/';
}

export function navigate(path: string, opts: { replace?: boolean } = {}) {
  const clean = path.startsWith('/') ? path : `/${path}`;
  const target = `#${clean}`;
  if (window.location.hash === target) return;
  if (opts.replace) {
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}${target}`);
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  } else {
    window.location.hash = clean;
  }
}

export function hrefFor(path: string): string {
  return `#${path.startsWith('/') ? path : `/${path}`}`;
}

function decode(segment: string): string {
  try { return decodeURIComponent(segment); } catch { return segment; }
}

export function parseRoute(path: string, search = ''): Route {
  const segments = path.replace(/^\/+|\/+$/g, '').split('/').filter(Boolean).map(decode);
  const [head, second] = segments;
  if (!head) {
    // Backwards compatible checkout link: /?checkout=plan-id
    const legacy = new URLSearchParams(search).get('checkout');
    if (legacy) return { name: 'checkout', planId: legacy };
    return { name: 'overview' };
  }
  switch (head) {
    case 'plans': return second ? { name: 'plan', id: second } : { name: 'plans' };
    case 'subscribers': return second ? { name: 'subscriber', id: second } : { name: 'subscribers' };
    case 'collections': return { name: 'collections' };
    case 'activity': return { name: 'activity', id: second };
    case 'settings': return { name: 'settings', tab: new URLSearchParams(search).get('tab') || undefined };
    case 'wallet': return { name: 'wallet' };
    case 'checkout': return { name: 'checkout', planId: second || new URLSearchParams(search).get('plan') || '' };
    case 'portal': return second ? { name: 'portal-sub', id: second } : { name: 'portal' };
    case 'overview': return { name: 'overview' };
    default: return { name: 'overview' };
  }
}

export function routeKey(route: Route): string {
  switch (route.name) {
    case 'plan': return `plan:${route.id}`;
    case 'subscriber': return `subscriber:${route.id}`;
    case 'activity': return `activity:${route.id || ''}`;
    case 'checkout': return `checkout:${route.planId}`;
    case 'portal-sub': return `portal:${route.id}`;
    case 'settings': return `settings:${route.tab || ''}`;
    default: return route.name;
  }
}

export function routeTitle(route: Route): string {
  switch (route.name) {
    case 'overview': return 'Overview';
    case 'plans': return 'Plans';
    case 'plan': return 'Plan detail';
    case 'subscribers': return 'Subscribers';
    case 'subscriber': return 'Subscriber';
    case 'collections': return 'Collection queue';
    case 'activity': return 'Activity';
    case 'settings':
    case 'wallet': return 'Settings';
    case 'checkout': return 'Checkout';
    case 'portal':
    case 'portal-sub': return 'Subscriptions';
  }
}

/** Reads the current path plus query string from the hash (`#/settings?tab=wallet`).
 * Falls back to the real search string for legacy links. */
export function readHashLocation(): { path: string; search: string } {
  if (typeof window === 'undefined') return { path: '/', search: '' };
  const raw = window.location.hash.startsWith('#/') ? window.location.hash.slice(1) : '';
  const [path, query] = raw.split('?');
  return { path: path || '/', search: query ? `?${query}` : window.location.search };
}

export function useRoute(): Route {
  const [route, setRoute] = useState<Route>(() => {
    const loc = readHashLocation();
    return parseRoute(loc.path, loc.search);
  });
  useEffect(() => {
    const sync = () => {
      // Normalise legacy ?checkout=<id> links into hash routes.
      const legacy = new URLSearchParams(window.location.search).get('checkout');
      if (legacy && !window.location.hash.startsWith('#/checkout')) {
        window.history.replaceState(null, '', `${window.location.pathname}#/checkout/${encodeURIComponent(legacy)}`);
      }
      const loc = readHashLocation();
      setRoute(parseRoute(loc.path, loc.search));
    };
    window.addEventListener('hashchange', sync);
    window.addEventListener('popstate', sync);
    sync();
    return () => { window.removeEventListener('hashchange', sync); window.removeEventListener('popstate', sync); };
  }, []);
  return route;
}
