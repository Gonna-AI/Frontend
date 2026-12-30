/**
 * The HIVE API client of the dashboard. Every screen reaches the API through this file, so attaching the real
 * backend is a change here and in the resource definitions, never in a screen.
 *
 * Base URL: `VITE_HIVE_API_URL` when set, otherwise `/hive-api`, a same-origin proxy (netlify.toml in production,
 * vite.config.ts in development) to the HIVE API. Same-origin means no CORS and no API host in the bundle.
 *
 * Credentials: none yet. The HIVE API accepts a bearer API key or a user session token; a key must never be put
 * into a browser bundle, so credentialed calls wait for a user token (`setHiveToken`) from the sign-in flow.
 * Until then only the public operations are called (health, readiness, the OpenAPI and AsyncAPI documents).
 */

export const HIVE_API_VERSION = '2026-11-01';

import { useEffect, useState, useSyncExternalStore } from 'react';

const BASE = ((import.meta.env.VITE_HIVE_API_URL as string | undefined) ?? '/hive-api').replace(/\/+$/, '');

let tokenProvider: (() => string | null | Promise<string | null>) | null = null;

/** Called by the sign-in flow once HIVE user sessions exist. */
export function setHiveToken(provider: typeof tokenProvider) {
  tokenProvider = provider;
  if (!provider) tenantName = '';
  epoch += 1;
  listeners.forEach((l) => l());
}

let tenantName = '';
let epoch = 0;
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};

/** Whether a key is connected; screens redraw when that changes. */
export function useConnected(): boolean {
  return useSyncExternalStore(subscribe, hasHiveCredentials);
}

export function useTenantName(): string {
  return useSyncExternalStore(subscribe, () => tenantName);
}

/** Connects with a key after checking it against the API. Returns the refusing status, or 0 when connected. */
export async function connectHive(key: string): Promise<number> {
  // Checked before any screen is told: a refused key must not flash the dashboard into the connected state.
  const accepted = (r: ProbeResult) => (r.status >= 200 && r.status < 300) || r.status === 403;
  const tenant = await probeHive('/v1/tenants/current', false, key);
  // The tenant record can be unavailable on its own (no directory), so the key's permissions settle it then.
  const check = accepted(tenant) || tenant.status === 401 ? tenant : await probeHive('/v1/me/permissions', false, key);
  if (!accepted(check)) return check.status || -1;
  let name = '';
  try {
    const body = JSON.parse(tenant.body) as { name?: string; display_name?: string };
    name = tenant.status === 200 ? String(body.name ?? body.display_name ?? '') : '';
  } catch {
    /* no tenant record */
  }
  tenantName = name;
  setHiveToken(() => key);
  return 0;
}

/** `METHOD /path/{template}` of every operation the API publishes, or null while unknown. */
export function useServed(): Set<string> | null {
  const [served, setServed] = useState<Set<string> | null>(servedCache);
  useEffect(() => {
    if (servedCache) return;
    let live = true;
    void fetchOpenApi().then((doc) => {
      if (!doc?.paths) return;
      servedCache = new Set(Object.entries(doc.paths).flatMap(([path, item]) => Object.keys(item).map((m) => `${m.toUpperCase()} ${path}`)));
      if (live) setServed(servedCache);
    });
    return () => {
      live = false;
    };
  }, []);
  return served;
}
let servedCache: Set<string> | null = null;

export function hasHiveCredentials(): boolean {
  return tokenProvider !== null;
}

/** A problem response of the HIVE API (application/problem+json). */
export class HiveProblem extends Error {
  constructor(
    public status: number,
    public code: string,
    public title: string,
    public detail?: string,
    public requestId?: string,
  ) {
    super(`${status} ${code}: ${detail ?? title}`);
  }
}

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'PUT' | 'DELETE';
  body?: unknown;
  query?: Record<string, string | number | boolean | undefined>;
  /** Makes a create or action safe to retry. */
  idempotencyKey?: string;
  /** The version (ETag) the client read, for updates. */
  ifMatch?: string;
  signal?: AbortSignal;
  /** Public operations need no credentials. */
  public?: boolean;
}

