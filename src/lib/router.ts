import { useEffect, useState } from 'react';
import type { Route } from '../types';

export function navigate(path: string, opts: { replace?: boolean } = {}) {
  const target = hrefFor(path);
  if (`${window.location.pathname}${window.location.search}${window.location.hash}` === target) return;
  window.history[opts.replace ? 'replaceState' : 'pushState'](null, '', target);
  window.dispatchEvent(new PopStateEvent('popstate'));
}

export function hrefFor(path: string): string {
  return path.startsWith('/') ? path : `/${path}`;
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

function read(): { path: string; search: string } {
  if (typeof window === 'undefined') return { path: '/', search: '' };
  return { path: window.location.pathname, search: window.location.search };
}

export function useRoute(): Route {
  const [route, setRoute] = useState<Route>(() => {
    const loc = read();
    return parseRoute(loc.path, loc.search);
  });
  useEffect(() => {
    const sync = () => {
      const loc = read();
      setRoute(parseRoute(loc.path, loc.search));
    };
    const click = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      const anchor = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>('a[href]') : null;
      if (!anchor || anchor.hasAttribute('download') || (anchor.target && anchor.target !== '_self') || anchor.getAttribute('href')?.startsWith('#')) return;
      const url = new URL(anchor.href);
      if (url.origin !== window.location.origin || !/^\/(?:$|(?:overview|plans|subscribers|collections|activity|settings|wallet|checkout|portal)(?:\/|$))/.test(url.pathname)) return;
      event.preventDefault();
      navigate(`${url.pathname}${url.search}${url.hash}`);
    };
    document.addEventListener('click', click);
    window.addEventListener('popstate', sync);
    sync();
    return () => { document.removeEventListener('click', click); window.removeEventListener('popstate', sync); };
  }, []);
  return route;
}
