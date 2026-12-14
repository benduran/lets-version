import { promises as fs } from 'node:fs';
import path from 'node:path';
import mapWorkspaces from '@npmcli/map-workspaces';
import appRootPath from 'app-root-path';
import type { PackageJson } from 'type-fest';
import { exec } from './exec.js';
import { getPackageManager } from './getPackageManager.js';
import { isPathInside, resolvePath } from './paths.js';
import { PackageInfo } from './types.js';
import { detectIfMonorepo } from './workspaces.js';

export async function getPackages(cwd = appRootPath.toString()) {
  const fixedCWD = resolvePath(cwd);
  const pm = await getPackageManager(fixedCWD);

  const rootPJSONPath = path.join(fixedCWD, 'package.json');

  const rootPJSON = JSON.parse(
    await fs.readFile(rootPJSONPath, 'utf8'),
  ) as PackageJson;

  let workspaces = new Map<string, string>();

  if (pm === 'pnpm') {
    try {
      const pnpmOutput = await exec(
        'pnpm',
        ['list', '-r', '--depth', '-1', '--json'],
        {
          cwd: fixedCWD,
          stdio: 'pipe',
        },
      );

      const foundPnpmWorkspaces: Array<{
        name: string;
        path: string;
        private: boolean;
        version: string;
      }> = JSON.parse(pnpmOutput || '');

      workspaces = new Map(
        foundPnpmWorkspaces
          .filter(w => w.name !== rootPJSON.name)
          .map(w => [w.name, w.path]),
      );
    } catch {
      workspaces = new Map();
    }
  } else {
    workspaces = await mapWorkspaces({
      cwd: fixedCWD,
      pkg: rootPJSON,
    });
  }

  const rootPackage = new PackageInfo({
    isPrivate: rootPJSON.private || false,
    name: rootPJSON.name || '',
    packageJSONPath: rootPJSONPath,
    packagePath: path.dirname(rootPJSONPath),
    pkg: rootPJSON,
    root: true,
    version: rootPJSON.version || '',
  });

  const packages = await Promise.all(
    Array.from(workspaces.entries()).map(async ([name, packagePath]) => {
      const pjson = JSON.parse(
        await fs.readFile(path.join(packagePath, 'package.json'), 'utf8'),
      ) as PackageJson;

      return new PackageInfo({
        isPrivate: pjson.private ?? false,
        name,
        packageJSONPath: path.join(packagePath, 'package.json'),
        packagePath,
        pkg: pjson,
        root: false,
        version: pjson.version || '',
      });
    }),
  );

  return [rootPackage, ...packages].sort((a, b) =>
    a.name.localeCompare(b.name),
  );
}

export async function getAllPackagesChangedBasedOnFilesModified(
  filesModified: string[],
  packages: PackageInfo[],
  cwd = appRootPath.toString(),
): Promise<PackageInfo[]> {
  const fixedCWD = resolvePath(cwd);
  const packagesToCheck = packages?.length
    ? packages
    : await getPackages(fixedCWD);

  const out = new Map<string, PackageInfo>();

  for (const filePath of filesModified) {
    const touchedPackage = packagesToCheck.find(p =>
      isPathInside(p.packagePath, filePath),
    );
    if (touchedPackage) {
      const prevTrackedTouchedPackage = out.get(touchedPackage.name);
      const updatedPackage = new PackageInfo({
        ...touchedPackage,
        filesChanged: [
          ...(prevTrackedTouchedPackage?.filesChanged ?? []),
          filePath,
        ],
      });
      out.set(touchedPackage.name, updatedPackage);
    }
  }

  return Array.from(out.values());
}

export async function filterPackagesByNames(
  packages: PackageInfo[],
  names: string[] | undefined,
  cwd = appRootPath.toString(),
): Promise<PackageInfo[]> {
  const fixedCWD = resolvePath(cwd);

  const namesSet = new Set(names ?? []);

  const out =
    namesSet.size === 0 ? packages : packages.filter(p => namesSet.has(p.name));

  const isMonorepo = await detectIfMonorepo(fixedCWD);

  return out.filter(p => (isMonorepo && !p.root) || !isMonorepo);
}