export async function hiveRequest<T>(path: string, opts: RequestOptions = {}): Promise<T> {
  const url = new URL(BASE + path, window.location.origin);
  for (const [k, v] of Object.entries(opts.query ?? {})) if (v !== undefined) url.searchParams.set(k, String(v));
  const headers: Record<string, string> = { Accept: 'application/json', 'Hive-Version': HIVE_API_VERSION };
  if (!opts.public) {
    const token = tokenProvider ? await tokenProvider() : null;
    if (!token) throw new HiveProblem(401, 'unauthenticated', 'Not connected', 'This dashboard is not connected to a HIVE tenant yet.');
    headers.Authorization = `Bearer ${token}`;
  }
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
  if (opts.idempotencyKey) headers['Idempotency-Key'] = opts.idempotencyKey;
  if (opts.ifMatch) headers['If-Match'] = opts.ifMatch;

  const res = await fetch(url.toString(), {
    method: opts.method ?? 'GET',
    headers,
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
    signal: opts.signal,
    credentials: 'omit',
  });
  if (!res.ok) {
    let p: { code?: string; title?: string; detail?: string; request_id?: string } = {};
    try {
      p = await res.json();
    } catch {
      /* not a problem document */
    }
    const fields = (p as { errors?: { pointer?: string; field?: string; detail?: string; message?: string; code?: string }[] }).errors;
    const more = fields?.map((e) => `${e.pointer ?? e.field ?? ''} ${e.detail ?? e.message ?? e.code ?? ''}`.trim()).join('; ');
    throw new HiveProblem(res.status, p.code ?? 'unavailable', p.title ?? res.statusText, more ? `${p.detail ?? ''} (${more})` : p.detail, p.request_id ?? res.headers.get('Hive-Request-Id') ?? undefined);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

export interface ProbeResult {
  /** 0 when the request never got an answer. */
  status: number;
  ms: number;
  body: string;
}

/** One GET, reported as it came back (status, time, body), for the live calls page. The key is sent only when the operation needs it. */
export async function probeHive(path: string, isPublic: boolean, key?: string): Promise<ProbeResult> {
  const headers: Record<string, string> = { Accept: 'application/json', 'Hive-Version': HIVE_API_VERSION };
  const token = key ?? (!isPublic && tokenProvider ? await tokenProvider() : null);
  if (token) headers.Authorization = `Bearer ${token}`;
  const t0 = performance.now();
  try {
    const res = await fetch(BASE + path, { headers, credentials: 'omit', cache: 'no-store', signal: AbortSignal.timeout(15_000) });
    const text = await res.text();
    let body = text;
    try {
      body = JSON.stringify(JSON.parse(text), null, 2);
    } catch {
      /* not JSON */
    }
    return { status: res.status, ms: Math.round(performance.now() - t0), body };
  } catch {
    return { status: 0, ms: Math.round(performance.now() - t0), body: '' };
  }
}

/* ---------- the public operations, live today ---------- */

export interface HiveHealth {
  status: 'ok' | 'unavailable';
}

export interface HiveStatus {
  reachable: boolean;
  /** Liveness: the process answers. */
  live: boolean;
  /** Readiness: its database answers too. */
  ready: boolean;
  version?: string;
  operations?: number;
  events?: number;
  checkedAt: Date;
  latencyMs?: number;
}

async function timed<T>(fn: () => Promise<T>): Promise<[T | null, number]> {
  const t0 = performance.now();
  try {
    const v = await fn();
    return [v, Math.round(performance.now() - t0)];
  } catch {
    return [null, Math.round(performance.now() - t0)];
  }
}

interface OpenApiDoc {
  info?: { version?: string };
  paths?: Record<string, Record<string, unknown>>;
}

let docCache: Promise<OpenApiDoc | null> | null = null;
/** The public OpenAPI document of the latest released version (cached for the page's lifetime). */
export function fetchOpenApi(): Promise<OpenApiDoc | null> {
  docCache ??= hiveRequest<OpenApiDoc>('/v1/openapi.json', { public: true }).catch(() => {
    docCache = null;
    return null;
  });
  return docCache;
}

export async function fetchHiveStatus(signal?: AbortSignal): Promise<HiveStatus> {
  const [health, latencyMs] = await timed(() => hiveRequest<HiveHealth>('/v1/health', { public: true, signal }));
  if (!health) return { reachable: false, live: false, ready: false, checkedAt: new Date(), latencyMs };
  const [ready] = await timed(async () => {
    const r = await fetch(`${BASE}/readyz`, { signal, credentials: 'omit' });
    return r.ok;
  });
  const doc = await fetchOpenApi();
  let operations: number | undefined;
  if (doc?.paths) operations = Object.values(doc.paths).reduce((n, item) => n + Object.keys(item).filter((m) => ['get', 'post', 'put', 'patch', 'delete'].includes(m)).length, 0);
  return { reachable: true, live: health.status === 'ok', ready: Boolean(ready), version: doc?.info?.version, operations, checkedAt: new Date(), latencyMs };
}

/** The current ETag of a record, for the If-Match of an update or delete. */
export async function readEtag(path: string): Promise<string | undefined> {
  const token = tokenProvider ? await tokenProvider() : null;
  if (!token) return undefined;
  const res = await fetch(BASE + path, { headers: { 'Hive-Version': HIVE_API_VERSION, Authorization: `Bearer ${token}` }, credentials: 'omit', cache: 'no-store' });
  return res.headers.get('ETag') ?? undefined;
}
