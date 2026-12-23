import test from 'node:test';
import assert from 'node:assert/strict';
import { hrefFor, parseRoute } from '../src/lib/router';
import { checkoutLink } from '../src/lib/clipboard';

test('clean paths select dashboard and subscriber routes', () => {
  assert.deepEqual(parseRoute('/collections'), { name: 'collections' });
  assert.deepEqual(parseRoute('/settings', '?tab=wallet'), { name: 'settings', tab: 'wallet' });
  assert.deepEqual(parseRoute('/checkout/plan%20one'), { name: 'checkout', planId: 'plan one' });
  assert.deepEqual(parseRoute('/portal/mandate%2012'), { name: 'portal-sub', id: 'mandate 12' });
  assert.deepEqual(parseRoute('/activity/tx%2F123'), { name: 'activity', id: 'tx/123' });
});

test('navigation links keep queries and use absolute app paths', () => {
  assert.equal(hrefFor('collections'), '/collections');
  assert.equal(hrefFor('/settings?tab=wallet'), '/settings?tab=wallet');
});

test('checkout links do not inherit the current dashboard path', () => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { location: { origin: 'https://renew.example', pathname: '/plans/existing' } },
  });
  try {
    assert.equal(checkoutLink('plan one'), 'https://renew.example/checkout/plan%20one');
  } finally {
    if (previous) Object.defineProperty(globalThis, 'window', previous);
    else Reflect.deleteProperty(globalThis, 'window');
  }
});
