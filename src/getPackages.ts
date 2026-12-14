import { DEFAULT_CWD, isPathInside } from './paths.js';
import { PackageInfo } from './types.js';
import { loadWorkspace } from './workspace.js';

export async function getPackages(cwd = DEFAULT_CWD): Promise<PackageInfo[]> {
  return (await loadWorkspace(cwd)).packages;
}

export async function getAllPackagesChangedBasedOnFilesModified(
  filesModified: string[],
  packages: PackageInfo[],
  cwd = DEFAULT_CWD,
): Promise<PackageInfo[]> {
  const packagesToCheck = packages?.length ? packages : await getPackages(cwd);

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

export function filterPackagesByNames(
  packages: PackageInfo[],
  names: string[] | undefined,
): PackageInfo[] {
  const namesSet = new Set(names ?? []);
  const matches =
    namesSet.size === 0 ? packages : packages.filter(p => namesSet.has(p.name));
  const isMonorepo = packages.some(p => !p.root);

  return isMonorepo
    ? matches.filter(p => !p.root || namesSet.has(p.name))
    : matches;
}
