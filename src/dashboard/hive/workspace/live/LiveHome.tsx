import { ArrowUpRight } from 'lucide-react-dash';
import { useEffect, useState } from 'react';

import { fetchHiveStatus, type HiveStatus } from '../../api/client';
import { readAll } from '../../api/resource';
import { useT } from '../../i18n';
import { StatStrip } from '../../ui';
import { humanize } from '../cells';
import { FROM_API } from '../screens/live';

type List = { items: Record<string, unknown>[]; more: boolean; refused?: number } | null;

export function useList(path: string): List {
  const [list, setList] = useState<List>(null);
  useEffect(() => {
    const ctrl = new AbortController();
    setList(null);
    readAll(path, ctrl.signal)
      .then((r) => !ctrl.signal.aborted && setList(r))
      .catch((e: { status?: number }) => !ctrl.signal.aborted && setList({ items: [], more: false, refused: e.status ?? 0 }));
    return () => ctrl.abort();
  }, [path]);
  return list;
}

export const refusal = (status: number) => (status === 403 ? 'This key may not read it ({status}).' : 'The API could not answer ({status}).');

function figure(list: List) {
  return list === null ? '…' : list.refused !== undefined ? '—' : `${list.items.length}${list.more ? '+' : ''}`;
}

function Recent({ title, list, path, to, go }: { title: string; list: List; path: string; to: string; go: (s: string) => void }) {
  const t = useT();
  const rows = (list?.items ?? []).slice(0, 5).map((o) => FROM_API[path]?.(o) ?? ({ ...o, id: String(o.id) } as Record<string, unknown> & { id: string }));
  return (
    <section className="grid min-w-0 content-start gap-2 rounded-[var(--hx-r-card,14px)] border bg-card p-4">
      <button type="button" onClick={() => go(to)} className="flex items-center justify-between gap-2 rounded-md text-left font-medium outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
        {title}
        <ArrowUpRight className="size-4 text-muted-foreground" aria-hidden="true" />
      </button>
      {list === null ? (
        <p className="text-muted-foreground text-sm">{t('Loading')}</p>
      ) : rows.length === 0 ? (
        <p className="text-muted-foreground text-sm">{list.refused !== undefined ? t(refusal(list.refused), { status: list.refused }) : t('Nothing yet.')}</p>
      ) : (
        <ul className="divide-y">
          {rows.map((r) => (
            <li key={r.id} className="flex items-center justify-between gap-3 py-2 text-sm">
              <span className="min-w-0 truncate">{String(r.name ?? r.subject ?? r.key ?? r.id)}</span>
              <span className="shrink-0 text-muted-foreground text-xs capitalize">{humanize(r.status ?? r.lifecycle_state ?? r.kind ?? '')}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** Home for a connected tenant: only what the API answers. */
export default function LiveHome({ go }: { go: (section: string) => void }) {
  const t = useT();
  const assets = useList('/v1/assets');
  const signals = useList('/v1/signals');
  const connections = useList('/v1/connections');
  const notifications = useList('/v1/notifications');
  const [status, setStatus] = useState<HiveStatus | null>(null);
  useEffect(() => void fetchHiveStatus().then(setStatus), []);
  return (
    <div className="flex flex-col gap-4 md:gap-6">
      <StatStrip
        items={[
          { label: t('Assets'), value: figure(assets) },
          { label: t('Signals'), value: figure(signals) },
          { label: t('Connections'), value: figure(connections) },
          { label: t('API'), value: status === null ? '…' : status.ready ? t('Ready') : status.reachable ? t('Not ready') : t('Offline'), sub: status?.latencyMs !== undefined ? `${status.latencyMs} ms` : undefined, hot: status !== null && !status.ready },
        ]}
      />
      <div className="grid gap-4 lg:grid-cols-3">
        <Recent title={t('Assets')} list={assets} path="/v1/assets" to="machines" go={go} />
        <Recent title={t('Connections')} list={connections} path="/v1/connections" to="connections" go={go} />
        <Recent title={t('Notifications')} list={notifications} path="/v1/notifications" to="notifications" go={go} />
      </div>
    </div>
  );
}
