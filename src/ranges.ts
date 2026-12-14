import semverUtils from 'semver-utils';
import type { CatalogEntry, Catalogs } from './catalogs.js';
import { parseCatalogReference, resolveCatalogEntry } from './catalogs.js';

export type DependencyRangeUpdate =
  | { entry: CatalogEntry; kind: 'catalog'; value: string }
  | { kind: 'manifest'; value: string };

const PROTOCOL_RANGE_OPERATORS = new Map([
  ['', ''],
  ['*', ''],
  ['^', '^'],
  ['~', '~'],
]);

const PROTOCOL_PATTERN = /^((catalog|workspace):)?(.*)$/;

export function planDependencyRange({
  catalogs,
  exact,
  name,
  reference,
  version,
}: {
  catalogs: Catalogs;
  exact: boolean;
  name: string;
  reference: string;
  version: string;
}): DependencyRangeUpdate | null {
  const catalogName = parseCatalogReference(reference);
  const entry =
    catalogName === null
      ? undefined
      : resolveCatalogEntry(catalogs, catalogName, name);
  const range = entry?.value ?? reference;

  if (range.startsWith('workspace:')) return null;

  const [, prefix = '', , actual = ''] = PROTOCOL_PATTERN.exec(range) ?? [];
  const parsed = semverUtils.parseRange(actual);
  if (actual.includes(':') || parsed.length !== 1)
    throw new Error(
      `Unable to update the "${name}" dependency because "${range}" is not a single semver range`,
    );
  const protocolOperator = prefix
    ? PROTOCOL_RANGE_OPERATORS.get(actual.trim())
    : undefined;
  let operator = parsed[0]?.operator || protocolOperator || '';
  if (!exact && operator && !/^(>=|\^|~)/.test(operator)) operator = '^';
  if (exact) operator = '';

  const value = `${operator}${version}`;
  return entry
    ? { entry, kind: 'catalog', value }
    : { kind: 'manifest', value };
}
