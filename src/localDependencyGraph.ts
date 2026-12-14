import type { PackageJson } from 'type-fest';

import type { DepType, PackageInfo } from './types.js';
import { LocalDependencyGraphNode } from './types.js';
import { isPackageJSONDependencyKeySupported } from './util.js';

export type LocalDependency = {
  name: string;
  reference: string;
  section: string;
};

export type DependencySections = {
  updatePeer?: boolean;
  updateOptional?: boolean;
};

export function localDependencies(
  pkg: PackageJson,
  isLocal: (name: string) => boolean,
  { updatePeer = true, updateOptional = true }: DependencySections = {},
): LocalDependency[] {
  return Object.entries(pkg).flatMap(([section, value]) => {
    if (
      !isPackageJSONDependencyKeySupported(
        section,
        updatePeer,
        updateOptional,
      ) ||
      typeof value !== 'object' ||
      value === null
    )
      return [];
    return Object.entries(value)
      .filter(([name]) => name !== pkg.name && isLocal(name))
      .map(([name, reference]) => ({
        name,
        reference: String(reference),
        section,
      }));
  });
}

export function buildLocalDependencyGraph(
  allPackages: PackageInfo[],
  sections?: DependencySections,
): LocalDependencyGraphNode[] {
  const infoByName = new Map(allPackages.map(p => [p.name, p]));
  const nodeByName = new Map(
    allPackages.map(p => [
      p.name,
      new LocalDependencyGraphNode({ ...p, deps: [], depType: 'self' }),
    ]),
  );

  for (const [name, node] of nodeByName) {
    const info = infoByName.get(name);
    if (!info) continue;
    node.deps = localDependencies(
      info.pkg,
      depName => depName !== name && infoByName.has(depName),
      sections,
    ).flatMap(dep => {
      const dependency = infoByName.get(dep.name);
      return dependency
        ? [
            new LocalDependencyGraphNode({
              ...dependency,
              deps: [],
              depType: dep.section as DepType,
            }),
          ]
        : [];
    });
  }

  return [...nodeByName.values()];
}
