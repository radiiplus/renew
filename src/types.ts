export type BillingInterval = 'Weekly' | 'Monthly' | 'Yearly';

export type Plan = {
  id: string;
  name: string;
  amount: number;
  currency: string;
  interval: BillingInterval | string;
  cycles: number;
  subscribers: number;
  status: 'Active' | 'Archived' | string;
  chain_id?: number | null;
};

export type Sub = {
  id: string;
  plan: string;
  mail: string;
  state: 'Active' | 'Pending' | 'Cancelled' | string;
  next: string;
  used: number;
  chain_id?: number | null;
  subscriber?: string | null;
};

export type MySub = Sub & { plan: Plan | null };

export type EventItem = {
  id: string;
  kind: string;
  title: string;
  detail: string;
  amount: string;
  time: string;
  hash: string;
};

export type Metric = {
  mrr: number;
  subs: number;
  rate: number;
  bal: number | null;
  cur: string;
  net?: string;
  collected: number;
  confirmedCharges: number;
  activePlans: number;
  failedCharges: number;
  walletUnavailable?: boolean;
  xlm?: number | null;
};

export type Merchant = { name: string; role: string; tag: string };

export type Overview = {
  updated: string;
  merchant: Merchant;
  plans: Plan[];
  subs: Sub[];
  activity: EventItem[];
  upcoming: Sub[];
  metrics: Metric & { draftPlans: number; archivedPlans: number; dueCharges: number; scheduledCharges: number; pendingSubs: number };
};

export type Provider = { id: string; name: string; kind: string };

export type Settings = { network: string; rpc: string; contract: string; token: string; signer: string };

export type Notice = { id: string; title: string; detail: string; read: number; created: string };

export type Receipt = { id: string; hash: string; kind: string; ledger: number; data: string; time: string };

export type WalletInfo = {
  addr: string;
  net?: string;
  bal: number | null;
  cur?: string;
  xlm?: number | null;
  classic?: number | null;
  sac?: number | null;
  balanceSource?: 'sac' | 'classic' | null;
  unavailable?: boolean;
};

export type ChainInfo = {
  ok: boolean;
  rpc: string;
  network: string;
  contract: boolean;
  keeper: boolean;
  model: string;
};

export type AccountInfo = { ok: boolean; account: string; model: string; methods: string[] };

export type OnChainMandate = {
  sub?: string;
  chainId?: number;
  available: boolean;
  exists?: boolean;
  reason?: string;
  id?: number;
  mandate?: {
    subscriber: string;
    merchant: string;
    token: string;
    amount: number;
    intervalSeconds: number;
    nextBillingAt: string;
    cyclesCompleted: number;
    maxCycles: number;
    active: boolean;
  };
  allowanceRaw?: string | null;
  allowance?: number | null;
};

export type SessionLookup = {
  available: boolean;
  exists: boolean;
  delegate: string;
  reason?: string;
  session?: { expires: number; expiresAt: string; cap: number; spent: number; remaining: number; expired: boolean };
};

export type Diagnostics = {
  checkedAt: string;
  rpc: { url: string; ok: boolean; status?: string; latestLedger?: number; protocolVersion?: string; error?: string };
  contract: { id: string; configured: boolean; responds: boolean; probe?: string; error?: string };
  keeper: { configured: boolean; valid: boolean };
  account: { id: string; configured: boolean; responds: boolean; owner?: string; error?: string };
};

export type TxState = 'confirmed' | 'failed' | 'pending';
export type TxResult = { ok?: boolean; hash: string; state: TxState | 'submitted'; ledger?: number; [key: string]: unknown };

export type ProgressPhase = 'preparing' | 'signing' | 'submitting' | 'confirming' | 'confirmed' | 'pending';

export type TxProgress = { phase: ProgressPhase; hash?: string; ledger?: number };

export type AuthProfile = { address: string; providerId: string; providerName: string };

export type PlanDraft = { name: string; amount: number; interval: BillingInterval; cycles: number };
export type PlanPatch = { name?: string; interval?: BillingInterval; cycles?: number };

export type Route =
  | { name: 'overview' }
  | { name: 'plans' }
  | { name: 'plan'; id: string }
  | { name: 'subscribers' }
  | { name: 'subscriber'; id: string }
  | { name: 'collections' }
  | { name: 'activity'; id?: string }
  | { name: 'settings'; tab?: string }
  | { name: 'wallet' }
  | { name: 'checkout'; planId: string }
  | { name: 'portal' }
  | { name: 'portal-sub'; id: string };
