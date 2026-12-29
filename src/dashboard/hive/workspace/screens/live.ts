import type { Row } from '../../api/resource';
import { getLang } from '../../i18n';

/** API objects mapped to the rows of screens that were drawn around placeholder records. */

export function i18nText(v: unknown): string {
  if (typeof v !== 'object' || !v) return String(v ?? '');
  const o = v as Record<string, unknown>;
  return String(o[getLang()] ?? o.en ?? o.de ?? o.name ?? o.slug ?? o.id ?? Object.values(o)[0] ?? '');
}

export const shortDate = (v: unknown) => (typeof v === 'string' ? v.slice(0, 16).replace('T', ' ') : '');

type Api = Record<string, unknown>;
const row = (o: Api, extra: Api): Row => ({ ...o, ...extra, id: String(o.id) });

/** By collection path. */
export const FROM_API: Record<string, (o: Api) => Row> = {
  '/v1/signals': (o) => row(o, { name: i18nText(o.name_i18n) || o.key, asset: o.asset_id, quality: o.status, source: o.source_class }),
  '/v1/connections': (o) => row(o, { protocol: o.connector_type, security: o.profile, gateway: o.gateway_id ?? '—', status: o.lifecycle }),
  '/v1/notifications': (o) => row(o, { subject: i18nText(o.title) || o.subject, channel: o.kind, status: o.state, at: shortDate(o.created_at) }),
  '/v1/asset-types': (o) => row(o, { name: i18nText(o.name_i18n) || o.key, kind: o.asset_kind, version: o.current_version }),
  '/v1/sync-runs': (o) => row(o, { system: o.connection_id, object: o.object_kind, direction: o.mode, records: o.applied, at: shortDate(o.started_at) }),
  '/v1/sync-conflicts': (o) => row(o, { field: Array.isArray(o.fields) ? o.fields.map(i18nText).join(', ') : '' }),
};
