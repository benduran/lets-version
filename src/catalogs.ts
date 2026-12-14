import { writeFile } from 'node:fs/promises';

import type { Document } from 'yaml';

import { writePackageJSON } from './writePackageJSON.js';

export type PathAccess = {
  filePath: string;
  get: (path: string[]) => unknown;
  has: (path: string[]) => boolean;
  save: () => Promise<void>;
  set: (path: string[], value: string) => void;
};

export type CatalogEntry = {
  access: PathAccess;
  path: string[];
  value: string;
};

export type CatalogFile =
  'package.json' | 'pnpm-workspace.yaml' | '.yarnrc.yml';

export type Catalogs = {
  files: Partial<Record<CatalogFile, PathAccess>>;
  manager: string;
};

const CATALOG_PREFIX = 'catalog:';

const dirtyFiles = new WeakSet<PathAccess>();

const CATALOG_ROOTS: Partial<Record<string, [CatalogFile, string[]][]>> = {
  bun: [
    ['package.json', []],
    ['package.json', ['workspaces']],
  ],
  pnpm: [['pnpm-workspace.yaml', []]],
  yarn: [['.yarnrc.yml', []]],
};

export function parseCatalogReference(range: string): string | null {
  return range.startsWith(CATALOG_PREFIX)
    ? range.slice(CATALOG_PREFIX.length).trim()
    : null;
}

export function yamlAccess(filePath: string, doc: Document): PathAccess {
  const docAccess: PathAccess = {
    filePath,
    get: objectPath => doc.getIn(objectPath),
    has: objectPath => doc.hasIn(objectPath),
    save: async () => {
      await writeFile(filePath, doc.toString(), 'utf8');
    },
    set: (objectPath, value) => {
      dirtyFiles.add(docAccess);
      doc.setIn(objectPath, value);
    },
  };
  return docAccess;
}

export function jsonAccess(
  filePath: string,
  contents: Record<string, unknown>,
): PathAccess {
  const containerAt = (objectPath: string[]) =>
    objectPath.reduce(
      (container: Record<string, unknown> | undefined, key) =>
        (container?.[key] as Record<string, unknown> | undefined) ?? undefined,
      contents,
    );

  const jsonContents: PathAccess = {
    filePath,
    get: objectPath =>
      containerAt(objectPath.slice(0, -1))?.[objectPath.at(-1) ?? ''],
    has: objectPath => containerAt(objectPath) !== undefined,
    save: async () => {
      await writePackageJSON(contents as never, filePath);
    },
    set: (objectPath, value) => {
      dirtyFiles.add(jsonContents);
      const parent = containerAt(objectPath.slice(0, -1));
      if (parent) parent[objectPath.at(-1) ?? ''] = value;
    },
  };
  return jsonContents;
}

export function loadCatalogs(
  manager: string,
  files: Partial<Record<CatalogFile, PathAccess>>,
): Catalogs {
  return { files, manager };
}

function catalogContainers(catalogs: Catalogs, catalogName: string) {
  const roots = CATALOG_ROOTS[catalogs.manager] ?? [];
  const containers = roots.flatMap(([file, root]) => {
    const access = catalogs.files[file];
    if (!access) return [];
    if (catalogName !== '')
      return [{ access, path: [...root, 'catalogs', catalogName] }];
    return [
      { access, path: [...root, 'catalog', 'entries'] },
      { access, path: [...root, 'catalog'] },
      { access, path: [...root, 'catalogs', 'default'] },
    ];
  });
  return containers.filter(({ access, path }) => access.has(path));
}

function lookupCatalogEntry(
  catalogs: Catalogs,
  catalogName: string,
  dependency: string,
): CatalogEntry {
  const reference = `${CATALOG_PREFIX}${catalogName}`;
  for (const { access, path } of catalogContainers(catalogs, catalogName)) {
    const value = access.get([...path, dependency]);
    if (value === undefined) continue;
    if (typeof value !== 'string')
      throw new Error(
        `The "${dependency}" entry of "${reference}" in ${access.filePath} is not a version string`,
      );
    return { access, path: [...path, dependency], value };
  }

  if (Object.keys(catalogs.files).length === 0)
    throw new Error(
      `"${reference}" is not supported because ${catalogs.manager} does not define catalogs`,
    );
  throw new Error(
    `No catalog defines an entry for "${dependency}" that satisfies "${reference}"`,
  );
}

export function resolveCatalogEntry(
  catalogs: Catalogs,
  catalogName: string,
  dependency: string,
): CatalogEntry {
  const visited = new Set([`${catalogName}:${dependency}`]);
  let entry = lookupCatalogEntry(catalogs, catalogName, dependency);

  let next = parseCatalogReference(entry.value);
  while (next !== null) {
    if (visited.has(`${next}:${dependency}`))
      throw new Error(
        `The catalog definitions of "${dependency}" are recursive`,
      );
    visited.add(`${next}:${dependency}`);
    entry = lookupCatalogEntry(catalogs, next, dependency);
    next = parseCatalogReference(entry.value);
  }

  return entry;
}

export async function saveCatalogs(catalogs: Catalogs): Promise<string[]> {
  const saved: string[] = [];
  for (const access of Object.values(catalogs.files)) {
    if (!access || !dirtyFiles.has(access)) continue;
    dirtyFiles.delete(access);
    await access.save();
    saved.push(access.filePath);
  }
  return saved;
}
