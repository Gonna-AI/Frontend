import { Plus, Trash2 } from 'lucide-react-dash';
import { useEffect, useRef, useState } from 'react';

import { Button } from '@/components/dashboard-ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/dashboard-ui/dialog';
import { Input } from '@/components/dashboard-ui/input';
import { Textarea } from '@/components/dashboard-ui/textarea';

import { fetchOpenApi, hiveRequest, HiveProblem, readEtag } from '../../api/client';
import { useT } from '../../i18n';
import { humanize } from '../cells';

/** Creating and deleting through the API. The form is built from the operation's published request schema. */

interface Schema {
  $ref?: string;
  type?: string | string[];
  enum?: string[];
  properties?: Record<string, Schema>;
  items?: Schema;
  required?: string[];
  description?: string;
  example?: unknown;
}

interface Field {
  name: string;
  kind: 'text' | 'number' | 'select' | 'list' | 'json';
  options: string[];
  required: boolean;
  help: string;
  example: string;
}

async function fieldsOf(path: string): Promise<Field[]> {
  const doc = (await fetchOpenApi()) as unknown as Record<string, unknown> | null;
  if (!doc) return [];
  const deref = <T,>(node: T): T => {
    let n = node as { $ref?: string };
    while (n?.$ref) n = n.$ref.slice(2).split('/').reduce<unknown>((o, k) => (o as Record<string, unknown>)[k], doc) as { $ref?: string };
    return n as T;
  };
  const op = (doc.paths as Record<string, Record<string, { requestBody?: { content: Record<string, { schema: Schema }> } }>>)[path]?.post;
  const body = op?.requestBody && deref(op.requestBody);
  const schema = body && deref(Object.values(body.content)[0].schema);
  return Object.entries(schema?.properties ?? {}).map(([name, raw]) => {
    const s = deref(raw);
    const type = Array.isArray(s.type) ? s.type[0] : s.type;
    const items = s.items && deref(s.items);
    const kind: Field['kind'] = s.enum || type === 'boolean' ? 'select' : type === 'integer' || type === 'number' ? 'number' : type === 'array' && items?.type === 'string' ? 'list' : type === 'string' ? 'text' : 'json';
    return { name, kind, options: type === 'boolean' ? ['true', 'false'] : (s.enum ?? []), required: Boolean(schema?.required?.includes(name)), help: (s.description ?? '').split(/(?<=\.)\s/)[0], example: s.example === null || s.example === undefined ? '' : typeof s.example === 'object' ? (kind === 'list' ? (s.example as unknown[]).join('\n') : JSON.stringify(s.example)) : String(s.example) };
  });
}

function toBody(fields: Field[], values: Record<string, string>): Record<string, unknown> {
  const body: Record<string, unknown> = {};
  for (const f of fields) {
    const v = (values[f.name] ?? '').trim();
    if (!v) continue;
    if (f.kind === 'number') body[f.name] = Number(v);
    else if (f.kind === 'list') body[f.name] = v.split(/[\n,]/).map((x) => x.trim()).filter(Boolean);
    else if (f.kind === 'json') body[f.name] = JSON.parse(v);
    else if (f.options[0] === 'true') body[f.name] = v === 'true';
    else body[f.name] = v;
  }
  return body;
}

const message = (e: unknown) => (e instanceof HiveProblem ? `${e.status} · ${e.detail ?? e.title}` : e instanceof Error ? e.message : String(e));

