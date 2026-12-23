import { useMemo, useRef } from 'react';
import type { ReactNode } from 'react';
import { useRenew } from '../../state/RenewProvider';
import { hrefFor, routeKey, routeTitle } from '../../lib/router';
import type { Route } from '../../types';
import { formatRelative, formatUsd, shortAddress } from '../../lib/format';
import { isChargeable } from '../../lib/tx';
import { Icon } from '../brand/icons';
import type { IconName } from '../brand/icons';
import { RenewLogo } from '../brand/RenewLogo';
import { Avatar, CopyButton } from '../ui/Bits';
import { Callout } from '../ui/Feedback';
import { GlassButton } from '../ui/GlassButton';
import { GlassDropdown } from '../ui/GlassDropdown';
import { useToast } from '../ui/Toast';

type NavItem = { id: string; label: string; icon: IconName; path: string; isActive: (route: Route) => boolean; hint: string };

const NAV: NavItem[] = [
  { id: 'overview', label: 'Overview', icon: 'overview', path: '/overview', hint: 'Workspace overview', isActive: (r) => r.name === 'overview' },
  { id: 'plans', label: 'Plans', icon: 'plans', path: '/plans', hint: 'Subscription plans', isActive: (r) => r.name === 'plans' || r.name === 'plan' },
  { id: 'subscribers', label: 'Subscribers', icon: 'subscribers', path: '/subscribers', hint: 'Subscribers and mandates', isActive: (r) => r.name === 'subscribers' || r.name === 'subscriber' },
  { id: 'activity', label: 'Activity', icon: 'activity', path: '/activity', hint: 'Ledger activity', isActive: (r) => r.name === 'activity' },
  { id: 'settings', label: 'Settings', icon: 'settings', path: '/settings', hint: 'Workspace settings', isActive: (r) => r.name === 'settings' || r.name === 'wallet' },
];

