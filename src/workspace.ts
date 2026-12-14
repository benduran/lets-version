import { readFile } from 'node:fs/promises';
import path from 'node:path';

import mapWorkspaces from '@npmcli/map-workspaces';
import type { PackageJson } from 'type-fest';
import yaml from 'yaml';
import type { CatalogFile, Catalogs, PathAccess } from './catalogs.js';
import { jsonAccess, loadCatalogs, yamlAccess } from './catalogs.js';
import { getPackageManager } from './getPackageManager.js';
import { DEFAULT_CWD, isPathInside, resolvePath } from './paths.js';
import { PackageInfo } from './types.js';
import { readTextIfPresent } from './util.js';

export type Workspace = {
  catalogs: Catalogs;
  packageManager: string;
  root: PackageInfo;
  packages: PackageInfo[];
};

export async function readPackageJSON(filePath: string): Promise<PackageJson> {
  return JSON.parse(await readFile(filePath, 'utf8')) as PackageJson;
}

async function readYAMLDocument(filePath: string) {
  const text = await readTextIfPresent(filePath);
  if (text === null) return null;

  const doc = yaml.parseDocument(text);
  const error = doc.errors[0];
  if (error) throw new Error(`${filePath} is not valid YAML: ${error.message}`);

  return doc;
}

function workspacePatterns(pkg: PackageJson): string[] | null {
  const { workspaces } = pkg;
  if (Array.isArray(workspaces)) return workspaces;
  if (workspaces && Array.isArray(workspaces.packages))
    return workspaces.packages;
  return null;
}

async function loadWorkspacePackages(
  root: string,
  patterns: string[] | null,
): Promise<PackageInfo[]> {
  if (!patterns?.length) return [];

  const folders = await mapWorkspaces({
    cwd: root,
    pkg: { workspaces: patterns } as PackageJson,
  });
  const packages: PackageInfo[] = [];

  for (const [folderName, folder] of folders) {
    const packagePath = resolvePath(folder);
    if (!isPathInside(root, packagePath))
      throw new Error(
        `"${packagePath}" is a workspace package that lives outside of the repository root "${root}"`,
      );

    const packageJSONPath = path.join(packagePath, 'package.json');
    const pkg = await readPackageJSON(packageJSONPath);
    const name = pkg.name || folderName;
    packages.push(
      new PackageInfo({
        isPrivate: pkg.private ?? false,
        name,
        packageJSONPath,
        packagePath,
        pkg,
        root: false,
        version: pkg.version || '',
      }),
    );
  }

  return packages;
}

type YAMLDocument = Awaited<ReturnType<typeof readYAMLDocument>>;

function pnpmWorkspacePatterns(doc: YAMLDocument) {
  const packages = doc?.toJS().packages;
  if (packages === undefined) return null;
  if (!Array.isArray(packages) || packages.some(p => typeof p !== 'string'))
    throw new Error(
      'The "packages" setting of pnpm-workspace.yaml must be a list of patterns',
    );

  return packages as string[];
}

async function catalogFiles(
  root: string,
  packageManager: string,
  rootPJSON: PackageJson,
  pnpmDoc: YAMLDocument,
): Promise<Partial<Record<CatalogFile, PathAccess>>> {
  const packageJSONPath = path.join(root, 'package.json');
  const pnpmWorkspacePath = path.join(root, 'pnpm-workspace.yaml');
  const yarnrcPath = path.join(root, '.yarnrc.yml');
  const files: Partial<Record<CatalogFile, PathAccess>> = {};

  if (packageManager === 'bun')
    files['package.json'] = jsonAccess(packageJSONPath, rootPJSON);
  if (packageManager === 'pnpm' && pnpmDoc)
    files['pnpm-workspace.yaml'] = yamlAccess(pnpmWorkspacePath, pnpmDoc);

  const yarnrcDoc =
    packageManager === 'yarn' ? await readYAMLDocument(yarnrcPath) : null;
  if (yarnrcDoc) files['.yarnrc.yml'] = yamlAccess(yarnrcPath, yarnrcDoc);

  return files;
}

export async function loadWorkspace(cwd = DEFAULT_CWD): Promise<Workspace> {
  const root = resolvePath(cwd);
  const packageJSONPath = path.join(root, 'package.json');
  const rootPJSON = await readPackageJSON(packageJSONPath);
  const packageManager = await getPackageManager(root);
  const pnpmDoc =
    packageManager === 'pnpm'
      ? await readYAMLDocument(path.join(root, 'pnpm-workspace.yaml'))
      : null;

  const patterns =
    packageManager === 'pnpm'
      ? pnpmWorkspacePatterns(pnpmDoc)
      : workspacePatterns(rootPJSON);
  const workspacePackages = await loadWorkspacePackages(root, patterns);
  const rootPackage = new PackageInfo({
    isPrivate: rootPJSON.private || false,
    name: rootPJSON.name || '',
    packageJSONPath,
    packagePath: root,
    pkg: rootPJSON,
    root: true,
    version: rootPJSON.version || '',
  });

  return {
    catalogs: loadCatalogs(
      packageManager,
      await catalogFiles(root, packageManager, rootPJSON, pnpmDoc),
    ),
    packageManager,
    packages: [rootPackage, ...workspacePackages].sort((a, b) =>
      a.name.localeCompare(b.name),
    ),
    root: rootPackage,
  };
}
