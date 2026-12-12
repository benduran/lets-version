import os from 'node:os';

import chalk from 'chalk';
import type { DepType, PackageInfo } from './types.js';
import { LocalDependencyGraphNode } from './types.js';
import { isPackageJSONDependencyKeySupported } from './util.js';

/**
 * Scans the repository for all packages
 * and builds a local-only dependency graph
 * representation
 */
// biome-ignore lint/suspicious/useAwait: Preserve the promise-returning public API.
export async function buildLocalDependencyGraph(allPackages: PackageInfo[]) {
  const allPackagesByName = new Map(
    allPackages.map(p => [
      p.name,
      new LocalDependencyGraphNode({ ...p, deps: [], depType: 'self' }),
    ]),
  );

  const makeMagic = (
    node: LocalDependencyGraphNode,
    visited: Set<string>,
    stack: Set<string>,
  ) => {
    if (stack.has(node.name)) {
      // Cycle detected
      throw new Error(
        `a cycle was detected in your dependency graph. check the package.json files for the following packages:${
          os.EOL
        }${chalk.magenta('➡️')} ${chalk.magenta(Array.from(stack).join(' ➡️ '))}`,
      );
    }

    if (visited.has(node.name)) {
      return;
    }

    visited.add(node.name);
    stack.add(node.name);

    for (const pjsonKey of Object.keys(node.pkg)) {
      if (!isPackageJSONDependencyKeySupported(pjsonKey, true, true)) continue;

      // we are now in dep-land
      for (const depname of Object.keys(node.pkg[pjsonKey] ?? {})) {
        const isMonorepoDep = allPackagesByName.get(depname);
        if (!isMonorepoDep) continue;

        // we have a monorepo-specific dep
        const monorepoDepNode = new LocalDependencyGraphNode({
          ...isMonorepoDep,
          deps: [],
          depType: pjsonKey as DepType,
        });

        node.deps.push(monorepoDepNode);
        makeMagic(monorepoDepNode, visited, stack);
      }
    }

    stack.delete(node.name);
  };

  for (const node of allPackagesByName.values()) {
    makeMagic(node, new Set(), new Set());
  }

  return Array.from(allPackagesByName.values());
}