export function MerchantShell({ route, children }: { route: Route; children: ReactNode }) {
  const {
    merchant, address, profile, wallet, unread, notifications, dataError, dataWarning, loading,
    refresh, markNotificationRead, disconnect, openWalletModal, plans, subs,
  } = useRenew();
  const { toast } = useToast();
  const mainRef = useRef<HTMLElement>(null);

  const workspaceName = merchant?.name || 'Renew workspace';
  const avatarName = merchant?.tag || merchant?.name || 'R';
  const queueCount = useMemo(() => subs.filter((sub) => isChargeable(sub, plans.find((plan) => plan.id === sub.plan))).length, [subs, plans]);
  const activeCount = useMemo(() => subs.filter((sub) => sub.state === 'Active').length, [subs]);
  const balance = wallet && wallet.bal !== null && wallet.bal !== undefined ? formatUsd(wallet.bal) : null;

  return (
    <div className="shell">
      <button type="button" className="skip-btn" onClick={() => mainRef.current?.focus()}>Skip to content</button>

      <aside className="sidebar" aria-label="Workspace">
        <div className="sidebar-top">
          <RenewLogo href={hrefFor('/overview')} size={30} className="sidebar-brand" />
        </div>

        <a className="workspace-card" href={hrefFor('/settings?tab=workspace')} title={`${workspaceName} · workspace settings`}>
          <Avatar name={avatarName} size="sm" />
          <span className="workspace-text">
            <strong>{workspaceName}</strong>
            <small>{merchant?.role || 'Merchant'}{merchant?.tag ? ` · ${merchant.tag}` : ''}</small>
          </span>
          <Icon name="chevronRight" size={14} className="workspace-arrow" />
        </a>

        <nav className="side-nav" aria-label="Primary navigation">
          <div className="side-label-row"><span className="eyebrow">Workspace</span></div>
          <ul>
            {NAV.map((item) => {
              const active = item.isActive(route);
              return (
                <li key={item.id}>
                  <a
                    className={`side-link${active ? ' is-active' : ''}`}
                    href={hrefFor(item.path)}
                    aria-current={active ? 'page' : undefined}
                    title={item.hint}
                  >
                    <span className="side-icon"><Icon name={item.icon} size={19} /></span>
                    <span className="side-text">{item.label}</span>
                    <span className="side-marker" aria-hidden="true" />
                  </a>
                </li>
              );
            })}
          </ul>
        </nav>

        <a
          className={`side-cta${route.name === 'collections' ? ' is-active' : ''}`}
          href={hrefFor('/collections')}
          aria-current={route.name === 'collections' ? 'page' : undefined}
          title={`Collection queue · ${queueCount} queued`}
        >
          <span className="side-cta-icon"><Icon name="collections" size={18} /></span>
          <span className="side-cta-text">
            <strong>Collection queue</strong>
            <small>{queueCount} queued · {activeCount} active</small>
          </span>
          <span className="side-cta-badge">{queueCount}</span>
        </a>

        <div className="sidebar-foot">
          <span className="side-net"><i className="net-dot" aria-hidden="true" /> Stellar Testnet</span>
          <span className="side-foot-note">Non-custodial · Soroban</span>
        </div>
      </aside>

      <div className="shell-main">
        <header className="topbar">
          <div className="topbar-left">
            <a className="topbar-brand" href={hrefFor('/overview')} aria-label="Renew overview">
              <RenewLogo size={26} compact />
            </a>
            <div className="topbar-ws">
              <strong>{workspaceName}</strong>
              <span>{routeTitle(route)}</span>
            </div>
          </div>

          <div className="topbar-right">
            <span className="net-chip" title="This workspace settles on Stellar Testnet">
              <i className="net-dot" aria-hidden="true" />
              <span className="net-chip-text">Stellar Testnet</span>
            </span>

            <a
              className="icon-btn topbar-queue"
              href={hrefFor('/collections')}
              aria-label={`Collection queue${queueCount ? `, ${queueCount} queued` : ''}`}
              title="Collection queue"
            >
              <Icon name="collections" size={18} />
              {queueCount > 0 && <span className="count-badge">{queueCount}</span>}
            </a>

            <button
              type="button"
              className="wallet-pill"
              onClick={() => openWalletModal('merchant')}
              title={`${profile?.providerName || 'Wallet'} · ${address || 'not connected'}`}
              aria-label={`Wallet status: ${profile?.providerName || 'wallet'} ${address ? shortAddress(address, 4, 4) : ''}${balance ? `, balance ${balance} USDC` : ''}. Open wallet details.`}
            >
              <span className="wallet-pill-dot" aria-hidden="true" />
              <span className="wallet-pill-addr mono">{shortAddress(address, 4, 4)}</span>
              <span className="wallet-pill-bal">{balance ?? 'USDC —'}</span>
            </button>

            <GlassDropdown
              align="right"
              className="notif-dd"
              menuClassName="notif-menu"
              trigger={({ open, toggle, id }) => (
                <button
                  type="button"
                  className={`icon-btn${open ? ' is-open' : ''}`}
                  onClick={toggle}
                  aria-label={`Notifications${unread ? `, ${unread} unread` : ''}`}
                  aria-haspopup="true"
                  aria-expanded={open}
                  aria-controls={id}
                  title="Notifications"
                >
                  <Icon name="bell" size={18} />
                  {unread > 0 && <span className="count-badge">{unread > 9 ? '9+' : unread}</span>}
                </button>
              )}
            >
              {() => (
                <div className="notif-panel">
                  <div className="notif-head">
                    <div>
                      <div className="eyebrow">Inbox</div>
                      <h3>Notifications</h3>
                    </div>
                    {unread > 0 ? (
                      <button type="button" className="link-btn" onClick={() => void markNotificationRead()}>Mark all read</button>
                    ) : (
                      <span className="notif-read-state"><Icon name="check" size={13} /> All read</span>
                    )}
                  </div>
                  {notifications.length === 0 ? (
                    <div className="notif-empty">
                      <span className="notif-empty-icon" aria-hidden="true"><Icon name="bell" size={20} /></span>
                      <strong>All quiet</strong>
                      <p>Plan deployments, charges, cancellations and allowance changes land here.</p>
                    </div>
                  ) : (
                    <ul className="notif-list">
                      {notifications.slice(0, 14).map((notice) => (
                        <li key={notice.id}>
                          <button
                            type="button"
                            className={`notif-item${notice.read ? '' : ' is-unread'}`}
                            onClick={() => { if (!notice.read) void markNotificationRead(notice.id); }}
                            aria-label={`${notice.read ? '' : 'Unread: '}${notice.title}. ${notice.detail}`}
                          >
                            <span className="notif-dot" aria-hidden="true" />
                            <span className="notif-text">
                              <strong>{notice.title}</strong>
                              <span>{notice.detail}</span>
                              <small>{formatRelative(notice.created)}</small>
                            </span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                  <div className="notif-foot">Unread state is saved to your workspace.</div>
                </div>
              )}
            </GlassDropdown>

            <GlassDropdown
              align="right"
              menuClassName="account-menu-wrap"
              trigger={({ open, toggle, id }) => (
                <button
                  type="button"
                  className={`account-trigger${open ? ' is-open' : ''}`}
                  onClick={toggle}
                  aria-label="Account menu"
                  aria-haspopup="true"
                  aria-expanded={open}
                  aria-controls={id}
                >
                  <Avatar name={avatarName} size="sm" />
                  <Icon name="chevronDown" size={14} className="account-caret" />
                </button>
              )}
            >
              {(close) => (
                <div className="account-menu">
                  <div className="account-head">
                    <Avatar name={avatarName} size="md" />
                    <div>
                      <strong>{workspaceName}</strong>
                      <span className="muted">{merchant?.role || 'Merchant'}{merchant?.tag ? ` · ${merchant.tag}` : ''}</span>
                    </div>
                  </div>
                  <div className="account-wallet">
                    <span className="eyebrow">Signed in with {profile?.providerName || 'wallet'}</span>
                    <div className="account-addr-row">
                      <span className="mono" title={address}>{shortAddress(address, 8, 6) || '—'}</span>
                      {address && <CopyButton text={address} label="Copy wallet address" onCopied={() => toast({ title: 'Address copied', tone: 'info' })} />}
                    </div>
                  </div>
                  <div className="menu-sep" role="separator" />
                  <a className="menu-item" href={hrefFor('/settings?tab=workspace')} onClick={close}><Icon name="settings" size={16} /> Workspace settings</a>
                  <a className="menu-item" href={hrefFor('/settings?tab=wallet')} onClick={close}><Icon name="wallet" size={16} /> Wallet &amp; providers</a>
                  <a className="menu-item" href={hrefFor('/settings?tab=advanced')} onClick={close}><Icon name="terminal" size={16} /> Advanced</a>
                  <a className="menu-item" href={hrefFor('/portal')} onClick={close}><Icon name="repeat" size={16} /> Subscriber portal</a>
                  <div className="menu-sep" role="separator" />
                  <button type="button" className="menu-item menu-item--danger" onClick={async () => { close(); await disconnect(); toast({ title: 'Wallet disconnected', tone: 'info' }); }}>
                    <Icon name="logout" size={16} /> Disconnect wallet
                  </button>
                </div>
              )}
            </GlassDropdown>
          </div>
        </header>

        <main className="page" id="main-content" ref={mainRef} tabIndex={-1}>
          {dataError && (
            <Callout
              tone="error"
              title="Workspace data is incomplete"
              className="shell-banner"
              action={<GlassButton size="sm" variant="ghost" icon={<Icon name="refresh" size={14} />} loading={loading} onClick={() => void refresh()}>Retry</GlassButton>}
            >
              {dataError}
            </Callout>
          )}
          {dataWarning && !dataError && (
            <Callout tone="warn" className="shell-banner">
              {dataWarning}
            </Callout>
          )}
          <div className="page-enter" key={routeKey(route)}>
            {children}
          </div>
        </main>
      </div>

      <nav className="bottom-nav" aria-label="Primary mobile navigation">
        {NAV.map((item) => {
          const active = item.isActive(route);
          return (
            <a
              key={item.id}
              className={`bottom-link${active ? ' is-active' : ''}`}
              href={hrefFor(item.path)}
              aria-current={active ? 'page' : undefined}
            >
              <span className="bottom-icon"><Icon name={item.icon} size={20} /></span>
              <span>{item.label}</span>
            </a>
          );
        })}
      </nav>
    </div>
  );
}
