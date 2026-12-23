import type { ReactNode } from 'react';
import { useRenew } from '../../state/RenewProvider';
import { formatUsd, shortAddress } from '../../lib/format';
import { RenewLogo } from '../brand/RenewLogo';
import { Icon } from '../brand/icons';
import { GlassButton } from '../ui/GlassButton';
import { WalletGlyphIcon } from '../brand/illustrations';
import type { WalletGlyph } from '../../lib/wallet';

function glyphFor(providerId?: string): WalletGlyph {
  switch (providerId) {
    case 'varial': return 'varial';
    case 'xbull': return 'xbull';
    case 'albedo': return 'albedo';
    case 'lobstr': return 'lobstr';
    case 'rabet': return 'rabet';
    case 'ghostsig': return 'passkey';
    default: return 'generic';
  }
}

export function SubscriberShell({ children, active }: { children: ReactNode; active?: 'checkout' | 'portal' }) {
  const { isAuthed, address, profile, wallet, openWalletModal } = useRenew();
  const balance = wallet && wallet.bal !== null && wallet.bal !== undefined ? formatUsd(wallet.bal) : null;

  return (
    <div className="sub-shell">
      <button type="button" className="skip-btn" onClick={() => document.getElementById('sub-main')?.focus()}>Skip to content</button>
      <header className="sub-header">
        <div className="sub-header-inner">
          <div className="sub-header-left">
            <RenewLogo href="#/portal" size={28} />
            <nav className="sub-nav" aria-label="Subscriber">
              <a className={`sub-nav-link${active === 'portal' ? ' is-active' : ''}`} href="#/portal" aria-current={active === 'portal' ? 'page' : undefined}>My subscriptions</a>
            </nav>
          </div>
          <div className="sub-header-right">
            <span className="net-chip" title="This page settles on Stellar Testnet">
              <i className="net-dot" aria-hidden="true" />
              <span className="net-chip-text">Stellar Testnet</span>
            </span>
            {isAuthed ? (
              <>
                <button
                  type="button"
                  className="wallet-pill wallet-pill--sub"
                  onClick={() => openWalletModal('subscriber')}
                  title={`${profile?.providerName || 'Wallet'} · ${address}`}
                  aria-label={`Connected wallet ${address}. Open wallet details.`}
                >
                  <WalletGlyphIcon glyph={glyphFor(profile?.providerId)} size={16} />
                  <span className="wallet-pill-addr mono">{shortAddress(address, 4, 4)}</span>
                  <span className="wallet-pill-bal">{balance ?? 'USDC —'}</span>
                </button>
                <GlassButton size="sm" variant="ghost" icon={<Icon name="repeat" size={14} />} onClick={() => openWalletModal('subscriber')}>
                  Change wallet
                </GlassButton>
              </>
            ) : (
              <GlassButton size="sm" variant="primary" icon={<Icon name="wallet" size={15} />} onClick={() => openWalletModal('subscriber')}>
                Connect wallet
              </GlassButton>
            )}
          </div>
        </div>
      </header>
      <main className="sub-main" id="sub-main" tabIndex={-1}>
        <div className="sub-container">{children}</div>
      </main>
      <footer className="sub-foot">
        <span>Renew · non-custodial recurring payments on Stellar</span>
        <span className="mono sub-foot-meta">SOROBAN · USDC · TESTNET</span>
      </footer>
    </div>
  );
}
