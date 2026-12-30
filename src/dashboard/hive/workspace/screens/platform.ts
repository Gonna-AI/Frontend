import { Boxes, KeyRound, ListChecks, Webhook } from 'lucide-react-dash';

import type { Row } from '../../api/resource';
import { col, res } from '../def';
import type { Column, Screen, View } from '../types';
import { i18nText, shortDate } from './live';

/**
 * Screens for the API resources that had none. They hold no placeholder records: a list fills only from the
 * HIVE API, once a key is connected on the Live calls page.
 */

/** API objects made drawable: localized names as one text, timestamps short, references as their id or name. */
function flat(o: Record<string, unknown>): Row {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(o)) {
    if (v === null) continue;
    if (k.endsWith('_i18n')) out[k.slice(0, -5)] = i18nText(v);
    else if (k.endsWith('_at')) out[k] = shortDate(v);
    else if (Array.isArray(v)) out[k] = v.map((x) => (typeof x === 'object' && x ? i18nText(x) : String(x)));
    else if (typeof v === 'object') {
      const ref = v as Record<string, unknown>;
      out[k] = String(ref.name ?? ref.display_name ?? ref.slug ?? ref.id ?? JSON.stringify(v));
    } else out[k] = typeof v === 'boolean' ? (v ? 'yes' : 'no') : v;
  }
  out.id = String(o.id ?? o.key ?? o.name ?? o.slug ?? o.version ?? o.user_id ?? o.asset_id);
  return out as Row;
}

function list(id: string, title: string, path: string, owner: string, operation: string, columns: Column[], statusKey?: string): View {
  return { id, title, statusKey, columns, resource: { ...res(id.replace(/-/g, '_'), path, owner, operation, []), fromApi: flat } };
}

const access: Screen = {
  id: 'access',
  title: 'Access and keys',
  about: 'API keys, service accounts, roles and who was granted what.',
  icon: KeyRound,
  keywords: 'api keys service accounts roles permissions grants groups memberships',
  spec: 'IAM-KEYS · IAM-ROLES · IAM-AUTHZ · IAM-SSO',
  views: [
    list('api-keys', 'API keys', '/v1/api-keys', 'IAM-KEYS', 'api_key_list', [col.title('name', 'Name'), col.id('hint', 'Key'), col.text('env', 'Environment'), col.muted('expires_at', 'Expires'), col.muted('last_used_at', 'Last used'), col.status('status')], 'status'),
    list('service-accounts', 'Service accounts', '/v1/service-accounts', 'IAM-KEYS', 'service_account_list', [col.title('name', 'Name'), col.muted('description', 'Description'), col.muted('created_at', 'Created'), col.status('status')], 'status'),
    list('roles', 'Roles', '/v1/roles', 'IAM-ROLES', 'role_list', [col.title('name', 'Name'), col.id('slug', 'Slug'), col.text('is_builtin', 'Built in'), col.num('grant_count', 'Grants'), col.tags('permissions', 'Permissions')]),
    list('permissions', 'Permissions', '/v1/permissions', 'IAM-AUTHZ', 'permission_list', [col.title('name', 'Name'), col.text('scope_kind', 'Scope'), col.muted('is_human_only', 'People only'), col.muted('is_step_up', 'Step-up')]),
    list('grants', 'Grants', '/v1/grants', 'IAM-AUTHZ', 'grant_list', [col.title('principal', 'Who'), col.text('role', 'Role'), col.muted('scope', 'Scope'), col.muted('source', 'Source'), col.status('state', 'State')], 'state'),
    list('groups', 'Groups', '/v1/groups', 'IAM-SSO', 'group_list', [col.title('display_name', 'Name'), col.text('source', 'Source'), col.muted('created_at', 'Created')]),
    list('memberships', 'Memberships', '/v1/memberships', 'IAM-AUTHZ', 'membership_list', [col.title('user_id', 'User'), col.text('source', 'Source'), col.muted('created_at', 'Created'), col.status('status')], 'status'),
  ],
};

