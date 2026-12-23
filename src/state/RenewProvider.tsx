import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { api, setUnauthorizedHandler } from '../lib/api';
import { connectWalletKit, decodeTokenAddress, disconnectWalletKit, loadWalletOptions, signMessageWithKit, signXdrWithKit, walletErrorMessage } from '../lib/wallet';
import type { WalletOption } from '../lib/wallet';
import { navigate } from '../lib/router';
import { pollTransaction, resolveSubmittedTx } from '../lib/tx';
import type { TxProgressHandler } from '../lib/tx';
import { normalizeActivity } from '../lib/activity';
import type { NormalizedEvent } from '../lib/activity';
import { errorMessage } from '../lib/format';
import type {
  AccountInfo, AuthProfile, ChainInfo, EventItem, Merchant, Metric, MySub, Notice, Overview, Plan,
  PlanDraft, PlanPatch, Provider, Receipt, Settings, Sub, TxResult, WalletInfo,
} from '../types';

const TOKEN_KEY = 'renew-token';
const PROFILE_KEY = 'renew-profile';

export type WalletModalReason = 'merchant' | 'subscriber';

function readProfile(token: string | null): AuthProfile | null {
  if (!token) return null;
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<AuthProfile>;
      if (parsed && typeof parsed.address === 'string' && parsed.address) {
        return { address: parsed.address, providerId: parsed.providerId || '', providerName: parsed.providerName || 'Wallet' };
      }
    }
  } catch { /* ignore malformed storage */ }
  const address = decodeTokenAddress(token);
  return address ? { address, providerId: '', providerName: 'Wallet' } : null;
}

function readToken(): string | null {
  try { return localStorage.getItem(TOKEN_KEY); } catch { return null; }
}

function normalizeTx(tx: TxResult): TxResult {
  return { ...tx, state: tx.state === 'pending' ? 'submitted' : tx.state };
}

type ChargeResponse = TxResult & { amount?: string; customer?: string; plan?: string };
type SubscriptionResult = { subId: string; chainId: number; tx: TxResult };

export type RenewContextValue = {
  token: string | null;
  profile: AuthProfile | null;
  address: string;
  isAuthed: boolean;
  booted: boolean;
  loading: boolean;
  dataError: string | null;
  dataWarning: string | null;
  plans: Plan[];
  subs: Sub[];
  mySubs: MySub[];
  rawEvents: EventItem[];
  events: NormalizedEvent[];
  metric: Metric | null;
  overview: Overview | null;
  overviewError: string | null;
  merchant: Merchant | null;
  wallet: WalletInfo | null;
  settings: Settings | null;
  notifications: Notice[];
  unread: number;
  chainInfo: ChainInfo | null;
  accountInfo: AccountInfo | null;
  providers: Provider[];
  walletModal: { open: boolean; reason: WalletModalReason };
  openWalletModal: (reason?: WalletModalReason) => void;
  closeWalletModal: () => void;
  connect: (walletId: string) => Promise<AuthProfile>;
  disconnect: () => Promise<void>;
  signXdr: (xdr: string) => Promise<string>;
  refresh: (silent?: boolean) => Promise<void>;
  refreshNotifications: () => Promise<void>;
  refreshMySubs: () => Promise<MySub[]>;
  markNotificationRead: (id?: string) => Promise<void>;
  saveSettings: (patch: Partial<Settings>) => Promise<Settings>;
  saveWorkspace: (name: string) => Promise<Merchant>;
  createPlan: (draft: PlanDraft, onProgress: TxProgressHandler, id?: string) => Promise<{ plan: Plan; tx: TxResult }>;
  updatePlan: (id: string, patch: PlanPatch) => Promise<Plan>;
  archivePlan: (id: string) => Promise<Plan>;
  deletePlan: (id: string) => Promise<{ archived?: boolean; deleted?: boolean; reason?: string }>;
  startSubscription: (planId: string, email: string, onProgress: TxProgressHandler) => Promise<SubscriptionResult>;
  approveAllowance: (subId: string, onProgress: TxProgressHandler) => Promise<TxResult>;
  chargeSubscription: (subId: string, onProgress: TxProgressHandler) => Promise<ChargeResponse>;
  cancelSubscription: (subId: string, onProgress: TxProgressHandler) => Promise<TxResult>;
  revokeAllowance: (subId: string, onProgress: TxProgressHandler) => Promise<TxResult>;
  checkTx: (hash: string) => Promise<TxResult>;
  fetchReceipts: () => Promise<Receipt[] | null>;
};