export function ApiCreate({ path, title, onDone }: { path: string; title: string; onDone: () => void }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const [fields, setFields] = useState<Field[] | null>(null);
  const [values, setValues] = useState<Record<string, string>>({});
  const [problem, setProblem] = useState('');
  const [secret, setSecret] = useState('');
  const [busy, setBusy] = useState(false);
  // The same content sent again keeps its key, so a retry cannot create a second record.
  const sent = useRef({ body: '', key: '' });

  useEffect(() => {
    setFields(null);
    setValues({});
    setProblem('');
    if (open) void fieldsOf(path).then(setFields);
  }, [open, path]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    let body: Record<string, unknown>;
    try {
      body = toBody(fields ?? [], values);
    } catch {
      return setProblem(t('A JSON field is not valid JSON.'));
    }
    const json = JSON.stringify(body);
    if (sent.current.body !== json) sent.current = { body: json, key: crypto.randomUUID() };
    setBusy(true);
    setProblem('');
    try {
      const made = await hiveRequest<{ secret?: string } | undefined>(path, { method: 'POST', body, idempotencyKey: sent.current.key });
      sent.current = { body: '', key: '' };
      setOpen(false);
      if (made?.secret) setSecret(made.secret);
      onDone();
    } catch (err) {
      setProblem(message(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <Button size="sm" onClick={() => setOpen(true)}>
        <Plus />
        {t('New')}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {t('New')}: {title}
            </DialogTitle>
            <DialogDescription className="break-all font-mono text-xs">POST {path}</DialogDescription>
          </DialogHeader>
          <form className="grid min-w-0 gap-4" onSubmit={(e) => void submit(e)}>
            {fields === null && <p className="text-muted-foreground text-sm">{t('Loading')}</p>}
            {fields?.map((f) => {
              const props = { id: `f-${f.name}`, required: f.required, value: values[f.name] ?? '', onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setValues((v) => ({ ...v, [f.name]: e.target.value })) };
              return (
                <div key={f.name} className="grid min-w-0 gap-1.5 text-sm">
                  <label htmlFor={props.id} className="font-medium capitalize">
                    {humanize(f.name)}
                    {f.required && <span className="text-muted-foreground"> *</span>}
                  </label>
                  {f.kind === 'select' ? (
                    <select {...props} className="h-9 rounded-md border border-input bg-background px-3 text-sm outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50">
                      <option value="">—</option>
                      {f.options.map((o) => (
                        <option key={o} value={o}>
                          {o}
                        </option>
                      ))}
                    </select>
                  ) : f.kind === 'json' || f.kind === 'list' ? (
                    <Textarea {...props} className="font-mono text-xs" placeholder={f.example || (f.kind === 'list' ? t('One per line') : 'JSON')} />
                  ) : (
                    <Input {...props} type={f.kind === 'number' ? 'number' : 'text'} step="any" placeholder={f.example} />
                  )}
                  {f.help && <span className="text-muted-foreground text-xs">{f.help}</span>}
                </div>
              );
            })}
            {problem && (
              <p role="alert" className="break-words text-destructive text-sm">
                {problem}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                {t('Cancel')}
              </Button>
              <Button type="submit" disabled={busy || fields === null}>
                {t('Create')}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
      <Dialog open={secret !== ''} onOpenChange={(o) => !o && setSecret('')}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{t('Copy the secret now')}</DialogTitle>
            <DialogDescription>{t('The API shows it only this once.')}</DialogDescription>
          </DialogHeader>
          <code className="min-w-0 select-all break-all rounded-md bg-muted p-3 text-xs">{secret}</code>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function ApiDelete({ path, id, onDone }: { path: string; id: string; onDone: () => void }) {
  const t = useT();
  const [asked, setAsked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const remove = async () => {
    setBusy(true);
    setProblem('');
    try {
      const item = `${path}/${encodeURIComponent(id)}`;
      await hiveRequest(item, { method: 'DELETE', ifMatch: await readEtag(item), idempotencyKey: crypto.randomUUID() });
      onDone();
    } catch (err) {
      setProblem(message(err));
      setBusy(false);
    }
  };
  return (
    <div className="grid gap-2 text-sm">
      {asked ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium">{t('Delete this record? This cannot be undone.')}</span>
          <Button size="sm" variant="destructive" disabled={busy} onClick={() => void remove()}>
            {t('Delete')}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setAsked(false)}>
            {t('Cancel')}
          </Button>
        </div>
      ) : (
        <Button size="sm" variant="outline" className="justify-self-start text-destructive" onClick={() => setAsked(true)}>
          <Trash2 />
          {t('Delete')}
        </Button>
      )}
      {problem && (
        <p role="alert" className="break-words text-destructive">
          {problem}
        </p>
      )}
    </div>
  );
}
