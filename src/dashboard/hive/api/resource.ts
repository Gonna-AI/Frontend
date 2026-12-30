import { useCallback, useEffect, useRef, useState } from 'react';

import { FROM_API } from '../workspace/screens/live';
import { hiveRequest, HiveProblem, useConnected, useServed } from './client';

/** A record shown by the dashboard. Every HIVE object has an `id` with its type prefix. */
export type Row = { id: string } & Record<string, unknown>;

/**
 * One HIVE resource as the dashboard uses it: where it lives in the API, which operations read and change it,
 * and the placeholder records shown until the API is attached. The names are the catalog's: `object` and
 * `path` are the resource row, `list` and `get` are operationIds.
 */
export interface ResourceDef<T extends Row = Row> {
  object: string;
  /** The collection path, e.g. `/v1/work-orders`. */
  path: string;
  /** The module that owns the resource (catalog owner), for tracing a screen to the backend. */
  owner: string;
  list: string;
  get?: string;
  /** Placeholder records in the shape the API will return. */
  fixture: T[];
  /** Reads the rows from a public operation (no credentials), e.g. the published OpenAPI document. */
  loadPublic?: (signal: AbortSignal) => Promise<T[]>;
  /** Maps an API object to the row the screen draws, when the shapes differ. */
  fromApi?: (o: Record<string, unknown>) => T;
}

/** `unserved`: a key is connected and the API does not publish this path, so there is nothing true to show. */
export type Source = 'live' | 'placeholder' | 'unserved';

export interface ResourceState<T extends Row> {
  rows: T[];
  source: Source;
  loading: boolean;
  error?: HiveProblem;
  /** The API holds more records than were read. */
  more: boolean;
  /** Applies a change on this page (the demo records only). */
  update: (id: string, patch: Partial<T>) => void;
  add: (row: T) => void;
  remove: (id: string) => void;
  reload: () => void;
}

const MAX_PAGES = 5;

/**
 * Reads a resource. Without a key: the demo records. With a key: the API and nothing else, so demo records are
 * never mixed up with the tenant's own; a path the API does not publish is reported as such.
 */
export function useResource<T extends Row>(def: ResourceDef<T>): ResourceState<T> {
  const connected = useConnected();
  const served = useServed();
  const unserved = served !== null && !served.has(`GET ${def.path}`);
  const [rows, setRows] = useState<T[]>(connected ? [] : def.fixture);
  const [loading, setLoading] = useState(connected);
  const [error, setError] = useState<HiveProblem | undefined>();
  const [more, setMore] = useState(false);
  const [fromPublic, setFromPublic] = useState(false);
  const [tick, setTick] = useState(0);
  const defRef = useRef(def);
  defRef.current = def;

  useEffect(() => {
    const live = connected && !def.loadPublic;
    setRows(live ? [] : def.fixture);
    setError(undefined);
    setMore(false);
    setFromPublic(false);
    setLoading(false);
    const ctrl = new AbortController();
    if (def.loadPublic) {
      setLoading(true);
      def
        .loadPublic(ctrl.signal)
        .then((rs) => {
          if (rs.length && !ctrl.signal.aborted) {
            setRows(rs);
            setFromPublic(true);
          }
        })
        .catch(() => {
          /* the placeholder rows stay */
        })
        .finally(() => !ctrl.signal.aborted && setLoading(false));
      return () => ctrl.abort();
    }
    if (!connected || unserved) return undefined;
    setLoading(true);
    const map = defRef.current.fromApi ?? (FROM_API[def.path] as ((o: Record<string, unknown>) => T) | undefined) ?? ((o: Record<string, unknown>) => o as T);
    readAll(def.path, ctrl.signal)
      .then((r) => {
        if (ctrl.signal.aborted) return;
        setRows(r.items.map(map));
        setMore(r.more);
      })
      .catch((e) => {
        if (!ctrl.signal.aborted) setError(e instanceof HiveProblem ? e : new HiveProblem(0, 'unavailable', String(e)));
      })
      .finally(() => !ctrl.signal.aborted && setLoading(false));
    return () => ctrl.abort();
    // def.path identifies the resource; the fixture is static per definition.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [def.path, tick, connected, unserved]);

  const source: Source = def.loadPublic ? (fromPublic ? 'live' : 'placeholder') : !connected ? 'placeholder' : unserved ? 'unserved' : 'live';
  const update = useCallback((id: string, patch: Partial<T>) => setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...patch } : r))), []);
  const add = useCallback((row: T) => setRows((rs) => [row, ...rs]), []);
  const remove = useCallback((id: string) => setRows((rs) => rs.filter((r) => r.id !== id)), []);
  const reload = useCallback(() => setTick((n) => n + 1), []);
  return { rows, source, loading, error, more, update, add, remove, reload };
}

/** A list, following the cursor for a few pages. */
export async function readAll(path: string, signal?: AbortSignal): Promise<{ items: Record<string, unknown>[]; more: boolean }> {
  const items: Record<string, unknown>[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const r = await hiveRequest<{ data?: Record<string, unknown>[]; has_more?: boolean; next_cursor?: string | null }>(path, { query: { limit: 100, cursor }, signal });
    items.push(...(r.data ?? []));
    if (!r.has_more || !r.next_cursor) return { items, more: false };
    cursor = r.next_cursor;
  }
  return { items, more: true };
}

/** A new ID in HIVE's format (prefix + 26 lowercase base32 characters), for records created on this page. */
export function newId(prefix: string): string {
  const alphabet = '0123456789abcdefghjkmnpqrstvwxyz';
  let s = '01m7';
  for (let i = 0; i < 22; i++) s += alphabet[Math.floor(Math.random() * alphabet.length)];
  return `${prefix}_${s}`;
}
