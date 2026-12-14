import semver from 'semver';
import type { LiteralUnion } from 'type-fest';

import type { Catalogs } from './catalogs.js';
import { gitCurrentSHA } from './git.js';
import type { DependencySections } from './localDependencyGraph.js';
import { localDependencies } from './localDependencyGraph.js';
import { DEFAULT_CWD, resolvePath } from './paths.js';
import type { DependencyRangeUpdate } from './ranges.js';
import { planDependencyRange } from './ranges.js';
import { bumpTypeForPreset, parseReleaseAs } from './release.js';
import type { ReleaseAsPresets } from './types.js';
import { BumpRecommendation, BumpType, PackageInfo } from './types.js';

export async function getBumpRecommendationForPackageInfo(
  packageInfo: PackageInfo,
  from: string | null,
  bumpType: BumpType,
  parentBump?: BumpRecommendation,
  releaseAs?: ReleaseAsPresets | string,
  preid?: string,
  uniqify = false,
  cwd = DEFAULT_CWD,
): Promise<BumpRecommendation> {
  const release = parseReleaseAs(releaseAs);
  const isExactRelease = release.kind === 'exact';
  const preset = release.kind === 'preset' ? release.preset : undefined;

  let isPrerelease = false;
  let bumpTypeToUse = bumpType;
  const presetBumpType = preset ? bumpTypeForPreset(preset) : null;

  if (isExactRelease) bumpTypeToUse = BumpType.EXACT;
  else if (presetBumpType !== null) {
    bumpTypeToUse = presetBumpType;
    if (presetBumpType === BumpType.PRERELEASE) {
      isPrerelease = true;
      preid = preid || preset;
    }
  }

  if (preid) isPrerelease = true;

  let releaseType: 'prerelease' | 'patch' | 'minor' | 'major' = 'major';
  if (isPrerelease) releaseType = 'prerelease';
  else if (bumpTypeToUse === BumpType.PATCH) releaseType = 'patch';
  else if (bumpTypeToUse === BumpType.MINOR) releaseType = 'minor';

  const newBump =
    release.kind === 'exact'
      ? release.version
      : semver.inc(packageInfo.version, releaseType, undefined, preid);
  const fromToUse = isPrerelease || releaseAs ? packageInfo.version : from;
  let to = fromToUse && newBump ? newBump : packageInfo.version;

  if (uniqify) {
    const sha = await gitCurrentSHA(resolvePath(cwd));
    to = semver.prerelease(to)
      ? `${to}.${uniqifyIdentifier(sha)}`
      : `${to}-${uniqifyIdentifier(sha)}`;
  }

  return new BumpRecommendation(
    packageInfo,
    fromToUse,
    to,
    bumpTypeToUse,
    parentBump,
  );
}

function uniqifyIdentifier(sha: string): string {
  return /^\d+$/.test(sha) ? `sha${sha}` : sha;
}

export type SynchronizeBumpsOpts = DependencySections & {
  catalogs: Catalogs;
  cwd?: string | undefined;
  exact: boolean;
  preid: string | undefined;
  releaseAs: LiteralUnion<ReleaseAsPresets, string>;
  uniqify: boolean;
};

export type SynchronizedBumps = {
  bumps: BumpRecommendation[];
  bumpsByPackageName: Map<string, BumpRecommendation>;
  packages: PackageInfo[];
  updates: (DependencyRangeUpdate & { dependent: string })[];
};

export async function synchronizeBumps(
  seeds: BumpRecommendation[],
  allPackages: PackageInfo[],
  opts: SynchronizeBumpsOpts,
): Promise<SynchronizedBumps> {
  const { updatePeer = false, updateOptional = false } = opts;
  const working = allPackages.map(
    p => new PackageInfo({ ...p, pkg: structuredClone(p.pkg) }),
  );
  const infoByName = new Map(working.map(p => [p.name, p]));
  const isMonorepoRoot = (p: PackageInfo) =>
    p.root && working.some(q => !q.root);
  const edges = working
    .filter(p => !isMonorepoRoot(p))
    .flatMap(dependent =>
      localDependencies(dependent.pkg, name => infoByName.has(name), {
        updateOptional,
        updatePeer,
      }).map(dependency => ({ dependent, ...dependency })),
    );
  const dependentsOf = new Map<string, PackageInfo[]>();
  for (const { dependent, name } of edges)
    dependentsOf.set(name, [...(dependentsOf.get(name) ?? []), dependent]);

  const bumpTypeByName = new Map(seeds.map(s => [s.packageInfo.name, s.type]));
  const causedBy = new Map<string, string>();
  const order = seeds.map(s => s.packageInfo.name);
  const scheduled = new Set(order);
  const pending = [...order].reverse();

  while (pending.length > 0) {
    const dependencyName = pending.pop() ?? '';
    if (!scheduled.has(dependencyName)) {
      scheduled.add(dependencyName);
      order.push(dependencyName);
    }
    const required = bumpTypeByName.get(dependencyName) ?? BumpType.PATCH;
    const newlyBumped: PackageInfo[] = [];
    for (const dependent of dependentsOf.get(dependencyName) ?? []) {
      if ((bumpTypeByName.get(dependent.name) ?? -1) < required) {
        if (!bumpTypeByName.has(dependent.name))
          causedBy.set(dependent.name, dependencyName);
        bumpTypeByName.set(dependent.name, required);
        newlyBumped.push(dependent);
      }
    }
    pending.push(...newlyBumped.reverse().map(p => p.name));
  }

  const bumpsByPackageName = new Map<string, BumpRecommendation>();
  for (const name of order) {
    const packageInfo = infoByName.get(name);
    const bumpType = bumpTypeByName.get(name);
    if (!packageInfo || bumpType === undefined) continue;
    const seed = seeds.find(s => s.packageInfo.name === name);
    const cause = causedBy.get(name);

    const bump = await getBumpRecommendationForPackageInfo(
      packageInfo,
      seed ? seed.from : packageInfo.version,
      bumpType,
      cause ? bumpsByPackageName.get(cause) : undefined,
      opts.releaseAs,
      opts.preid,
      opts.uniqify,
      opts.cwd,
    );
    packageInfo.version = bump.to;
    packageInfo.pkg.version = bump.to;
    bumpsByPackageName.set(name, bump);
  }

  const updates: SynchronizedBumps['updates'] = [];
  for (const { dependent, name, reference, section } of edges) {
    const bumped = bumpsByPackageName.get(name);
    if (!bumped) continue;
    const update = planDependencyRange({
      catalogs: opts.catalogs,
      exact: opts.exact,
      name,
      reference,
      version: bumped.to,
    });
    if (!update) continue;

    if (update.kind === 'catalog') {
      update.entry.access.set(update.entry.path, update.value);
    } else {
      const dependencies = dependent.pkg[section];
      if (dependencies && typeof dependencies === 'object')
        (dependencies as Record<string, string>)[name] = update.value;
    }
    updates.push({ ...update, dependent: dependent.name });
  }

  return {
    bumps: [...bumpsByPackageName.values()],
    bumpsByPackageName,
    packages: [...bumpsByPackageName.values()].map(b => b.packageInfo),
    updates,
  };
}
