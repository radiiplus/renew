import { StellarWalletsKit } from '@creit.tech/stellar-wallets-kit/sdk';
import { defaultModules } from '@creit.tech/stellar-wallets-kit/modules/utils';
import { Networks } from '@creit.tech/stellar-wallets-kit/types';
import type { ISupportedWallet } from '@creit.tech/stellar-wallets-kit/types';
import { getAddress as getVarialAddress, requestAccess as requestVarialAccess } from '@stellar/varial-sdk';

export type WalletGlyph = 'varial' | 'xbull' | 'albedo' | 'lobstr' | 'rabet' | 'passkey' | 'generic';

/** Maps any provider id (session profile or API provider list) to its monochrome glyph. */
export function walletGlyphFor(providerId?: string): WalletGlyph {
  switch (providerId) {
    case 'varial':
    case 'freighter':
      return 'varial';
    case 'xbull':
      return 'xbull';
    case 'albedo':
      return 'albedo';
    case 'lobstr':
      return 'lobstr';
    case 'rabet':
      return 'rabet';
    case 'ghostsig':
    case 'passkey':
      return 'passkey';
    default:
      return 'generic';
  }
}

export type WalletOption = {
  id: string;
  name: string;
  tagline: string;
  kind: 'extension' | 'web' | 'mobile' | 'passkey' | 'other';
  available: boolean;
  url: string;
  group: 'primary' | 'more';
  glyph: WalletGlyph;
};

const PRIMARY: Record<string, { order: number; name: string; tagline: string; kind: WalletOption['kind']; glyph: WalletGlyph }> = {
  varial: { order: 1, name: 'Freighter / Varial', tagline: 'Browser extension · Freighter API', kind: 'extension', glyph: 'varial' },
  xbull: { order: 2, name: 'xBull', tagline: 'Browser extension', kind: 'extension', glyph: 'xbull' },
  albedo: { order: 3, name: 'Albedo', tagline: 'Web wallet · no extension', kind: 'web', glyph: 'albedo' },
  lobstr: { order: 4, name: 'LOBSTR', tagline: 'Browser extension', kind: 'extension', glyph: 'lobstr' },
  rabet: { order: 5, name: 'Rabet', tagline: 'Browser extension', kind: 'extension', glyph: 'rabet' },
  ghostsig: { order: 6, name: 'Passkey wallet', tagline: 'GHOSTSIG · device passkey · opens popup', kind: 'passkey', glyph: 'passkey' },
};

let initPromise: Promise<void> | null = null;

async function initKit() {
  const modules = defaultModules();
  StellarWalletsKit.init({ modules, network: Networks.TESTNET });
}

export function ensureWalletKit(): Promise<void> {
  if (!initPromise) initPromise = initKit().catch((error) => { initPromise = null; throw error; });
  return initPromise;
}

export function passkeySupport(): { supported: boolean; reasons: string[] } {
  if (typeof window === 'undefined') return { supported: false, reasons: ['Not running in a browser'] };
  const reasons: string[] = [];
  const local = ['localhost', '127.0.0.1'].includes(window.location.hostname);
  if (!window.isSecureContext && !local) reasons.push('Passkeys require a secure HTTPS page');
  if (typeof window.PublicKeyCredential === 'undefined') reasons.push('This browser does not expose WebAuthn passkeys');
  if (typeof window.open !== 'function') reasons.push('Popups are unavailable in this browser');
  return { supported: reasons.length === 0, reasons };
}

function kindFromKit(type: string): WalletOption['kind'] {
  if (/bridge|mobile/i.test(type)) return 'mobile';
  if (/hardware|air/i.test(type)) return 'other';
  return 'extension';
}

export function buildWalletOptions(supported: ISupportedWallet[]): WalletOption[] {
  const options: WalletOption[] = [];
  const seen = new Set<string>();
  for (const wallet of supported) {
    const meta = PRIMARY[wallet.id];
    const isPasskey = wallet.id === 'ghostsig';
    const passkey = isPasskey ? passkeySupport() : null;
    seen.add(wallet.id);
    options.push({
      id: wallet.id,
      name: meta?.name || wallet.name || wallet.id,
      tagline: meta?.tagline || (/web/i.test(wallet.type) ? 'Web wallet' : kindFromKit(wallet.type) === 'mobile' ? 'Mobile wallet' : 'Wallets Kit provider'),
      kind: meta?.kind || kindFromKit(wallet.type),
      // Varial reports false until this site has been authorized. Keep the
      // provider actionable so requestAccess can open the extension approval.
      available: passkey ? passkey.supported : wallet.id === 'varial' ? true : wallet.isAvailable,
      url: wallet.url || '',
      group: meta ? 'primary' : 'more',
      glyph: meta?.glyph || 'generic',
    });
  }
  // Providers unavailable in the current browser remain visible with their install guidance.
  for (const [id, meta] of Object.entries(PRIMARY)) {
    if (seen.has(id)) continue;
    const configured = true;
    options.push({
      id, name: meta.name, kind: meta.kind, glyph: meta.glyph, group: 'primary', url: '',
      tagline: meta.tagline,
      available: false,
    });
  }
  const rank = (option: WalletOption) => (option.group === 'primary' ? (PRIMARY[option.id]?.order ?? 9) : 100);
  return options.sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
}