const apiActivity: Screen = {
  id: 'api-activity',
  title: 'Webhooks and jobs',
  about: 'What the API sends out, the long-running jobs, its versions and the audit trail.',
  icon: Webhook,
  keywords: 'webhooks deliveries operations versions audit',
  spec: 'API-WHK · API-LRO · API-VER · IAM-AUDIT',
  views: [
    list('webhook-endpoints', 'Webhooks', '/v1/webhook-endpoints', 'API-WHK', 'webhook_endpoint_list', [col.title('url', 'URL'), col.tags('enabled_events', 'Events'), col.muted('api_version', 'API version'), col.status('status')], 'status'),
    list('webhook-deliveries', 'Deliveries', '/v1/webhook-deliveries', 'API-WHK', 'webhook_delivery_list', [col.title('event_type', 'Event'), col.num('attempt_count', 'Attempts'), col.text('last_http_status', 'HTTP'), col.muted('created_at', 'Created'), col.status('status')], 'status'),
    list('operations', 'Jobs', '/v1/operations', 'API-LRO', 'operation_list', [col.title('kind', 'Kind'), col.muted('created_at', 'Created'), col.muted('finished_at', 'Finished'), col.status('status')], 'status'),
    list('api-versions', 'API versions', '/v1/api-versions', 'API-VER', 'api_version_list', [col.title('version', 'Version'), col.text('released_on', 'Released'), col.muted('sunset_on', 'Ends'), col.text('pinned_by_tenant', 'Pinned'), col.status('status')]),
    list('audit-entries', 'Audit trail', '/v1/audit-entries', 'IAM-AUDIT', 'audit_entry_list', [col.title('action', 'Action'), col.text('actor', 'Actor'), col.muted('resource', 'Resource'), col.muted('occurred_at', 'When'), col.status('result', 'Result')], 'result'),
  ],
};

const registry: Screen = {
  id: 'registry',
  title: 'Plant registry',
  about: 'Assets and sites, and the templates, relationship types and units they are described with.',
  icon: Boxes,
  keywords: 'assets sites templates relationship types units quantities clocks',
  spec: 'GRAPH-HIER · GRAPH-TYPE · GRAPH-REL · DATA-UNITS · DATA-TIME',
  views: [
    list('assets', 'Assets', '/v1/assets', 'GRAPH-HIER', 'asset_list', [col.title('name', 'Name'), col.id('key', 'Key'), col.text('kind', 'Kind'), col.muted('manufacturer', 'Manufacturer'), col.muted('model', 'Model'), col.status('lifecycle_state', 'State')], 'lifecycle_state'),
    list('sites', 'Sites', '/v1/sites', 'GRAPH-HIER', 'site_list', [col.title('asset_id', 'Site'), col.text('country_code', 'Country'), col.text('time_zone', 'Time zone')]),
    list('templates', 'Templates', '/v1/asset-type-templates', 'GRAPH-TYPE', 'asset_type_template_list', [col.title('name', 'Name'), col.id('slug', 'Slug'), col.text('machine_class', 'Machine class'), col.num('signals', 'Signals'), col.muted('version', 'Version')]),
    list('relationship-types', 'Relationship types', '/v1/relationship-types', 'GRAPH-REL', 'relationship_type_list', [col.title('slug', 'Type'), col.text('cardinality', 'Cardinality'), col.tags('src_kinds', 'From'), col.tags('dst_kinds', 'To')]),
    list('units', 'Units', '/v1/units', 'DATA-UNITS', 'unit_list', [col.title('label', 'Unit'), col.id('code', 'Code'), col.tags('kinds', 'Quantities')]),
    list('quantity-kinds', 'Quantities', '/v1/quantity-kinds', 'DATA-UNITS', 'quantity_kind_list', [col.title('name', 'Quantity'), col.id('canonical_unit', 'Canonical unit'), col.tags('units', 'Units')]),
    list('clock-statuses', 'Clocks', '/v1/clock-statuses', 'DATA-TIME', 'clock_status_list', [col.title('gateway_id', 'Gateway'), col.num('offset_ms', 'Offset', 'ms'), col.muted('measured_at', 'Measured'), col.status('state', 'State')], 'state'),
  ],
};

const plan: Screen = {
  id: 'plan',
  title: 'Plan and features',
  about: 'What your plan allows, how much of it is used, and which features are switched on.',
  icon: ListChecks,
  keywords: 'entitlements features limits plan',
  spec: 'BILL-ENT',
  views: [
    list('entitlements', 'Entitlements', '/v1/entitlements', 'BILL-ENT', 'entitlement_list', [col.title('key', 'Entitlement'), col.text('kind', 'Kind'), col.num('limit', 'Limit'), col.num('used', 'Used'), col.muted('source', 'Source')]),
    list('features', 'Features', '/v1/features', 'BILL-ENT', 'feature_list', [col.title('key', 'Feature'), col.text('is_entitled', 'In plan'), col.text('is_enabled', 'Enabled')]),
  ],
};

export const PLATFORM = [access, apiActivity, registry, plan];
