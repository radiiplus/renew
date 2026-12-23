import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRenew } from '../../state/RenewProvider';
import { loadWalletOptions, passkeySupport, walletGlyphFor } from '../../lib/wallet';
import type { WalletOption } from '../../lib/wallet';
import { errorMessage, formatUsd } from '../../lib/format';
import { GlassModal } from '../ui/GlassModal';
import { GlassButton } from '../ui/GlassButton';
import { Callout, SkeletonBlock, Spinner, StatusPill } from '../ui/Feedback';
import { CopyButton, KeyValue } from '../ui/Bits';
import { useToast } from '../ui/Toast';
import { Icon } from '../brand/icons';
import { WalletConnectionArt, WalletGlyphIcon } from '../brand/illustrations';

function WalletRow({
  option,
  busy,
  locked,
  onConnect,
  onUnavailable,
}: {
  option: WalletOption;
  busy: boolean;
  locked: boolean;
  onConnect: (option: WalletOption) => void;
  onUnavailable: (option: WalletOption) => void;
}) {
  const disabled = !option.available || locked;
  const tag = option.kind === 'web' ? 'Web' : option.kind === 'mobile' ? 'Mobile' : option.kind === 'other' ? 'Hardware' : option.available ? 'Detected' : '';
  return (
    <li className={`wallet-row${!option.available ? ' is-unavailable' : ''}${busy ? ' is-busy' : ''}`}>
      <button
        type="button"
        className="wallet-row-btn"
        disabled={disabled}
        onClick={() => (option.available ? onConnect(option) : onUnavailable(option))}
        aria-label={option.available ? `Connect ${option.name}` : `${option.name} is unavailable`}
        title={!option.available ? option.tagline : undefined}
      >
        <span className="wallet-glyph" aria-hidden="true"><WalletGlyphIcon glyph={option.glyph} size={22} /></span>
        <span className="wallet-text">
          <strong>{option.name}</strong>
          <small>{option.tagline}</small>
        </span>
        <span className="wallet-side">
          {busy ? <Spinner size={16} /> : option.available ? <span className="wallet-tag">{tag}</span> : <span className="wallet-unavailable-tag">Unavailable</span>}
        </span>
      </button>
      {!option.available && option.url && (
        <a className="wallet-get" href={option.url} target="_blank" rel="noreferrer" onClick={(event) => event.stopPropagation()}>
          Get {option.name} <Icon name="external" size={11} />
        </a>
      )}
    </li>
  );
}

