import { ArrowUpRight } from 'lucide-react-dash';
import { useEffect, useState } from 'react';

import { hiveRequest, HiveProblem } from '../../api/client';
import { useT } from '../../i18n';
import { NAV } from '../../nav';
import { humanize } from '../cells';
import { i18nText } from '../screens/live';

const AREAS = ['access', 'connections', 'registry', 'api-activity', 'plan'];

/** Administration for a connected tenant: the tenant record, then the screens that manage the rest. */
export default function LiveAdmin({ go }: { go: (section: string) => void }) {
  const t = useT();
  const [tenant, setTenant] = useState<Record<string, unknown> | null>(null);
  const [problem, setProblem] = useState('');
  useEffect(() => {
    hiveRequest<Record<string, unknown>>('/v1/tenants/current')
      .then(setTenant)
      .catch((e) => setProblem(e instanceof HiveProblem ? `${e.status} · ${e.detail ?? e.title}` : String(e)));
  }, []);
  return (
    <div className="flex flex-col gap-4">
      <section className="rounded-[var(--hx-r-card,14px)] border bg-card p-4">
        <h2 className="font-medium">{t('Tenant')}</h2>
        {problem && (
          <p role="alert" className="mt-2 text-destructive text-sm">
            {problem}
          </p>
        )}
        {!tenant && !problem && <p className="mt-2 text-muted-foreground text-sm">{t('Loading')}</p>}
        {tenant && (
          <dl className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {Object.entries(tenant)
              .filter(([k, v]) => k !== 'object' && v !== null && v !== '')
              .map(([k, v]) => (
                <div key={k} className="min-w-0 text-sm">
                  <dt className="text-muted-foreground text-xs capitalize">{humanize(k)}</dt>
                  <dd className="break-words">{typeof v === 'object' ? i18nText(v) : String(v)}</dd>
                </div>
              ))}
          </dl>
        )}
      </section>
      <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {AREAS.map((id) => (
          <li key={id}>
            <button type="button" onClick={() => go(id)} className="flex h-full w-full items-start gap-3 rounded-[var(--hx-r-card,14px)] border bg-card p-4 text-left outline-none hover:bg-accent/40 focus-visible:ring-[3px] focus-visible:ring-ring/50">
              <span className="grid min-w-0 flex-1 gap-1">
                <span className="font-medium">{t(NAV[id].title)}</span>
                <span className="text-muted-foreground text-sm">{t(NAV[id].about)}</span>
              </span>
              <ArrowUpRight className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
