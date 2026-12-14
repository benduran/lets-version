import path from 'node:path';
import semver from 'semver';
import { describe, expect, it, vi } from 'vitest';
import { loadCatalogs } from '../catalogs.js';
import type { SynchronizeBumpsOpts } from '../dependencies.js';
import {
  getBumpRecommendationForPackageInfo,
  synchronizeBumps,
} from '../dependencies.js';
import { BumpRecommendation, BumpType, PackageInfo } from '../types.js';

vi.mock('../git.js', () => ({
  gitCurrentSHA: vi.fn(async () => '0123456'),
}));

const createPackage = (
  name: string,
  fields: Record<string, unknown> = {},
  root = false,
) =>
  new PackageInfo({
    isPrivate: false,
    name,
    packageJSONPath: path.join(name, 'package.json'),
    packagePath: name,
    pkg: { name, version: '1.0.0', ...fields },
    root,
    version: '1.0.0',
  });

const sync = (
  packages: PackageInfo[],
  seedTypes: Record<string, BumpType>,
  opts: Partial<SynchronizeBumpsOpts> = {},
) => {
  const byName = new Map(packages.map(p => [p.name, p]));
  const seeds = Object.entries(seedTypes).flatMap(([name, type]) => {
    const packageInfo = byName.get(name);
    return packageInfo
      ? [new BumpRecommendation(packageInfo, '1.0.0', '1.0.0', type)]
      : [];
  });
  return synchronizeBumps(seeds, packages, {
    catalogs: loadCatalogs('npm', {}),
    cwd: process.cwd(),
    exact: false,
    preid: '',
    releaseAs: 'auto',
    uniqify: false,
    ...opts,
  });
};

const versions = (result: Awaited<ReturnType<typeof sync>>) =>
  Object.fromEntries(result.bumps.map(b => [b.packageInfo.name, b.to]));

describe('synchronizeBumps tests', () => {
  it('Should bump the top of a diamond once from its original version', async () => {
    const packages = [
      createPackage('a', { dependencies: { b: '^1.0.0', c: '^1.0.0' } }),
      createPackage('b', { dependencies: { d: '^1.0.0' } }),
      createPackage('c', { dependencies: { d: '^1.0.0' } }),
      createPackage('d'),
    ];

    const result = await sync(packages, { d: BumpType.MINOR });

    expect(versions(result)).toEqual({
      a: '1.1.0',
      b: '1.1.0',
      c: '1.1.0',
      d: '1.1.0',
    });
    expect(
      result.bumps.find(b => b.packageInfo.name === 'a')?.packageInfo.pkg
        .dependencies,
    ).toEqual({
      b: '^1.1.0',
      c: '^1.1.0',
    });
  });

  it('Should terminate when the dependency graph has a cycle', async () => {
    const packages = [
      createPackage('a', { dependencies: { b: '^1.0.0' } }),
      createPackage('b', { dependencies: { a: '^1.0.0' } }),
    ];

    const result = await sync(packages, { a: BumpType.PATCH });

    expect(versions(result)).toEqual({ a: '1.0.1', b: '1.0.1' });
    expect(
      result.bumps.find(b => b.packageInfo.name === 'a')?.packageInfo.pkg
        .dependencies,
    ).toEqual({ b: '^1.0.1' });
  });

  it('Should bump a dependent once even when it lists the dependency in two sections', async () => {
    const packages = [
      createPackage('a', {
        dependencies: { d: '^1.0.0' },
        devDependencies: { d: '~1.0.0' },
      }),
      createPackage('d'),
    ];

    const result = await sync(packages, { d: BumpType.MINOR });

    expect(versions(result)).toEqual({ a: '1.1.0', d: '1.1.0' });
    expect(
      result.bumps.find(b => b.packageInfo.name === 'a')?.packageInfo.pkg,
    ).toMatchObject({
      dependencies: { d: '^1.1.0' },
      devDependencies: { d: '~1.1.0' },
    });
  });

  it('Should not mutate the packages that were passed in', async () => {
    const packages = [
      createPackage('a', { dependencies: { d: '^1.0.0' } }),
      createPackage('d'),
    ];
    const before = JSON.stringify(packages);

    await sync(packages, { d: BumpType.MINOR });

    expect(JSON.stringify(packages)).toBe(before);
  });

  it('Should only cascade through peer and optional dependencies when asked', async () => {
    const packages = [
      createPackage('peer', { peerDependencies: { d: '^1.0.0' } }),
      createPackage('optional', { optionalDependencies: { d: '^1.0.0' } }),
      createPackage('d'),
    ];

    expect(
      Object.keys(versions(await sync(packages, { d: BumpType.MINOR }))),
    ).toEqual(['d']);
    const updated = await sync(
      packages,
      { d: BumpType.MINOR },
      { updateOptional: true, updatePeer: true },
    );
    expect(versions(updated)).toEqual({
      d: '1.1.0',
      optional: '1.1.0',
      peer: '1.1.0',
    });
  });

  it('Should skip a monorepo root that only depends on a bumped package', async () => {
    const lib = createPackage('lib');
    const root = createPackage(
      'root',
      { devDependencies: { lib: '1.0.0' } },
      true,
    );

    const result = await sync([root, lib], { lib: BumpType.PATCH });

    expect(versions(result)).toEqual({ lib: '1.0.1' });
  });

  it('Should bump the root of a single-package repository', async () => {
    const result = await sync([createPackage('root', {}, true)], {
      root: BumpType.MINOR,
    });

    expect(versions(result)).toEqual({ root: '1.1.0' });
  });

  it('Should keep uniqified versions valid when the short sha is all digits', async () => {
    const info = createPackage('root');
    const stable = await getBumpRecommendationForPackageInfo(
      info,
      '1.0.0',
      BumpType.PATCH,
      undefined,
      undefined,
      undefined,
      true,
    );
    const prerelease = await getBumpRecommendationForPackageInfo(
      createPackage('root', { version: '1.0.0-beta.1' }),
      '1.0.0-beta.1',
      BumpType.PRERELEASE,
      undefined,
      undefined,
      'beta',
      true,
    );

    expect(semver.valid(stable.to)).toBe('1.0.1-sha0123456');
    expect(semver.valid(prerelease.to)).toBeTruthy();
    expect(prerelease.to).toContain('0123456');
  });
});
