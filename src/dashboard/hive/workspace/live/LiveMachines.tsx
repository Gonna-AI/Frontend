import { ArrowLeft, ChevronRight } from 'lucide-react-dash';
import { useEffect, useState } from 'react';

import { Button } from '@/components/dashboard-ui/button';
import { Input } from '@/components/dashboard-ui/input';

import { hiveRequest, HiveProblem } from '../../api/client';
import { useT } from '../../i18n';
import { humanize } from '../cells';
import { i18nText, shortDate } from '../screens/live';
import { refusal, useList } from './LiveHome';

type Obj = Record<string, unknown>;
const asText = (v: unknown) => (v === null || v === undefined || v === '' ? '—' : typeof v === 'object' ? i18nText(v) : String(v));

function useOne(path: string) {
  const [state, setState] = useState<{ data?: Obj; problem?: HiveProblem }>({});
  useEffect(() => {
    const ctrl = new AbortController();
    setState({});
    hiveRequest<Obj>(path, { signal: ctrl.signal })
      .then((data) => !ctrl.signal.aborted && setState({ data }))
      .catch((e) => !ctrl.signal.aborted && setState({ problem: e instanceof HiveProblem ? e : new HiveProblem(0, 'unavailable', String(e)) }));
    return () => ctrl.abort();
  }, [path]);
  return state;
}

function Latest({ id, unit }: { id: string; unit: string }) {
  const t = useT();
  const { data, problem } = useOne(`/v1/signals/${encodeURIComponent(id)}/latest`);
  if (problem) return <span className="text-muted-foreground" title={problem.detail ?? problem.title}>{problem.status === 503 ? t('No value store') : `${problem.status}`}</span>;
  if (!data) return <span className="text-muted-foreground">…</span>;
  return (
    <span className="font-medium tabular-nums">
      {asText(data.value)} {data.value !== null && data.value !== undefined ? unit : ''}
    </span>
  );
}

function Machine({ id, go }: { id: string; go: (section: string) => void }) {
  const t = useT();
  const { data, problem } = useOne(`/v1/assets/${encodeURIComponent(id)}`);
  const signals = useList(`/v1/assets/${encodeURIComponent(id)}/signals`);
  const relations = useList(`/v1/assets/${encodeURIComponent(id)}/relationships`);
  const fields: [string, unknown][] = data
    ? [
        [t('Key'), data.key],
        [t('Kind'), data.kind],
        [t('State'), data.lifecycle_state],
        [t('Manufacturer'), data.manufacturer],
        [t('Model'), data.model],
        [t('Serial number'), data.serial_number],
        [t('Updated'), shortDate(data.updated_at)],
      ]
    : [];
  return (
    <div className="flex flex-col gap-4">
      <Button variant="ghost" size="sm" className="self-start" onClick={() => go('machines')}>
        <ArrowLeft />
        {t('All assets')}
      </Button>
      {problem && (
        <p role="alert" className="text-destructive text-sm">
          {problem.status} · {problem.detail ?? problem.title}
        </p>
      )}
      {data && (
        <section className="rounded-[var(--hx-r-card,14px)] border bg-card p-4">
          <h2 className="break-words font-semibold text-lg">{asText(data.name)}</h2>
          <dl className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {fields.map(([k, v]) => (
              <div key={k} className="min-w-0 text-sm">
                <dt className="text-muted-foreground text-xs">{k}</dt>
                <dd className="break-words">{asText(v)}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}
      <section className="rounded-[var(--hx-r-card,14px)] border bg-card p-4">
        <h3 className="font-medium">{t('Signals')}</h3>
        {signals && signals.items.length === 0 && <p className="mt-2 text-muted-foreground text-sm">{signals.refused !== undefined ? t(refusal(signals.refused), { status: signals.refused }) : t('Nothing yet.')}</p>}
        <ul className="divide-y">
          {signals?.items.map((s) => (
            <li key={String(s.id)} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2.5 text-sm">
              <span className="min-w-0">
                <span className="block truncate">{i18nText(s.name_i18n) || asText(s.key)}</span>
                <span className="block truncate font-mono text-muted-foreground text-xs">{asText(s.key)}</span>
              </span>
              <Latest id={String(s.id)} unit={typeof s.unit === 'string' ? s.unit : ''} />
            </li>
          ))}
        </ul>
      </section>
      <section className="rounded-[var(--hx-r-card,14px)] border bg-card p-4">
        <h3 className="font-medium">{t('Relationships')}</h3>
        {relations && relations.items.length === 0 && <p className="mt-2 text-muted-foreground text-sm">{relations.refused !== undefined ? t(refusal(relations.refused), { status: relations.refused }) : t('Nothing yet.')}</p>}
        <ul className="divide-y">
          {relations?.items.map((r) => (
            <li key={String(r.id)} className="flex flex-wrap justify-between gap-2 py-2 text-sm">
              <span className="capitalize">{humanize(r.type)}</span>
              <span className="min-w-0 break-all font-mono text-muted-foreground text-xs">
                {asText((r.src as Obj | undefined)?.id ?? r.src)} → {asText((r.dst as Obj | undefined)?.id ?? r.dst)}
              </span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function Assets({ go }: { go: (section: string) => void }) {
  const t = useT();
  const assets = useList('/v1/assets');
  const [q, setQ] = useState('');
  const shown = (assets?.items ?? []).filter((a) => `${a.name} ${a.key} ${a.kind}`.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('Search assets')} aria-label={t('Search assets')} className="w-full sm:w-72" />
        <Button variant="outline" size="sm" onClick={() => go('registry')}>
          {t('Add or remove assets')}
        </Button>
      </div>
      {assets === null ? (
        <p className="text-muted-foreground text-sm">{t('Loading')}</p>
      ) : shown.length === 0 ? (
        <p className="rounded-[var(--hx-r-card,14px)] border border-dashed px-5 py-12 text-center text-muted-foreground text-sm">{assets.refused !== undefined ? t(refusal(assets.refused), { status: assets.refused }) : t('Nothing found.')}</p>
      ) : (
        <ul className="divide-y overflow-hidden rounded-[var(--hx-r-card,14px)] border bg-card">
          {shown.map((a) => (
            <li key={String(a.id)}>
              <button type="button" onClick={() => go(`machines/${String(a.id)}`)} className="flex w-full items-center gap-3 px-4 py-3 text-left outline-none hover:bg-accent/40 focus-visible:bg-accent">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium text-sm">{asText(a.name)}</span>
                  <span className="block truncate text-muted-foreground text-xs capitalize">{[humanize(a.kind), a.key].filter(Boolean).join(' · ')}</span>
                </span>
                <span className="text-muted-foreground text-xs capitalize">{humanize(a.lifecycle_state)}</span>
                <ChevronRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function LiveMachines({ id, go }: { id?: string; go: (section: string) => void }) {
  return id ? <Machine key={id} id={id} go={go} /> : <Assets go={go} />;
}