let optionsCache: { at: number; options: WalletOption[] } | null = null;
const CACHE_MS = 15_000;

export async function loadWalletOptions(force = false): Promise<WalletOption[]> {
  if (!force && optionsCache && Date.now() - optionsCache.at < CACHE_MS) return optionsCache.options;
  try {
    await ensureWalletKit();
    const supported = await StellarWalletsKit.refreshSupportedWallets();
    const options = buildWalletOptions(supported || []);
    optionsCache = { at: Date.now(), options };
    return options;
  } catch (error) {
    console.warn('Unable to enumerate wallets', error);
    const fallback = buildWalletOptions([]);
    return fallback;
  }
}

export async function connectWalletKit(kitId: string): Promise<string> {
  await ensureWalletKit();
  if (kitId === 'varial') {
    const access = await requestVarialAccess();
    if (access.error) throw new Error(access.error.message || 'Varial access was not granted.');
    const address = access.address || (await getVarialAddress()).address;
    if (!address) throw new Error('Varial did not return a wallet address.');
    StellarWalletsKit.setWallet('varial');
    return address;
  }
  const option = (await loadWalletOptions()).find((item) => item.id === kitId);
  if (option && !option.available) {
    if (kitId === 'ghostsig') {
      const support = passkeySupport();
      throw new Error(support.supported ? 'Passkey wallet is not available right now.' : `Passkeys are unavailable: ${support.reasons.join('; ')}.`);
    }
    if (option.url) throw new Error(`${option.name} is not available in this browser. Install it or open its web wallet, then try again.`);
    throw new Error(`${option.name} is not configured.`);
  }
  StellarWalletsKit.setWallet(kitId);
  const result = await StellarWalletsKit.fetchAddress();
  if (!result?.address) throw new Error('No wallet address was returned.');
  return result.address;
}

export async function signXdrWithKit(xdr: string, address?: string): Promise<string> {
  await ensureWalletKit();
  const result = await StellarWalletsKit.signTransaction(xdr, { networkPassphrase: Networks.TESTNET, ...(address ? { address } : {}) });
  if (!result?.signedTxXdr) throw new Error('Wallet did not return a signed transaction.');
  return result.signedTxXdr;
}

export async function signMessageWithKit(message: string, address: string): Promise<string> {
  await ensureWalletKit();
  const result = await StellarWalletsKit.signMessage(message, { address });
  if (!result?.signedMessage) throw new Error('Wallet did not return a signature.');
  return result.signedMessage;
}

export async function disconnectWalletKit(): Promise<void> {
  try { await StellarWalletsKit.disconnect(); } catch { /* some extensions have no disconnect hook */ }
  optionsCache = null;
}

export function walletErrorMessage(error: unknown, fallback = 'Wallet request failed'): string {
  const anyError = error as { message?: string; msg?: string; code?: number | string } | string | null;
  const raw = typeof anyError === 'string' ? anyError : anyError?.message || anyError?.msg || '';
  if (!raw) return fallback;
  if (/closed the modal|user (closed|declined|rejected|cancel)|rejected by (the )?user|declined by (the )?user|request (was )?(rejected|cancelled|canceled)|denied by user|user denied/i.test(raw)) return 'Request cancelled in wallet.';
  if (/not (installed|connected|available|detected)|extension/i.test(raw) && /not/i.test(raw)) return raw;
  if (/popup/i.test(raw) && /(blocked|closed)/i.test(raw)) return 'The wallet popup was blocked or closed. Allow popups for this site and try again.';
  if (/failed to fetch|networkerror|load failed/i.test(raw)) return 'Could not reach the wallet service. Check your connection and try again.';
  return raw;
}

export function decodeTokenAddress(token: string | null): string {
  if (!token) return '';
  try {
    const part = token.split('.')[1];
    const normalized = part.replace(/-/g, '+').replace(/_/g, '/');
    const padded = normalized.padEnd(normalized.length + ((4 - (normalized.length % 4)) % 4), '=');
    const payload = JSON.parse(atob(padded)) as { sub?: string; addr?: string };
    return payload.addr || payload.sub || '';
  } catch { return ''; }
}
