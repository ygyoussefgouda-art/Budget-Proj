import { t, tServer } from './i18n';

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public code?: string,
  ) {
    super(message);
  }
}

type Method = 'GET' | 'POST' | 'PUT' | 'DELETE';

const CSRF = { 'X-Requested-With': 'budget-me' };

/** Today's date on this phone, so "due today" follows the user's clock, not the server's timezone. */
const localDate = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

export async function api<T = unknown>(path: string, method: Method = 'GET', body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method,
      credentials: 'same-origin',
      headers: {
        'X-Local-Date': localDate(),
        ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        // Proves the request comes from this app (the server refuses writes without it: CSRF defence).
        ...(method !== 'GET' ? CSRF : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(0, t('Cannot reach the server. Check your connection.'));
  }
  // nginx answers these while the app behind it restarts: nothing was saved, the same as no connection (6.2.0).
  if ((res.status === 502 || res.status === 503) && !res.headers.get('content-type')?.includes('json'))
    throw new ApiError(0, t('Cannot reach the server. Check your connection.'));
  if (res.status === 204) return undefined as T;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    let msg = tServer(data.error ?? `Request failed (${res.status}).`);
    // Server crash: show a short reference so the owner can find it in the server log.
    if (typeof data.requestId === 'string') msg += ` (${t('ref.')} ${data.requestId.slice(0, 8)})`;
    throw new ApiError(res.status, msg, data.code);
  }
  return data as T;
}

export type ConfirmFn = (title: string, message: string, action?: string, cancel?: string) => Promise<boolean>;

/**
 * Saves, and if the server answers with a soft warning (duplicate, more than
 * owed...), asks the user and retries with ?force=1. Returns the saved item,
 * or false if the user cancelled.
 */
export async function saveWithConfirm<T = unknown>(
  path: string,
  method: Method,
  body: unknown,
  confirm: ConfirmFn,
): Promise<T | false> {
  try {
    return await api<T>(path, method, body);
  } catch (e) {
    if (e instanceof ApiError && e.code === 'confirm') {
      const ok = await confirm(t('Please check'), e.message, t('Save anyway'));
      if (!ok) return false;
      return await api<T>(`${path}${path.includes('?') ? '&' : '?'}force=1`, method, body);
    }
    throw e;
  }
}

/** Uploads (or replaces) the receipt of an expense. */
export const uploadReceipt = async (expenseId: number, file: Blob) => void (await uploadFile(`/expenses/${expenseId}/receipt`, file));
/** 3.0.0: the transfer screenshot of a loan request (e.g. shared from InstaPay). */
export const uploadLoanProof = async (requestId: number, file: Blob) => void (await uploadFile(`/loan-requests/${requestId}/proof`, file));
export const loanProofUrl = (requestId: number, version = '') => `/api/loan-requests/${requestId}/proof${version ? `?v=${version}` : ''}`;

/** 3.11: the cropped profile picture; returns its new address. */
export const uploadAvatar = async (file: Blob) => ((await uploadFile('/me/avatar', file)) as { avatarUrl: string }).avatarUrl;

async function uploadFile(path: string, file: Blob): Promise<unknown> {
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method: 'PUT',
      credentials: 'same-origin',
      headers: { 'Content-Type': file.type || 'application/octet-stream', ...CSRF },
      body: file,
    });
  } catch {
    throw new ApiError(0, t('Cannot reach the server. Check your connection.'));
  }
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new ApiError(res.status, tServer(data.error ?? `Upload failed (${res.status}).`), data.code);
  }
  return res.json().catch(() => ({}));
}

export const receiptUrl = (expenseId: number, version = '') => `/api/expenses/${expenseId}/receipt${version ? `?v=${version}` : ''}`;
