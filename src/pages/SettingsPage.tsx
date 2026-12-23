import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { useRenew } from '../state/RenewProvider';
import type { Diagnostics, SessionLookup } from '../types';
import { api } from '../lib/api';
import {
  errorMessage, explorerAccount, formatDateTime, formatRelative, formatUsd, networkLabel, shortAddress,
} from '../lib/format';
import { navigate } from '../lib/router';
import { walletGlyphFor } from '../lib/wallet';
import { Icon } from '../components/brand/icons';
import type { IconName } from '../components/brand/icons';
import { WalletGlyphIcon } from '../components/brand/illustrations';
import { GlassButton } from '../components/ui/GlassButton';
import { Callout, LoadingState, Spinner, StatusPill } from '../components/ui/Feedback';
import type { PillTone } from '../components/ui/Feedback';
import { AddressChip, Avatar, CopyButton, Field, KeyValue, PageHeading, SectionHead, Tabs } from '../components/ui/Bits';
import { useToast } from '../components/ui/Toast';

const TABS = [
  { id: 'workspace', label: 'Workspace' },
  { id: 'wallet', label: 'Wallet & providers' },
  { id: 'advanced', label: 'Advanced' },
];

const ADDRESS_RE = /^G[A-Z2-7]{55}$/;
const NETWORKS = ['TESTNET'];

function shortUrl(value: string, max = 44): string {
  if (!value) return '—';
  return value.length > max ? `${value.slice(0, max - 1)}…` : value;
}

