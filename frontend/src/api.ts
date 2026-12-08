import type { ApiError, User } from './types';

const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:4000/api';

export class ApiRequestError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiRequestError';
    this.status = status;
  }
}

export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = localStorage.getItem('findloc-token');
  const headers = new Headers();
  if (token) headers.set('Authorization', `Bearer ${token}`);
  new Headers(options.headers).forEach((value, key) => headers.set(key, value));
  if (options.body instanceof FormData) headers.delete('Content-Type');
  else if (!headers.has('Content-Type')) headers.set('Content-Type', 'application/json');

  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    headers,
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({} as ApiError)) as ApiError;
    throw new ApiRequestError(body.error ?? 'Permintaan gagal. Coba lagi.', response.status);
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

export async function apiBlob(path: string): Promise<Blob> {
  const token = localStorage.getItem('findloc-token');
  const headers = new Headers();
  if (token) headers.set('Authorization', `Bearer ${token}`);
  const response = await fetch(`${API_URL}${path}`, { headers });
  if (!response.ok) {
    const body = await response.json().catch(() => ({} as ApiError)) as ApiError;
    throw new ApiRequestError(body.error ?? 'Berkas tidak dapat dimuat.', response.status);
  }
  return response.blob();
}

export function mediaUrl(path: string | null | undefined): string | undefined {
  if (!path) return undefined;
  if (/^https?:\/\//i.test(path)) return path;
  return new URL(path, new URL(API_URL, window.location.origin)).toString();
}

export function saveSession(token: string, user: User): void {
  localStorage.setItem('findloc-token', token);
  localStorage.setItem('findloc-user', JSON.stringify(user));
  window.dispatchEvent(new Event('findloc-session-change'));
}

export function clearSession(): void {
  localStorage.removeItem('findloc-token');
  localStorage.removeItem('findloc-user');
  window.dispatchEvent(new Event('findloc-session-change'));
}

export function getSessionUser(): User | null {
  const rawUser = localStorage.getItem('findloc-user');
  if (!rawUser) return null;
  try {
    return JSON.parse(rawUser) as User;
  } catch {
    clearSession();
    return null;
  }
}

export function formatRupiah(amount: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(amount);
}
