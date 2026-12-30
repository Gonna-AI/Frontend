import { Unplug } from 'lucide-react-dash';

import { useT } from '../../i18n';

/** Shown with a connected key where the API publishes nothing to read: no demo records stand in for it. */
export function NotServed({ path, owner }: { path?: string; owner?: string }) {
  const t = useT();
  return (
    <div className="grid justify-items-center gap-2 rounded-[var(--hx-r-card,14px)] border border-dashed px-5 py-12 text-center">
      <Unplug className="size-6 text-muted-foreground" aria-hidden="true" />
      <p className="font-medium">{t('The API does not serve this yet')}</p>
      <p className="max-w-md text-muted-foreground text-sm">{t('There is nothing from your tenant to show here. Disconnect the key to see the demo preview.')}</p>
      {(path || owner) && <p className="break-all font-mono text-muted-foreground text-xs">{[path, owner].filter(Boolean).join(' · ')}</p>}
    </div>
  );
}