export function SettingsPage({ tab }: { tab?: string }) {
  const activeTab = tab && TABS.some((item) => item.id === tab) ? tab : 'workspace';

  return (
    <div className="settings-page page-enter">
      <PageHeading
        eyebrow="Configuration"
        title="Settings"
        description="Workspace identity, connected wallet and providers, and the Stellar plumbing behind your billing."
      />
      <Tabs
        tabs={TABS}
        active={activeTab}
        onChange={(next) => navigate(`/settings?tab=${next}`)}
        ariaLabel="Settings sections"
        className="settings-tabs"
      />
      <div className="tab-panel page-enter" role="tabpanel" id={`panel-${activeTab}`} aria-labelledby={`tab-${activeTab}`} key={activeTab}>
        {activeTab === 'workspace' && <WorkspaceTab />}
        {activeTab === 'wallet' && <WalletTab />}
        {activeTab === 'advanced' && <AdvancedTab />}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Workspace                                                          */
/* ------------------------------------------------------------------ */
function WorkspaceTab() {
  const { merchant, saveWorkspace, settings, chainInfo, plans, subs } = useRenew();
  const { toast } = useToast();
  const [name, setName] = useState(merchant?.name || '');
  const [touched, setTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => { setName(merchant?.name || ''); }, [merchant?.name]);

  const trimmed = name.trim();
  const validation = !trimmed
    ? 'Workspace name is required.'
    : trimmed.length > 60
      ? 'Keep the workspace name to 60 characters or fewer.'
      : null;
  const dirty = trimmed !== (merchant?.name || '');

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setTouched(true);
    setError(null);
    if (validation) return;
    setSaving(true);
    try {
      const updated = await saveWorkspace(trimmed);
      setName(updated.name);
      setTouched(false);
      toast({ title: 'Workspace updated', detail: `Renamed to “${updated.name}”.`, tone: 'success' });
    } catch (err) {
      setError(errorMessage(err, 'Could not save the workspace name.'));
    } finally {
      setSaving(false);
    }
  };

  const activePlans = plans.filter((plan) => plan.status === 'Active').length;
  const activeSubs = subs.filter((sub) => sub.state === 'Active').length;

  return (
    <div className="settings-grid-2">
      <section className="glass panel">
        <SectionHead title="Workspace identity" description="Shown in the sidebar, header and notifications." />
        <form className="form-stack" onSubmit={onSubmit} noValidate>
          <div className="workspace-preview">
            <Avatar name={merchant?.tag || trimmed || 'R'} size="lg" />
            <div>
              <strong>{trimmed || 'Workspace name'}</strong>
              <span className="muted">{merchant?.role || 'Merchant'}{merchant?.tag ? ` · ${merchant.tag}` : ''}</span>
            </div>
          </div>
          <Field
            label="Workspace name"
            htmlFor="workspace-name"
            error={touched && validation ? validation : undefined}
            hint={`${trimmed.length}/60 characters · shown across the merchant app`}
          >
            <input
              id="workspace-name"
              className="input"
              type="text"
              value={name}
              maxLength={80}
              autoComplete="organization"
              onChange={(event) => { setName(event.target.value); setTouched(true); }}
              onBlur={() => setTouched(true)}
              aria-invalid={Boolean(touched && validation)}
            />
          </Field>
          {error && <Callout tone="error" title="Save failed">{error}</Callout>}
          <div className="form-actions">
            <GlassButton type="submit" variant="primary" loading={saving} disabled={!dirty || Boolean(touched && validation)} icon={<Icon name="check" size={15} />}>
              Save settings
            </GlassButton>
            {dirty && !saving && (
              <GlassButton type="button" variant="ghost" onClick={() => { setName(merchant?.name || ''); setTouched(false); setError(null); }}>
                Reset
              </GlassButton>
            )}
          </div>
        </form>
      </section>

      <div className="settings-col">
        <section className="glass panel">
          <SectionHead title="Workspace record" description="Read-only attributes attached to this workspace." />
          <dl className="kv-list">
            <KeyValue label="Role">{merchant?.role || 'Merchant'}</KeyValue>
            <KeyValue label="Workspace tag"><span className="mono">{merchant?.tag || '—'}</span></KeyValue>
            <KeyValue label="Active plans" mono>{activePlans} of {plans.length}</KeyValue>
            <KeyValue label="Active mandates" mono>{activeSubs} of {subs.length}</KeyValue>
          </dl>
        </section>

        <section className="glass panel">
          <SectionHead title="Settlement" description="Where Renew records and settles your subscriptions." />
          <dl className="kv-list">
            <KeyValue label="Network">{networkLabel(chainInfo?.network || settings?.network)}</KeyValue>
            <KeyValue label="Signer model">{chainInfo?.model || 'keeper-submit/subscriber-sign'}</KeyValue>
            <KeyValue label="Keeper relay">
              <StatusPill tone={chainInfo ? (chainInfo.ok && chainInfo.keeper ? 'ok' : 'warn') : 'neutral'}>
                {chainInfo ? (chainInfo.keeper ? 'Keeper configured' : 'Keeper missing') : 'Unknown'}
              </StatusPill>
            </KeyValue>
            <KeyValue label="Renew contract">
              <StatusPill tone={chainInfo ? (chainInfo.contract ? 'ok' : 'warn') : 'neutral'}>
                {chainInfo ? (chainInfo.contract ? 'Configured' : 'Not configured') : 'Unknown'}
              </StatusPill>
            </KeyValue>
          </dl>
          <GlassButton variant="secondary" icon={<Icon name="wallet" size={15} />} onClick={() => navigate('/settings?tab=wallet')}>
            Wallet & providers
          </GlassButton>
        </section>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Wallet & providers                                                 */
/* ------------------------------------------------------------------ */
function WalletTab() {
  const { profile, address, wallet, providers, chainInfo, openWalletModal, dataWarning } = useRenew();
  const balanceUsd = wallet && wallet.bal !== null && wallet.bal !== undefined ? formatUsd(wallet.bal) : null;
  const xlm = wallet?.xlm ?? wallet?.classic;
  const sac = wallet?.sac;
  const unavailable = Boolean(wallet?.unavailable) || !wallet;

  return (
    <div className="settings-grid-2">
      <section className="glass panel wallet-panel">
        <SectionHead
          title="Connected wallet"
          description="The Stellar account that signs workspace actions for this session."
          action={<GlassButton size="sm" variant="secondary" icon={<Icon name="repeat" size={14} />} onClick={() => openWalletModal('merchant')}>Switch wallet</GlassButton>}
        />
        {dataWarning && <Callout tone="info" title="Live balance limited">{dataWarning}</Callout>}
        <div className="wallet-identity">
          <span className="wallet-identity-icon" aria-hidden="true"><Icon name="wallet" size={22} /></span>
          <div className="wallet-identity-text">
            <span className="eyebrow">Signed in with</span>
            <strong>{profile?.providerName || 'Wallet'}</strong>
            <span className="muted">{profile?.providerId ? `Provider id · ${profile.providerId}` : 'Provider details are stored locally for this session.'}</span>
          </div>
          <StatusPill tone="ok">Connected</StatusPill>
        </div>

        <div className="wallet-address-block">
          <span className="eyebrow">Stellar address</span>
          <div className="wallet-address-row">
            <span className="mono addr-break">{address || '—'}</span>
            {address && (
              <>
                <CopyButton text={address} label="Copy wallet address" showLabel />
                <a className="btn btn--secondary btn--sm" href={explorerAccount(address, chainInfo?.network)} target="_blank" rel="noreferrer">
                  <Icon name="external" size={14} /> <span className="btn-label">Explorer</span>
                </a>
              </>
            )}
          </div>
        </div>

        <div className="wallet-balance-grid">
          <div className="wallet-balance-card">
            <span className="eyebrow">USDC balance</span>
            <strong className="num">{balanceUsd ?? '—'}</strong>
            <small>{unavailable ? 'Live balance unavailable — hidden' : wallet?.cur || 'USDC'}</small>
          </div>
          <div className="wallet-balance-card">
            <span className="eyebrow">XLM balance</span>
            <strong className="num">{typeof xlm === 'number' ? xlm.toLocaleString('en-US', { maximumFractionDigits: 4 }) : '—'}</strong>
            <small>{'Native asset'}</small>
          </div>
        </div>

        {unavailable && (
          <Callout tone="info" title="Balance unavailable">
            Stellar returned no token or native balance for this wallet. Your address and provider remain usable.
          </Callout>
        )}
      </section>

      <div className="settings-col">
        <section className="glass panel">
          <SectionHead title="Supported wallet providers" description="Provided by Stellar Wallets Kit and Renew's passkey integration." />
          {providers.length === 0 ? (
            <p className="muted panel-copy">The provider list could not be loaded from the API.</p>
          ) : (
            <ul className="provider-list">
              {providers.map((provider) => {
                const active = provider.id === profile?.providerId;
                return (
                  <li key={provider.id} className={`provider-row${active ? ' is-active' : ''}`}>
                    <span className="provider-glyph" aria-hidden="true"><WalletGlyphIcon glyph={walletGlyphFor(provider.id)} size={18} /></span>
                    <span className="provider-text">
                      <strong>{provider.name}</strong>
                      <small>{provider.kind}</small>
                    </span>
                    {active ? <StatusPill tone="ok">This session</StatusPill> : <span className="mono muted provider-id">{provider.id}</span>}
                  </li>
                );
              })}
            </ul>
          )}

        </section>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/*  Advanced                                                           */
/* ------------------------------------------------------------------ */
function DiagRow({ label, ok, pending, detail }: { label: string; ok: boolean | null; pending?: boolean; detail?: string }) {
  const tone: PillTone = pending ? 'neutral' : ok ? 'ok' : 'bad';
  const text = pending ? 'Checking…' : ok ? 'Operational' : 'Problem';
  return (
    <li className="diag-row">
      <div className="diag-main">
        <strong>{label}</strong>
        {detail && <span className="muted mono diag-detail">{detail}</span>}
      </div>
      <StatusPill tone={tone}>{text}</StatusPill>
    </li>
  );
}

function AdvancedTab() {
  const { settings, saveSettings, chainInfo, accountInfo } = useRenew();
  const { toast } = useToast();

  const [network, setNetwork] = useState(settings?.network || 'TESTNET');
  const [rpc, setRpc] = useState(settings?.rpc || '');
  const [token, setToken] = useState(settings?.token || '');
  const [touched, setTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    if (!settings) return;
    setNetwork(settings.network || 'TESTNET');
    setRpc(settings.rpc || '');
    setToken(settings.token || '');
  }, [settings]);

  const rpcError = !rpc.trim() ? 'An RPC endpoint is required.' : !/^https?:\/\/.+/i.test(rpc.trim()) ? 'Enter a full http(s) URL, for example https://soroban-testnet.stellar.org.' : null;
  const networkError = !network.trim() ? 'Choose a network.' : null;
  const tokenError = !token.trim() ? 'The token contract or asset code is required.' : null;
  const formValid = !rpcError && !networkError && !tokenError;
  const dirty = network !== (settings?.network || '') || rpc !== (settings?.rpc || '') || token !== (settings?.token || '');

  const onSave = async (event: FormEvent) => {
    event.preventDefault();
    setTouched(true);
    setSaveError(null);
    if (!formValid) return;
    setSaving(true);
    try {
      await saveSettings({ network: network.trim(), rpc: rpc.trim(), token: token.trim() });
      setTouched(false);
      toast({ title: 'Settings saved', detail: 'Network, RPC endpoint and token were updated for this workspace.', tone: 'success' });
    } catch (err) {
      setSaveError(errorMessage(err, 'Could not save settings.'));
    } finally {
      setSaving(false);
    }
  };

  /* ---- Smart-account session lookup ---- */
  const [delegate, setDelegate] = useState('');
  const [delegateTouched, setDelegateTouched] = useState(false);
  const [sessionLoading, setSessionLoading] = useState(false);
  const [sessionResult, setSessionResult] = useState<SessionLookup | null>(null);
  const [sessionError, setSessionError] = useState<string | null>(null);
  const trimmedDelegate = delegate.trim();
  const delegateError = !trimmedDelegate ? 'Enter a delegate Stellar address.' : !ADDRESS_RE.test(trimmedDelegate) ? 'That is not a valid Stellar G… address.' : null;

  const lookupSession = async (event: FormEvent) => {
    event.preventDefault();
    setDelegateTouched(true);
    setSessionError(null);
    setSessionResult(null);
    if (delegateError) return;
    setSessionLoading(true);
    try {
      const result = await api<SessionLookup>(`/api/account/session?delegate=${encodeURIComponent(trimmedDelegate)}`);
      setSessionResult(result);
    } catch (err) {
      setSessionError(errorMessage(err, 'Session lookup failed.'));
    } finally {
      setSessionLoading(false);
    }
  };

  /* ---- Diagnostics ---- */
  const [diag, setDiag] = useState<Diagnostics | null>(null);
  const [diagLoading, setDiagLoading] = useState(false);
  const [diagError, setDiagError] = useState<string | null>(null);

  const runDiagnostics = useCallback(async () => {
    setDiagLoading(true);
    setDiagError(null);
    try {
      const result = await api<Diagnostics>('/api/diagnostics');
      setDiag(result);
    } catch (err) {
      setDiagError(errorMessage(err, 'Diagnostics could not be loaded.'));
    } finally {
      setDiagLoading(false);
    }
  }, []);

  useEffect(() => { void runDiagnostics(); }, [runDiagnostics]);

  const signerCards: { icon: IconName; title: string; detail: string; ok: boolean | null }[] = [
    {
      icon: 'shield',
      title: 'Keeper signer',
      detail: chainInfo?.keeper ? 'Keeper secret key is configured on the API. It signs charge submissions and pays fees.' : 'No valid keeper secret key is configured, so charges cannot be submitted.',
      ok: chainInfo ? Boolean(chainInfo.keeper) : null,
    },
    {
      icon: 'lock',
      title: 'Subscriber signer',
      detail: 'Subscribers sign mandate creation, allowance approval, cancellation and allowance revocation in their own wallet. Renew never holds these keys.',
      ok: true,
    },
    {
      icon: 'layers',
      title: 'Smart account',
      detail: accountInfo?.account ? `Owner-plus-session account ${shortAddress(accountInfo.account, 6, 5)} · methods: ${accountInfo.methods.join(', ')}` : 'No smart-account contract is configured for this deployment.',
      ok: accountInfo ? Boolean(accountInfo.ok && accountInfo.account) : null,
    },
  ];

  return (
    <div className="advanced-grid">
      <section className="glass panel">
        <SectionHead title="RPC & network" description="Connection details used by the API for simulations and reads." />
        <form className="form-stack" onSubmit={onSave} noValidate>
          <Field label="Network" htmlFor="settings-network" error={touched ? networkError : undefined} hint="Stored with this workspace. The API process keeps its own network passphrase.">
            <div className="select-wrap">
              <select id="settings-network" className="select" value={network} onChange={(event) => { setNetwork(event.target.value); setTouched(true); }}>
                {[...new Set([network, ...NETWORKS].filter(Boolean))].map((item) => <option key={item} value={item}>{networkLabel(item)} · {item}</option>)}
              </select>
              <Icon name="chevronDown" size={15} />
            </div>
          </Field>
          <Field label="RPC endpoint" htmlFor="settings-rpc" error={touched ? rpcError : undefined} hint="Soroban RPC URL used for simulations. Must start with http:// or https://.">
            <input
              id="settings-rpc"
              className="input mono"
              type="url"
              inputMode="url"
              spellCheck={false}
              autoComplete="off"
              value={rpc}
              placeholder="https://soroban-testnet.stellar.org"
              onChange={(event) => { setRpc(event.target.value); setTouched(true); }}
              aria-invalid={Boolean(touched && rpcError)}
            />
          </Field>
          <Field label="Token contract" htmlFor="settings-token" error={touched ? tokenError : undefined} hint="USDC Stellar Asset Contract (or asset code) used for allowances and charges.">
            <input
              id="settings-token"
              className="input mono"
              type="text"
              spellCheck={false}
              autoComplete="off"
              value={token}
              onChange={(event) => { setToken(event.target.value); setTouched(true); }}
              aria-invalid={Boolean(touched && tokenError)}
            />
          </Field>
          <Field label="Renew contract" htmlFor="settings-contract" hint="Deployed contract id from the API environment. It is read-only here.">
            <input id="settings-contract" className="input mono" type="text" readOnly value={settings?.contract || 'Not deployed'} />
          </Field>
          {saveError && <Callout tone="error" title="Save failed">{saveError}</Callout>}
          <div className="form-actions">
            <GlassButton type="submit" variant="primary" loading={saving} disabled={!dirty || (touched && !formValid)} icon={<Icon name="check" size={15} />}>
              Save settings
            </GlassButton>
            {dirty && !saving && (
              <GlassButton type="button" variant="ghost" onClick={() => { setNetwork(settings?.network || 'TESTNET'); setRpc(settings?.rpc || ''); setToken(settings?.token || ''); setTouched(false); setSaveError(null); }}>
                Reset
              </GlassButton>
            )}
          </div>
        </form>
      </section>

      <div className="settings-col">
        <section className="glass panel">
          <SectionHead
            title="Signer model"
            description="Who signs what inside Renew."
            action={<StatusPill tone={chainInfo ? (chainInfo.ok ? 'ok' : 'warn') : 'neutral'}>{chainInfo ? (chainInfo.ok ? 'Live check passed' : 'Degraded') : 'Not checked'}</StatusPill>}
          />
          <ul className="signer-list">
            {signerCards.map((card) => (
              <li key={card.title} className="signer-card">
                <span className="signer-icon" aria-hidden="true"><Icon name={card.icon} size={17} /></span>
                <div>
                  <strong>{card.title}</strong>
                  <p>{card.detail}</p>
                </div>
                <StatusPill tone={card.ok === null ? 'neutral' : card.ok ? 'ok' : 'warn'}>{card.ok === null ? 'Unknown' : card.ok ? 'Ready' : 'Attention'}</StatusPill>
              </li>
            ))}
          </ul>
        </section>

        <section className="glass panel">
          <SectionHead title="Smart-account session lookup" description="Inspect a delegate session stored by the owner-plus-session account contract." />
          <form className="form-stack" onSubmit={lookupSession} noValidate>
            <Field label="Delegate address" htmlFor="session-delegate" error={delegateTouched ? delegateError : undefined} hint="A Stellar G… public key to look up in the account contract's Session storage.">
              <input
                id="session-delegate"
                className="input mono"
                type="text"
                spellCheck={false}
                autoComplete="off"
                placeholder="G…"
                value={delegate}
                onChange={(event) => { setDelegate(event.target.value); setDelegateTouched(true); }}
                aria-invalid={Boolean(delegateTouched && delegateError)}
              />
            </Field>
            <div className="form-actions">
              <GlassButton type="submit" variant="secondary" loading={sessionLoading} icon={<Icon name="search" size={15} />}>
                Look up session
              </GlassButton>
            </div>
          </form>

          {sessionError && <Callout tone="error" title="Lookup failed">{sessionError}</Callout>}

          {sessionResult && (
            <div className="session-result">
              <div className="onchain-banner">
                <StatusPill tone={!sessionResult.available ? 'warn' : !sessionResult.exists ? 'neutral' : sessionResult.session?.expired ? 'bad' : 'ok'}>
                  {!sessionResult.available ? 'Unavailable' : !sessionResult.exists ? 'No session' : sessionResult.session?.expired ? 'Session expired' : 'Session active'}
                </StatusPill>
                <span className="mono muted">{shortAddress(sessionResult.delegate, 8, 6)}</span>
              </div>
              {!sessionResult.available && (
                <Callout tone="warn" title="Session data unavailable">{sessionResult.reason || 'The account contract is not configured or the RPC endpoint did not answer.'}</Callout>
              )}
              {sessionResult.available && !sessionResult.exists && (
                <Callout tone="neutral" title="No session for this delegate">{sessionResult.reason ? sessionResult.reason : 'The account contract has no Session entry for this address.'}</Callout>
              )}
              {sessionResult.available && sessionResult.exists && sessionResult.session && (
                <dl className="kv-list kv-grid">
                  <KeyValue label="Expires">{formatDateTime(sessionResult.session.expiresAt)} <span className="muted">({formatRelative(sessionResult.session.expiresAt)})</span></KeyValue>
                  <KeyValue label="Status"><StatusPill tone={sessionResult.session.expired ? 'bad' : 'ok'}>{sessionResult.session.expired ? 'Expired' : 'Valid'}</StatusPill></KeyValue>
                  <KeyValue label="Spending cap" mono>{formatUsd(sessionResult.session.cap)}</KeyValue>
                  <KeyValue label="Spent" mono>{formatUsd(sessionResult.session.spent)}</KeyValue>
                  <KeyValue label="Remaining" mono>{formatUsd(sessionResult.session.remaining)}</KeyValue>
                  <KeyValue label="Raw expiry" mono>{sessionResult.session.expires}</KeyValue>
                </dl>
              )}
            </div>
          )}
        </section>

        <section className="glass panel">
          <SectionHead
            title="Contract diagnostics"
            description={diag ? `Last checked ${formatRelative(diag.checkedAt)} · ${formatDateTime(diag.checkedAt)}` : 'Live probe of RPC, contract, keeper and account.'}
            action={<GlassButton size="sm" variant="secondary" icon={<Icon name="refresh" size={14} />} loading={diagLoading} onClick={() => void runDiagnostics()}>Run again</GlassButton>}
          />
          {diagError && !diag && (
            <Callout tone="error" title="Diagnostics failed" action={<GlassButton size="sm" variant="secondary" onClick={() => void runDiagnostics()}>Retry</GlassButton>}>
              {diagError}
            </Callout>
          )}
          {diagLoading && !diag && <LoadingState label="Probing Stellar RPC and contracts…" rows={4} />}
          {diag && (
            <>
              <ul className="diag-list">
                <DiagRow
                  label="Soroban RPC"
                  ok={diag.rpc.ok}
                  detail={diag.rpc.ok ? `${diag.rpc.status || 'healthy'} · ledger #${diag.rpc.latestLedger ?? '—'} · protocol ${diag.rpc.protocolVersion || '—'} · ${shortUrl(diag.rpc.url)}` : `${diag.rpc.error || 'RPC did not answer'} · ${shortUrl(diag.rpc.url)}`}
                />
                <DiagRow
                  label="Renew contract"
                  ok={diag.contract.configured && diag.contract.responds}
                  detail={diag.contract.configured ? (diag.contract.responds ? `${shortAddress(diag.contract.id, 8, 6)} responded to ${diag.contract.probe || 'probe'}` : `${shortAddress(diag.contract.id, 8, 6)} · ${diag.contract.error || 'no response'}`) : 'CONTRACT_ID is not set on the API'}
                />
                <DiagRow
                  label="Keeper signer"
                  ok={diag.keeper.configured && diag.keeper.valid}
                  detail={diag.keeper.configured ? (diag.keeper.valid ? 'Keeper key present and parseable' : 'Keeper key is present but invalid') : 'KEEPER_SECRET is not set on the API'}
                />
                <DiagRow
                  label="Smart account contract"
                  ok={diag.account.configured && diag.account.responds}
                  detail={diag.account.configured ? (diag.account.responds ? `${shortAddress(diag.account.id, 8, 6)} owner ${diag.account.owner ? shortAddress(diag.account.owner, 6, 5) : '—'}` : `${shortAddress(diag.account.id, 8, 6)} · ${diag.account.error || 'no response'}`) : 'ACCOUNT_ID is not set on the API'}
                />
              </ul>
              {diagLoading && <p className="muted inline-loading"><Spinner size={14} /> Refreshing diagnostics…</p>}
              {!diag.rpc.ok && (
                <Callout tone="warn" title="RPC unreachable">
                  When Soroban RPC cannot be reached, on-chain reads fall back to unavailable and new signed transactions cannot be simulated. Workspace records remain available.
                </Callout>
              )}
            </>
          )}
        </section>
      </div>
    </div>
  );
}
