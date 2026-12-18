import type { ApiErrorResponse } from '@kiracim/shared';
import { ApiClientError } from './api-errors';

function getApiBaseUrl(): string {
  const proc = process as { env?: Record<string, string | undefined> };
  const url = proc.env?.['EXPO_PUBLIC_API_URL'];
  return typeof url === 'string' && url.length > 0 ? url : 'http://localhost:3000';
}

export const API_BASE_URL = getApiBaseUrl();

export async function parseError(res: Response): Promise<ApiClientError> {
  try {
    const raw = (await res.json()) as unknown;
    if (
      typeof raw === 'object' &&
      raw !== null &&
      'error' in raw &&
      typeof (raw as ApiErrorResponse).error?.code === 'string' &&
      typeof (raw as ApiErrorResponse).error?.message === 'string'
    ) {
      const data = raw as ApiErrorResponse;
      return new ApiClientError(res.status, data.error.code, data.error.message);
    }
  } catch {
    // JSON ayrıştırma başarısız
  }
  return new ApiClientError(res.status, 'INTERNAL_ERROR', 'Sunucu yanıtı okunamadı.');
}

function isRetryableNetworkError(err: unknown): boolean {
  if (err instanceof ApiClientError) return false;
  if (err instanceof DOMException && err.name === 'AbortError') return false;
  return err instanceof TypeError || (err instanceof Error && err.message.includes('Network'));
}

export interface FetchJsonOptions {
  signal?: AbortSignal;
  retries?: number;
}

export async function fetchJson<T>(
  path: string,
  init: RequestInit,
  options: FetchJsonOptions = {},
): Promise<T> {
  const retries = options.retries ?? 2;
  let attempt = 0;

  while (true) {
    try {
      const res = await fetch(`${API_BASE_URL}${path}`, {
        ...init,
        signal: options.signal,
        headers: {
          'Content-Type': 'application/json',
          ...(init.headers ?? {}),
        },
      });
      if (!res.ok) {
        throw await parseError(res);
      }
      return (await res.json()) as T;
    } catch (err) {
      if (options.signal?.aborted) {
        throw new ApiClientError(0, 'REQUEST_ABORTED', 'İstek iptal edildi.');
      }
      if (attempt >= retries || !isRetryableNetworkError(err)) {
        throw err;
      }
      attempt += 1;
      const delayMs = 300 * 2 ** (attempt - 1);
      await new Promise<void>((resolve) => {
        setTimeout(resolve, delayMs);
      });
    }
  }
}
