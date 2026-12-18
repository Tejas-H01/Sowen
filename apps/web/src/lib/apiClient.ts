import type {
  ApiErrorCode,
  ApiErrorDetailSchema,
  ApiErrorResponse,
  ApiSuccessResponse,
  AuthSessionData,
} from '@sowen/contracts';
import type { z } from 'zod';
import { useAuthStore } from '../stores/authStore';

export type ApiErrorDetail = z.infer<typeof ApiErrorDetailSchema>;

export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: ApiErrorCode;
  public readonly details?: ApiErrorDetail[];

  constructor(
    status: number,
    code: ApiErrorCode,
    message: string,
    details?: ApiErrorDetail[],
  ) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
    if (details) {
      this.details = details;
    }
  }
}

export function getCookieValue(name: string): string | null {
  if (typeof document === 'undefined') {
    return null;
  }
  const cookies = document.cookie.split(';');
  for (const part of cookies) {
    const trimmed = part.trim();
    if (trimmed.startsWith(`${name}=`)) {
      return decodeURIComponent(trimmed.slice(name.length + 1));
    }
  }
  return null;
}

let inFlightRefresh: Promise<string | null> | null = null;

export async function refreshSessionSingleFlight(): Promise<string | null> {
  if (inFlightRefresh) {
    return inFlightRefresh;
  }

  inFlightRefresh = (async () => {
    const csrfToken = getCookieValue('sowen_csrf');
    if (!csrfToken) {
      useAuthStore.getState().clearSession();
      return null;
    }

    try {
      const response = await fetch('/api/v1/auth/refresh', {
        method: 'POST',
        credentials: 'include',
        headers: {
          'X-CSRF-Token': csrfToken,
        },
      });

      const payload = (await response.json()) as
        | ApiSuccessResponse<AuthSessionData>
        | ApiErrorResponse;

      if (!response.ok || !payload.ok) {
        useAuthStore.getState().clearSession();
        return null;
      }

      useAuthStore.getState().setSession(payload.data.user, payload.data.accessToken);
      return payload.data.accessToken;
    } catch {
      useAuthStore.getState().clearSession();
      return null;
    } finally {
      inFlightRefresh = null;
    }
  })();

  return inFlightRefresh;
}

const NO_RETRY_AUTH_PATHS = new Set([
  '/api/v1/auth/login',
  '/api/v1/auth/register',
  '/api/v1/auth/refresh',
  '/api/v1/auth/logout',
]);

export async function apiRequest<T>(
  path: string,
  init: RequestInit = {},
  options: { skipAuthRetry?: boolean } = {},
): Promise<T> {
  const execute = async (tokenOverride?: string | null): Promise<Response> => {
    const headers = new Headers(init.headers);
    if (init.body && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }

    const token =
      tokenOverride !== undefined ? tokenOverride : useAuthStore.getState().accessToken;
    if (token && !headers.has('Authorization')) {
      headers.set('Authorization', `Bearer ${token}`);
    }

    if (path.startsWith('/api/v1/auth/refresh') || path.startsWith('/api/v1/auth/logout')) {
      const csrf = getCookieValue('sowen_csrf');
      if (csrf && !headers.has('X-CSRF-Token')) {
        headers.set('X-CSRF-Token', csrf);
      }
    }

    return fetch(path, {
      ...init,
      headers,
      credentials: 'include',
    });
  };

  let response = await execute();

  if (
    response.status === 401 &&
    !options.skipAuthRetry &&
    !NO_RETRY_AUTH_PATHS.has(path)
  ) {
    const newToken = await refreshSessionSingleFlight();
    if (newToken) {
      response = await execute(newToken);
    }
  }

  const payload = (await response.json()) as ApiSuccessResponse<T> | ApiErrorResponse;

  if (!response.ok || !payload.ok) {
    if (!payload.ok) {
      throw new ApiClientError(
        response.status,
        payload.error.code,
        payload.error.message,
        payload.error.details,
      );
    }
    throw new ApiClientError(response.status, 'INTERNAL_ERROR', 'Unexpected API error');
  }

  return payload.data;
}
