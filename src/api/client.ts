import { HttpError, OfflineError } from './errors';
import { API_BASE_URL } from './config';
import type { ApiError, TokenResponse } from './types';

/**
 * Cliente HTTP da FieldOps API.
 *
 * O access token vive em memória; o refresh token fica no SecureStore (ver
 * `src/auth/session.ts`). Ao receber 401 o cliente renova **uma vez** e repete a
 * requisição original — a renovação acontece aqui dentro, antes de qualquer
 * tratamento de erro de tela, para que o usuário não seja derrubado para o login
 * quando a sessão ainda podia ser salva.
 */

export { HttpError, OfflineError };

type Tokens = { accessToken: string; refreshToken: string };

let accessToken: string | null = null;
let refreshToken: string | null = null;
let onTokensRenewed: ((tokens: Tokens) => void) | null = null;
let onSessionLost: (() => void) | null = null;
/** `offline`: a renovação não chegou ao servidor — a sessão não foi recusada. */
type RefreshResult = 'renewed' | 'rejected' | 'offline';
let refreshInFlight: Promise<RefreshResult> | null = null;

export function setTokens(tokens: Tokens | null): void {
  accessToken = tokens?.accessToken ?? null;
  refreshToken = tokens?.refreshToken ?? null;
}

export function getAccessToken(): string | null {
  return accessToken;
}

export function configureClient(handlers: {
  onTokensRenewed: (tokens: Tokens) => void;
  onSessionLost: () => void;
}): void {
  onTokensRenewed = handlers.onTokensRenewed;
  onSessionLost = handlers.onSessionLost;
}

/**
 * Tempo máximo de uma requisição. Sem limite, um upload que trava no meio (app em segundo
 * plano, rede móvel instável) nunca resolve nem rejeita: a sincronização ficava presa em
 * "sincronizando" e as rodadas seguintes eram ignoradas. Estourar o tempo vira falha de
 * rede, que a fila já trata como transitória e tenta de novo.
 */
const TIMEOUT_MS = 30_000;
const UPLOAD_TIMEOUT_MS = 120_000;

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function parseError(response: Response): Promise<HttpError> {
  let body: ApiError | null = null;
  try {
    body = (await response.json()) as ApiError;
  } catch {
    body = null;
  }
  return new HttpError(response.status, body, body?.message ?? `Erro ${response.status}`);
}

/** Renova o par de tokens. Concorrentes compartilham a mesma tentativa. */
async function refreshTokens(): Promise<RefreshResult> {
  if (refreshInFlight) return refreshInFlight;
  if (!refreshToken) return 'rejected';

  refreshInFlight = (async () => {
    try {
      let response: Response;
      try {
        response = await fetchWithTimeout(
          `${API_BASE_URL}/auth/refresh`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ refreshToken }),
          },
          TIMEOUT_MS,
        );
      } catch {
        return 'offline';
      }
      if (response.status === 401 || response.status === 403) return 'rejected';
      if (!response.ok) return 'offline';
      const tokens = (await response.json()) as TokenResponse;
      accessToken = tokens.accessToken;
      refreshToken = tokens.refreshToken;
      onTokensRenewed?.({ accessToken: tokens.accessToken, refreshToken: tokens.refreshToken });
      return 'renewed';
    } catch {
      return 'offline';
    } finally {
      refreshInFlight = null;
    }
  })();

  return refreshInFlight;
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  /** Corpo multipart pronto; quando presente, `body` é ignorado. */
  form?: FormData;
  query?: Record<string, string | number | boolean | null | undefined>;
  /** Rotas de autenticação não levam Bearer nem disparam renovação. */
  anonymous?: boolean;
}

function buildUrl(path: string, query?: RequestOptions['query']): string {
  const url = `${API_BASE_URL}${path}`;
  if (!query) return url;
  const params = Object.entries(query)
    .filter(([, v]) => v !== null && v !== undefined && v !== '')
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
  return params.length ? `${url}?${params.join('&')}` : url;
}

export async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = 'GET', body, form, query, anonymous = false } = options;
  const url = buildUrl(path, query);

  const send = async (): Promise<Response> => {
    const headers: Record<string, string> = {};
    if (!anonymous && accessToken) headers.Authorization = `Bearer ${accessToken}`;
    if (form) {
      // Deixamos o fetch definir o boundary do multipart.
    } else if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }

    try {
      return await fetchWithTimeout(
        url,
        { method, headers, body: form ?? (body !== undefined ? JSON.stringify(body) : undefined) },
        form ? UPLOAD_TIMEOUT_MS : TIMEOUT_MS,
      );
    } catch {
      throw new OfflineError();
    }
  };

  let response = await send();

  if (response.status === 401 && !anonymous) {
    const renewal = await refreshTokens();
    if (renewal === 'renewed') {
      response = await send();
    } else if (renewal === 'offline') {
      // Queda de rede no meio da renovação não é sessão inválida: não deslogar.
      throw new OfflineError();
    } else {
      onSessionLost?.();
      throw await parseError(response);
    }
  }

  if (!response.ok) throw await parseError(response);

  if (response.status === 204) return undefined as T;
  const text = await response.text();
  if (!text) return undefined as T;
  return JSON.parse(text) as T;
}