const RenewContext = createContext<RenewContextValue | null>(null);

export function useRenew(): RenewContextValue {
  const ctx = useContext(RenewContext);
  if (!ctx) throw new Error('useRenew must be used inside RenewProvider');
  return ctx;
}

export function RenewProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<string | null>(() => readToken());
  const [profile, setProfile] = useState<AuthProfile | null>(() => readProfile(readToken()));
  const [booted, setBooted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);
  const [dataWarning, setDataWarning] = useState<string | null>(null);
  const [plans, setPlans] = useState<Plan[]>([]);
  const [subs, setSubs] = useState<Sub[]>([]);
  const [mySubs, setMySubs] = useState<MySub[]>([]);
  const [rawEvents, setRawEvents] = useState<EventItem[]>([]);
  const [overview, setOverview] = useState<Overview | null>(null);
  const [overviewError, setOverviewError] = useState<string | null>(null);
  const [metric, setMetric] = useState<Metric | null>(null);
  const [merchant, setMerchant] = useState<Merchant | null>(null);
  const [wallet, setWallet] = useState<WalletInfo | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [notifications, setNotifications] = useState<Notice[]>([]);
  const [unread, setUnread] = useState(0);
  const [chainInfo, setChainInfo] = useState<ChainInfo | null>(null);
  const [accountInfo, setAccountInfo] = useState<AccountInfo | null>(null);
  const [providers, setProviders] = useState<Provider[]>([]);
  const [walletModal, setWalletModal] = useState<{ open: boolean; reason: WalletModalReason }>({ open: false, reason: 'merchant' });

  const tokenRef = useRef<string | null>(token);
  const profileRef = useRef<AuthProfile | null>(profile);
  const notificationsRef = useRef<Notice[]>(notifications);
  useEffect(() => { tokenRef.current = token; }, [token]);
  useEffect(() => { profileRef.current = profile; }, [profile]);
  useEffect(() => { notificationsRef.current = notifications; }, [notifications]);

  const clearSession = useCallback(() => {
    try { localStorage.removeItem(TOKEN_KEY); localStorage.removeItem(PROFILE_KEY); } catch { /* storage unavailable */ }
    tokenRef.current = null;
    profileRef.current = null;
    setToken(null);
    setProfile(null);
    setOverview(null); setOverviewError(null);
    setPlans([]); setSubs([]); setMySubs([]); setRawEvents([]); setMetric(null); setMerchant(null);
    setWallet(null); setSettings(null); setNotifications([]); setUnread(0); setChainInfo(null);
    setAccountInfo(null); setProviders([]); setDataError(null); setDataWarning(null);
    setLoading(false); setBooted(true);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      clearSession();
      navigate('/');
    });
    return () => { setUnauthorizedHandler(null); };
  }, [clearSession]);

  const loadData = useCallback(async (authToken: string, silent: boolean) => {
    if (!silent) { setLoading(true); setDataError(null); }
    setDataWarning(null);
    const results = await Promise.allSettled([
      api<Plan[]>('/api/plans'),
      api<Sub[]>('/api/subs'),
      api<EventItem[]>('/api/activity'),
      api<Metric>('/api/metrics'),
      api<Merchant>('/api/merchant'),
      api<Settings>('/api/settings'),
      api<{ items: Notice[]; unread: number }>('/api/notifications'),
      api<ChainInfo>('/api/chain'),
      api<AccountInfo>('/api/account'),
      api<WalletInfo>('/api/wallet'),
      api<{ providers: Provider[] }>('/api/wallet/providers'),
      api<MySub[]>('/api/my/subs'),
      api<Overview>('/api/overview'),
    ]);
    // A late response from a previous session must never overwrite the current one.
    if (tokenRef.current !== authToken) return;
    const val = <T,>(index: number): T | null => {
      const result = results[index];
      return result.status === 'fulfilled' ? (result.value as T) : null;
    };
    const reason = (index: number) => {
      const result = results[index];
      return result.status === 'rejected' ? errorMessage(result.reason, 'Request failed') : '';
    };

    const snapshot = val<Overview>(12);
    if (snapshot) setOverview(snapshot);
    setOverviewError(reason(12) || null);
    const nextPlans = val<Plan[]>(0);
    const nextSubs = val<Sub[]>(1);
    const nextEvents = val<EventItem[]>(2);
    const nextMetric = val<Metric>(3);
    const nextMerchant = val<Merchant>(4);
    const nextSettings = val<Settings>(5);
    const nextNotices = val<{ items: Notice[]; unread: number }>(6);
    if (nextPlans) setPlans(nextPlans);
    if (nextSubs) setSubs(nextSubs);
    if (nextEvents) setRawEvents(nextEvents);
    if (nextMetric) setMetric(nextMetric);
    if (nextMerchant) setMerchant(nextMerchant);
    if (nextSettings) setSettings(nextSettings);
    if (nextNotices) { setNotifications(nextNotices.items || []); setUnread(Number(nextNotices.unread) || 0); }
    setChainInfo(val<ChainInfo>(7));
    setAccountInfo(val<AccountInfo>(8));
    const nextWallet = val<WalletInfo>(9);
    if (nextWallet) setWallet(nextWallet);
    else setWallet(null);
    const providerData = val<{ providers: Provider[] }>(10);
    if (providerData) setProviders(providerData.providers || []);
    const nextMySubs = val<MySub[]>(11);
    if (nextMySubs) setMySubs(nextMySubs);

    const coreFailures = [0, 1, 2, 3, 4].map(reason).filter(Boolean);
    if (coreFailures.length) {
      setDataError(`Some workspace data could not be refreshed: ${coreFailures[0]}`);
    } else if (!silent) {
      setDataError(null);
    }
    if (results[7].status === 'rejected') {
      setDataWarning('Stellar RPC is unreachable. On-chain state, receipts and diagnostics may be limited until connectivity returns.');
    } else if (nextMetric?.walletUnavailable) {
      setDataWarning('The live token balance is unavailable, so it is hidden. Saved workspace data remains available.');
    }
    setLoading(false);
    setBooted(true);
  }, []);

  const refresh = useCallback(async (silent = false) => {
    const current = tokenRef.current;
    if (!current) return;
    await loadData(current, silent);
  }, [loadData]);

  useEffect(() => {
    if (!token) { setBooted(true); setLoading(false); return undefined; }
    setBooted(false);
    void loadData(token, false);
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible' && tokenRef.current) void loadData(tokenRef.current, true);
    }, 45_000);
    return () => window.clearInterval(timer);
  }, [token, loadData]);

  const refreshNotifications = useCallback(async () => {
    if (!tokenRef.current) return;
    try {
      const data = await api<{ items: Notice[]; unread: number }>('/api/notifications');
      setNotifications(data.items || []);
      setUnread(Number(data.unread) || 0);
    } catch { /* silent — next poll retries */ }
  }, []);

  const refreshMySubs = useCallback(async (): Promise<MySub[]> => {
    if (!tokenRef.current) return [];
    try {
      const items = await api<MySub[]>('/api/my/subs');
      setMySubs(items || []);
      return items || [];
    } catch { return []; }
  }, []);

  const openWalletModal = useCallback((reason: WalletModalReason = 'merchant') => {
    setWalletModal({ open: true, reason });
  }, []);
  const closeWalletModal = useCallback(() => {
    setWalletModal((prev) => ({ ...prev, open: false }));
  }, []);

  const connect = useCallback(async (walletId: string): Promise<AuthProfile> => {
    let address = '';
    try {
      address = await connectWalletKit(walletId);
      const challenge = await api<{ message: string; expires: number }>('/api/auth/challenge', {
        method: 'POST', json: { addr: address }, auth: false,
      });
      const signature = await signMessageWithKit(challenge.message, address);
      const auth = await api<{ ok: boolean; token: string; addr: string }>('/api/auth', {
        method: 'POST', json: { addr: address, message: challenge.message, signature }, auth: false,
      });
      if (!auth?.token) throw new Error('The server did not return a session token.');
      let option: WalletOption | undefined;
      try { option = (await loadWalletOptions()).find((item) => item.id === walletId); } catch { /* name falls back to id */ }
      const nextProfile: AuthProfile = {
        address: auth.addr || address,
        providerId: walletId,
        providerName: option?.name || (walletId === 'ghostsig' ? 'GHOSTSIG passkey wallet' : walletId),
      };
      try {
        localStorage.setItem(TOKEN_KEY, auth.token);
        localStorage.setItem(PROFILE_KEY, JSON.stringify(nextProfile));
      } catch { /* private mode: session stays in memory */ }
      tokenRef.current = auth.token;
      profileRef.current = nextProfile;
      setProfile(nextProfile);
      setBooted(false);
      setToken(auth.token);
      return nextProfile;
    } catch (error) {
      const message = walletErrorMessage(error, 'Wallet connection failed');
      throw new Error(message);
    }
  }, []);

  const disconnect = useCallback(async () => {
    await disconnectWalletKit();
    clearSession();
    navigate('/');
  }, [clearSession]);

  const signXdr = useCallback(async (xdr: string): Promise<string> => {
    try {
      return await signXdrWithKit(xdr, profileRef.current?.address);
    } catch (error) {
      throw new Error(walletErrorMessage(error, 'Wallet signing failed'));
    }
  }, []);

  const markNotificationRead = useCallback(async (id?: string) => {
    const target = id ? notificationsRef.current.find((item) => item.id === id) : null;
    setNotifications((prev) => prev.map((item) => (!id || item.id === id ? { ...item, read: 1 } : item)));
    setUnread((prev) => {
      if (!id) return 0;
      return target && !target.read ? Math.max(0, prev - 1) : prev;
    });
    try {
      const res = await api<{ ok: boolean; unread: number }>('/api/notifications/read', { method: 'POST', json: id ? { id } : {} });
      if (typeof res?.unread === 'number') setUnread(res.unread);
    } catch {
      void refreshNotifications();
    }
  }, [refreshNotifications]);

  const saveSettings = useCallback(async (patch: Partial<Settings>): Promise<Settings> => {
    const updated = await api<Settings>('/api/settings', { method: 'PATCH', json: patch });
    setSettings(updated);
    void refresh(true);
    return updated;
  }, [refresh]);

  const saveWorkspace = useCallback(async (name: string): Promise<Merchant> => {
    const updated = await api<Merchant>('/api/merchant', { method: 'PATCH', json: { name } });
    setMerchant(updated);
    return updated;
  }, []);

  const createPlan = useCallback(async (draft: PlanDraft, onProgress: TxProgressHandler, id?: string): Promise<{ plan: Plan; tx: TxResult }> => {
    try {
      onProgress('preparing');
      const prepared = await api<{ xdr: string; chainId: number }>('/api/plans/prepare', { method: 'POST', json: { ...draft, id } });
      onProgress('signing');
      const signedXdr = await signXdr(prepared.xdr);
      onProgress('submitting');
      const created = await api<Plan & { tx: TxResult }>('/api/plans', {
        method: 'POST', json: { ...draft, signedXdr, chainId: prepared.chainId },
      });
      const tx = await resolveSubmittedTx(normalizeTx(created.tx), onProgress);
      const { tx: _tx, ...plan } = created;
      return { plan: plan as Plan, tx };
    } finally {
      void refresh(true);
      void refreshNotifications();
    }
  }, [signXdr, refresh, refreshNotifications]);

  const updatePlan = useCallback(async (id: string, patch: PlanPatch): Promise<Plan> => {
    const updated = await api<Plan>(`/api/plans/${encodeURIComponent(id)}`, { method: 'PATCH', json: patch });
    void refresh(true);
    return updated;
  }, [refresh]);

  const archivePlan = useCallback(async (id: string): Promise<Plan> => {
    const res = await api<{ ok: boolean; plan: Plan }>(`/api/plans/${encodeURIComponent(id)}/archive`, { method: 'POST', json: {} });
    void refresh(true);
    void refreshNotifications();
    return res.plan;
  }, [refresh, refreshNotifications]);

  const deletePlan = useCallback(async (id: string) => {
    const res = await api<{ ok: boolean; archived?: boolean; deleted?: boolean; reason?: string }>(`/api/plans/${encodeURIComponent(id)}`, { method: 'DELETE' });
    void refresh(true);
    return res;
  }, [refresh]);

  const startSubscription = useCallback(async (planId: string, email: string, onProgress: TxProgressHandler): Promise<SubscriptionResult> => {
    try {
      onProgress('preparing');
      const prepared = await api<{ xdr: string; chainId: number; planId: string; email: string }>('/api/checkout/prepare', {
        method: 'POST', json: { planId, email },
      });
      onProgress('signing');
      const signedXdr = await signXdr(prepared.xdr);
      onProgress('submitting');
      const done = await api<TxResult & { id: string; chainId: number }>('/api/checkout/complete', {
        method: 'POST', json: { signedXdr, planId, email, chainId: prepared.chainId },
      });
      const tx = await resolveSubmittedTx(normalizeTx(done), onProgress);
      return { subId: done.id, chainId: done.chainId, tx };
    } finally {
      void refresh(true);
      void refreshNotifications();
    }
  }, [signXdr, refresh, refreshNotifications]);

  const approveAllowance = useCallback(async (subId: string, onProgress: TxProgressHandler): Promise<TxResult> => {
    try {
      onProgress('preparing');
      const prepared = await api<{ xdr: string }>(`/api/sub/${encodeURIComponent(subId)}/approve/prepare`, { method: 'POST', json: {} });
      onProgress('signing');
      const signedXdr = await signXdr(prepared.xdr);
      onProgress('submitting');
      const submitted = await api<TxResult>(`/api/sub/${encodeURIComponent(subId)}/mandate`, { method: 'POST', json: { signedXdr } });
      return await resolveSubmittedTx(normalizeTx(submitted), onProgress);
    } finally {
      void refresh(true);
      void refreshNotifications();
    }
  }, [signXdr, refresh, refreshNotifications]);

  const chargeSubscription = useCallback(async (subId: string, onProgress: TxProgressHandler): Promise<ChargeResponse> => {
    try {
      onProgress('preparing');
      const res = await api<ChargeResponse>(`/api/sub/${encodeURIComponent(subId)}/charge`, { method: 'POST', json: {} });
      onProgress('submitting', { hash: res.hash });
      const tx = await resolveSubmittedTx(normalizeTx(res), onProgress);
      return { ...res, ...tx };
    } finally {
      void refresh(true);
      void refreshNotifications();
    }
  }, [refresh, refreshNotifications]);

  const cancelSubscription = useCallback(async (subId: string, onProgress: TxProgressHandler): Promise<TxResult> => {
    try {
      onProgress('preparing');
      const prepared = await api<{ xdr: string }>(`/api/sub/${encodeURIComponent(subId)}/cancel/prepare`, { method: 'POST', json: {} });
      onProgress('signing');
      const signedXdr = await signXdr(prepared.xdr);
      onProgress('submitting');
      const submitted = await api<TxResult>(`/api/sub/${encodeURIComponent(subId)}/cancel`, { method: 'POST', json: { signedXdr } });
      return await resolveSubmittedTx(normalizeTx(submitted), onProgress);
    } finally {
      void refresh(true);
      void refreshNotifications();
    }
  }, [signXdr, refresh, refreshNotifications]);

  const revokeAllowance = useCallback(async (subId: string, onProgress: TxProgressHandler): Promise<TxResult> => {
    try {
      onProgress('preparing');
      const prepared = await api<{ xdr: string }>(`/api/sub/${encodeURIComponent(subId)}/revoke-allowance/prepare`, { method: 'POST', json: {} });
      onProgress('signing');
      const signedXdr = await signXdr(prepared.xdr);
      onProgress('submitting');
      const submitted = await api<TxResult>(`/api/sub/${encodeURIComponent(subId)}/revoke-allowance`, { method: 'POST', json: { signedXdr } });
      return await resolveSubmittedTx(normalizeTx(submitted), onProgress);
    } finally {
      void refresh(true);
      void refreshNotifications();
    }
  }, [signXdr, refresh, refreshNotifications]);

  const checkTx = useCallback(async (hash: string): Promise<TxResult> => {
    const result = await pollTransaction(hash, { attempts: 8, intervalMs: 1500 });
    if (result.state === 'confirmed' || result.state === 'failed') {
      void refresh(true);
      void refreshNotifications();
    }
    return result;
  }, [refresh, refreshNotifications]);

  const fetchReceipts = useCallback(async (): Promise<Receipt[] | null> => {
    try {
      const items = await api<Receipt[]>('/api/receipts');
      return Array.isArray(items) ? items : null;
    } catch { return null; }
  }, []);

  const events = useMemo(() => normalizeActivity(rawEvents, plans, subs), [rawEvents, plans, subs]);

  const value = useMemo<RenewContextValue>(() => ({
    token,
    profile,
    address: profile?.address || '',
    isAuthed: Boolean(token),
    booted,
    loading,
    dataError,
    dataWarning,
    plans,
    subs,
    mySubs,
    rawEvents,
    events,
    metric,
    overview,
    overviewError,
    merchant,
    wallet,
    settings,
    notifications,
    unread,
    chainInfo,
    accountInfo,
    providers,
    walletModal,
    openWalletModal,
    closeWalletModal,
    connect,
    disconnect,
    signXdr,
    refresh,
    refreshNotifications,
    refreshMySubs,
    markNotificationRead,
    saveSettings,
    saveWorkspace,
    createPlan,
    updatePlan,
    archivePlan,
    deletePlan,
    startSubscription,
    approveAllowance,
    chargeSubscription,
    cancelSubscription,
    revokeAllowance,
    checkTx,
    fetchReceipts,
  }), [
    token, profile, booted, loading, dataError, dataWarning, plans, subs, mySubs, rawEvents, events,
    metric, overview, overviewError, merchant, wallet, settings, notifications, unread, chainInfo, accountInfo, providers, walletModal,
    openWalletModal, closeWalletModal, connect, disconnect, signXdr, refresh, refreshNotifications, refreshMySubs,
    markNotificationRead, saveSettings, saveWorkspace, createPlan, updatePlan, archivePlan, deletePlan,
    startSubscription, approveAllowance, chargeSubscription, cancelSubscription, revokeAllowance, checkTx, fetchReceipts,
  ]);

  return <RenewContext.Provider value={value}>{children}</RenewContext.Provider>;
}
