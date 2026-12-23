export const API_BASE: string =
  (import.meta.env.VITE_API_URL as string | undefined) ||
  (import.meta.env.DEV
    ? (typeof window !== 'undefined' && window.location.hostname === '127.0.0.1' ? 'http://127.0.0.1:8787' : 'http://localhost:8787')
    : '');

export class ApiError extends Error {
  status: number;
  payload: unknown;
  constructor(message: string, status: number, payload?: unknown) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.payload = payload;
  }
}

type UnauthorizedHandler = () => void;
let unauthorizedHandler: UnauthorizedHandler | null = null;
export function setUnauthorizedHandler(handler: UnauthorizedHandler | null) {
  unauthorizedHandler = handler;
  return () => { if (unauthorizedHandler === handler) unauthorizedHandler = null; };
}

export type ApiInit = Omit<RequestInit, 'body'> & { json?: unknown; auth?: boolean; body?: BodyInit | null };

export async function api<T>(path: string, init: ApiInit = {}): Promise<T> {
  const { json, auth = true, headers: rawHeaders, ...rest } = init;
  const headers = new Headers(rawHeaders);
  if (json !== undefined) headers.set('content-type', 'application/json');
  if (auth) {
    const token = typeof localStorage !== 'undefined' ? localStorage.getItem('renew-token') : null;
    if (token) headers.set('authorization', `Bearer ${token}`);
  }
  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, { ...rest, headers, body: json !== undefined ? JSON.stringify(json) : rest.body });
  } catch {
    throw new ApiError('Renew API is unreachable. Check that the API server is running.', 0);
  }
  const text = await response.text();
  let payload: unknown = null;
  if (text) { try { payload = JSON.parse(text); } catch { payload = text; } }
  if (!response.ok) {
    const record = (payload && typeof payload === 'object' ? payload : {}) as { error?: string; message?: string };
    const message = record.error || record.message || `Request failed (${response.status})`;
    if (response.status === 401 && auth) unauthorizedHandler?.();
    throw new ApiError(message, response.status, payload);
  }
  return payload as T;
}