export function WalletModal() {
  const { walletModal, closeWalletModal, isAuthed, profile, wallet, connect, disconnect } = useRenew();
  const { toast } = useToast();
  const open = walletModal.open;

  const [options, setOptions] = useState<WalletOption[] | null>(null);
  const [optionsFailed, setOptionsFailed] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<{ message: string; walletId: string } | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const [switching, setSwitching] = useState(false);
  const [support, setSupport] = useState(() => passkeySupport());
  const lastAttempt = useRef<WalletOption | null>(null);

  const loadOptions = useCallback(async (force = false) => {
    setOptionsFailed(false);
    try {
      const list = await loadWalletOptions(force);
      setOptions(list);
    } catch (err) {
      setOptionsFailed(true);
      setError({ message: errorMessage(err, 'Unable to list wallets in this browser.'), walletId: '' });
    }
  }, []);

  useEffect(() => {
    if (!open) {
      setSwitching(false);
      setBusyId(null);
      return;
    }
    setError(null);
    setSwitching(false);
    setSupport(passkeySupport());
    void loadOptions(false);
  }, [open, loadOptions]);

  const handleConnect = useCallback(async (option: WalletOption) => {
    if (busyId) return;
    lastAttempt.current = option;
    setError(null);
    setBusyId(option.id);
    try {
      const next = await connect(option.id);
      toast({
        title: 'Wallet connected',
        detail: `${next.providerName} · ${next.address.slice(0, 5)}…${next.address.slice(-4)}`,
        tone: 'success',
      });
      setSwitching(false);
      closeWalletModal();
    } catch (err) {
      setError({ message: errorMessage(err, 'Wallet connection failed'), walletId: option.id });
    } finally {
      setBusyId(null);
    }
  }, [busyId, connect, closeWalletModal, toast]);

  const handleUnavailable = (option: WalletOption) => {
    setError({
      walletId: option.id,
      message: option.url
        ? `${option.name} is not available in this browser. Install the extension or open its web wallet, then try again.`
          : `${option.name} is not available right now.`,
    });
  };

  const handleDisconnect = async () => {
    setBusyId('__disconnect__');
    try {
      await disconnect();
      closeWalletModal();
      toast({ title: 'Wallet disconnected', tone: 'info' });
    } finally {
      setBusyId(null);
    }
  };

  const primary = useMemo(() => (options || []).filter((option) => option.group === 'primary' && option.id !== 'ghostsig'), [options]);
  const more = useMemo(() => (options || []).filter((option) => option.group === 'more'), [options]);
  const passkeyOption = useMemo(() => (options || []).find((option) => option.id === 'ghostsig'), [options]);

  const showConnected = isAuthed && !switching;
  const subscriber = walletModal.reason === 'subscriber';

  const title = showConnected ? (profile?.providerName || 'Wallet connected') : switching ? 'Switch wallet' : 'Connect a wallet';
  const eyebrow = showConnected ? 'Wallet' : subscriber ? 'Subscriber checkout' : 'Merchant workspace';
  const description = showConnected
    ? 'This wallet signs for your Renew session. Keys stay in your wallet — Renew never takes custody.'
    : subscriber
      ? 'Connect the wallet that will sign your subscription mandate and token allowance. No transaction is sent until you review and approve it.'
      : 'Connect the wallet that owns your Renew workspace. You sign a one-time message to prove the address is yours — no transaction, no fee.';

  return (
    <GlassModal open={open} onClose={closeWalletModal} title={title} eyebrow={eyebrow} description={description} size="md">
      {showConnected ? (
        <div className="wallet-connected-view">
          <div className="wallet-connected-art" aria-hidden="true"><WalletConnectionArt /></div>
          <div className="wallet-connected-card">
            <div className="wallet-connected-id">
              <span className="wallet-glyph"><WalletGlyphIcon glyph={walletGlyphFor(profile?.providerId)} size={22} /></span>
              <div className="wallet-connected-meta">
                <strong>{profile?.providerName || 'Connected wallet'}</strong>
                <span className="muted">Stellar Testnet · signing enabled</span>
              </div>
              <StatusPill tone="ok">Connected</StatusPill>
            </div>
            <dl className="kv-list">
              <KeyValue label="Address" wide>
                <span className="mono addr-break">{profile?.address || '—'}</span>
                {profile?.address && <CopyButton text={profile.address} label="Copy wallet address" />}
              </KeyValue>
              <KeyValue label="Balance">
                {wallet && wallet.bal !== null && wallet.bal !== undefined ? `${formatUsd(wallet.bal)} USDC` : 'Unavailable — Horizon unreachable'}
              </KeyValue>
              <KeyValue label="Network">Stellar Testnet</KeyValue>
            </dl>
          </div>
          <div className="wallet-connected-actions">
            <GlassButton variant="primary" onClick={closeWalletModal}>Done</GlassButton>
            <GlassButton icon={<Icon name="repeat" size={16} />} onClick={() => { setError(null); setSwitching(true); }}>Switch wallet</GlassButton>
            <GlassButton variant="danger" icon={<Icon name="logout" size={16} />} loading={busyId === '__disconnect__'} onClick={handleDisconnect}>Disconnect</GlassButton>
          </div>
        </div>
      ) : (
        <div className="wallet-picker">
          {switching && (
            <button type="button" className="link-btn wallet-back" onClick={() => { setSwitching(false); setError(null); }}>
              <Icon name="arrowLeft" size={14} /> Back to connected wallet
            </button>
          )}

          {error && (
            <Callout
              tone="error"
              title={error.walletId === 'ghostsig' ? 'Passkey sign-in did not complete' : 'Could not connect'}
              action={lastAttempt.current && error.walletId === lastAttempt.current.id && error.walletId !== 'ghostsig' ? (
                <GlassButton size="sm" variant="ghost" icon={<Icon name="refresh" size={13} />} disabled={Boolean(busyId)} onClick={() => { const option = lastAttempt.current; if (option) void handleConnect(option); }}>
                  Try again
                </GlassButton>
              ) : undefined}
            >
              <p>{error.message}</p>
              {error.walletId === 'ghostsig' && (
                <ul className="tip-list">
                  <li>Allow popups for this page, then choose <strong>Use passkey</strong> again.</li>
                  <li>Make sure Touch ID, Windows Hello or your security key is ready.</li>
                  <li>If you cancelled the GHOSTSIG popup, nothing was signed — you can reopen it safely.</li>
                  <li>Still stuck? Pick a Stellar wallet from the list instead.</li>
                </ul>
              )}
            </Callout>
          )}

          {options === null && !optionsFailed && (
            <div className="wallet-loading" role="status" aria-live="polite">
              <span className="muted wallet-loading-label"><Spinner size={18} /> Checking which wallets are available in this browser…</span>
              <SkeletonBlock lines={5} />
            </div>
          )}

          {options === null && optionsFailed && (
            <Callout tone="warn" title="Wallets could not be listed" action={<GlassButton size="sm" onClick={() => { setOptions(null); void loadOptions(true); }}>Retry</GlassButton>}>
              <p>{error?.message || 'Refresh the page or try again.'}</p>
            </Callout>
          )}

          {options !== null && (
            <>
              <ul className="wallet-list" aria-label="Supported Stellar wallets">
                {primary.map((option) => (
                  <WalletRow
                    key={option.id}
                    option={option}
                    busy={busyId === option.id}
                    locked={Boolean(busyId)}
                    onConnect={handleConnect}
                    onUnavailable={handleUnavailable}
                  />
                ))}
              </ul>

              {more.length > 0 && (
                <div className="wallet-more">
                  <button type="button" className="disclosure" aria-expanded={moreOpen} onClick={() => setMoreOpen((value) => !value)}>
                    <Icon name="chevronDown" size={15} className={moreOpen ? 'disclosure-icon is-open' : 'disclosure-icon'} />
                    <span>More wallets</span>
                    <span className="disclosure-count">{more.length}</span>
                  </button>
                  {moreOpen && (
                    <ul className="wallet-list wallet-list--more" aria-label="More wallet providers">
                      {more.map((option) => (
                        <WalletRow
                          key={option.id}
                          option={option}
                          busy={busyId === option.id}
                          locked={Boolean(busyId)}
                          onConnect={handleConnect}
                          onUnavailable={handleUnavailable}
                        />
                      ))}
                    </ul>
                  )}
                </div>
              )}

              <section className="passkey-panel" aria-labelledby="passkey-panel-title">
                <div className="passkey-head">
                  <span className="passkey-glyph" aria-hidden="true"><WalletGlyphIcon glyph="passkey" size={21} /></span>
                  <div>
                    <h3 id="passkey-panel-title">Use a passkey</h3>
                    <p>GHOSTSIG smart wallet · sign with Touch ID, Windows Hello or a security key.</p>
                  </div>
                </div>
                {support.supported ? (
                  <>
                    <p className="passkey-note">A GHOSTSIG popup opens to create or unlock your passkey wallet. Keep popups allowed for this site.</p>
                    <div className="passkey-actions">
                      <GlassButton
                        variant="primary"
                        icon={<Icon name="passkey" size={16} />}
                        loading={Boolean(passkeyOption && busyId === 'ghostsig')}
                        disabled={Boolean(busyId) || !passkeyOption?.available}
                        onClick={() => { if (passkeyOption) void handleConnect(passkeyOption); }}
                      >
                        Use passkey
                      </GlassButton>
                      <span className="passkey-hint">Opens the GHOSTSIG wallet in a new step.</span>
                    </div>
                  </>
                ) : (
                  <Callout tone="warn" title="Passkeys are not available here">
                    <ul className="tip-list">
                      {support.reasons.map((reason) => <li key={reason}>{reason}</li>)}
                    </ul>
                    <p>Open this page over HTTPS in a current browser and allow popups, then try again — or connect with another wallet above.</p>
                  </Callout>
                )}
              </section>

              <p className="wallet-footnote">
                <Icon name="shield" size={13} /> Renew never asks for your secret key. Transactions are signed inside your wallet and submitted through the Renew API.
              </p>
            </>
          )}
        </div>
      )}
    </GlassModal>
  );
}
