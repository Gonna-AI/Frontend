import { useEffect, useMemo, useState } from 'react';

import { Button } from '@/components/dashboard-ui/button';

import { fetchOpenApi, hasHiveCredentials, probeHive, setHiveToken, type ProbeResult } from '../api/client';
import { useT } from '../i18n';
import { ToneBadge } from '../ui';

interface Op {
  id: string;
  path: string;
  summary: string;
  isPublic: boolean;
}

const fill = (path: string, values: Record<string, string>) => path.replace(/\{(\w+)\}/g, (m, name: string) => (values[name] ? encodeURIComponent(values[name]) : m));
const ok = (r: ProbeResult) => r.status >= 200 && r.status < 300;
const input = 'h-8 rounded-md border bg-background px-2.5 text-sm';

/** Every read operation of the published contract, callable against the API this dashboard is attached to. */
export default function LiveCalls() {
  const t = useT();
  const [ops, setOps] = useState<Op[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [filter, setFilter] = useState('');
  const [results, setResults] = useState<Record<string, ProbeResult>>({});
  const [params, setParams] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [connected, setConnected] = useState(hasHiveCredentials);
  const [problem, setProblem] = useState('');

  useEffect(() => {
    void fetchOpenApi().then((doc) => {
      if (!doc?.paths) return setFailed(true);
      const list: Op[] = [];
      for (const [path, item] of Object.entries(doc.paths)) {
        const op = item.get as Record<string, unknown> | undefined;
        if (op) list.push({ id: String(op.operationId), path, summary: String(op.summary ?? ''), isPublic: op['x-hive-permission'] === 'none' });
      }
      setOps(list.sort((a, b) => a.path.localeCompare(b.path)));
    });
  }, []);

  const shown = useMemo(() => (ops ?? []).filter((o) => `${o.path} ${o.summary}`.toLowerCase().includes(filter.trim().toLowerCase())), [ops, filter]);
  const done = Object.values(results);

  const run = async (op: Op) => {
    const r = await probeHive(fill(op.path, params), op.isPublic);
    setResults((all) => ({ ...all, [op.id]: r }));
  };
  const runAll = async () => {
    setBusy(true);
    // One at a time, so the API's rate limit is not what gets measured.
    for (const op of shown) if (!fill(op.path, params).includes('{')) await run(op);
    setBusy(false);
  };

  const connect = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const key = String(new FormData(form).get('key') ?? '').trim();
    if (!key) return;
    form.reset();
    setProblem('');
    setHiveToken(() => key);
    const r = await probeHive('/v1/tenants/current', false);
    // 403: a valid key that may not read the tenant.
    if (ok(r) || r.status === 403) setConnected(true);
    else {
      setHiveToken(null);
      setProblem(t('The key was not accepted ({status}).', { status: r.status }));
    }
    setResults({});
  };
  const disconnect = () => {
    setHiveToken(null);
    setConnected(false);
    setResults({});
  };

  return (
    <section className="flex min-w-0 flex-col gap-4">
      <div className="flex flex-wrap items-center gap-3 rounded-xl border bg-card p-4">
        {connected ? (
          <>
            <span className="text-sm">{t('Connected. The key stays in this tab only.')}</span>
            <Button variant="outline" size="sm" onClick={disconnect}>{t('Disconnect')}</Button>
          </>
        ) : (
          <form className="flex flex-wrap items-center gap-2" onSubmit={connect}>
            <input name="key" type="password" autoComplete="off" required aria-label={t('API key')} placeholder={t('API key')} className={`${input} w-72 max-w-full`} />
            <Button type="submit" size="sm">{t('Connect')}</Button>
          </form>
        )}
        {problem && <span role="alert" className="text-destructive text-sm">{problem}</span>}
        <span className="text-muted-foreground text-xs sm:ml-auto">{t('Only read (GET) operations run from this page. Nothing here changes data.')}</span>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <input value={filter} onChange={(e) => setFilter(e.target.value)} aria-label={t('Filter operations')} placeholder={t('Filter operations')} className={`${input} w-64 max-w-full`} />
        <Button size="sm" disabled={busy || !ops} onClick={() => void runAll()}>{busy ? t('Running…') : t('Run all')}</Button>
        {done.length > 0 && <span className="text-muted-foreground text-sm tabular-nums">{t('{ok} of {n} answered with success', { ok: done.filter(ok).length, n: done.length })}</span>}
      </div>

      {failed && <p role="alert" className="text-sm">{t('The API description could not be loaded.')}</p>}
      <ul className="divide-y overflow-hidden rounded-xl border bg-card">
        {shown.map((op) => {
          const r = results[op.id];
          const names = [...op.path.matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
          const missing = names.some((n) => !params[n]);
          return (
            <li key={op.id} className="min-w-0 px-4 py-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <code className="min-w-0 break-all text-sm">{op.path}</code>
                <span className="min-w-0 flex-1 truncate text-muted-foreground text-xs">{op.summary}</span>
                {names.map((n) => (
                  <input key={n} value={params[n] ?? ''} onChange={(e) => setParams((p) => ({ ...p, [n]: e.target.value }))} aria-label={n} placeholder={n} className={`${input} w-36`} />
                ))}
                {r && (
                  <>
                    <span className="text-muted-foreground text-xs tabular-nums">{r.ms} ms</span>
                    <ToneBadge tone={ok(r) ? 'green' : r.status >= 500 || r.status === 0 ? 'red' : 'amber'}>{r.status || t('No answer')}</ToneBadge>
                  </>
                )}
                <Button variant="outline" size="sm" disabled={missing} title={missing ? t('Needs an ID') : undefined} onClick={() => void run(op)}>{t('Run')}</Button>
              </div>
              {r?.body && (
                <details className="mt-1">
                  <summary className="cursor-pointer text-muted-foreground text-xs">JSON</summary>
                  <pre className="mt-1 max-h-72 overflow-auto rounded-md bg-muted p-3 text-xs">{r.body}</pre>
                </details>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
