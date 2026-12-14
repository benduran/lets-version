import { existsSync, readFileSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { getChangelogUpdateForPackageInfo } from '../changelog.js';
import { getPackages } from '../getPackages.js';
import * as git from '../git.js';
import * as install from '../install.js';
import {
  applyRecommendedBumpsByPackage,
  getRecommendedBumpsByPackage,
  getSynchronizedBumpsByPackage,
} from '../lets-version.js';
import { BumpType } from '../types.js';
import { createTempRepo } from './helpers.js';

vi.mock('../git.js', async importOriginal => {
  const actual = await importOriginal<typeof git>();
  return {
    ...actual,
    gitCommit: vi.fn(),
    gitPush: vi.fn(),
    gitPushTags: vi.fn(),
    gitTag: vi.fn(),
  };
});

vi.mock('../install.js', () => ({
  installDependencies: vi.fn(),
}));

vi.mock('../getPackageManager.js', () => ({
  getPackageManager: vi.fn(async () => 'npm'),
}));

describe('apply-bumps tests', () => {
  const repos: Awaited<ReturnType<typeof createTempRepo>>[] = [];
  const spies: { mockRestore: () => void }[] = [];

  async function createRepo() {
    const repo = await createTempRepo();
    repos.push(repo);
    return { ...repo, packageJSONPath: path.join(repo.cwd, 'package.json') };
  }

  beforeEach(() => {
    vi.clearAllMocks();
    spies.length = 0;
    for (const method of ['info', 'warn'] as const)
      spies.push(vi.spyOn(console, method).mockImplementation(() => undefined));
  });

  afterEach(() => {
    for (const spy of spies) spy.mockRestore();
  });

  const baseOpts = (cwd: string) => ({
    allowUncommitted: true,
    cwd,
    force: true,
    noChangelog: true,
    noFetchAll: true,
    noFetchTags: true,
    noInstall: true,
    yes: true,
  });

  it('Should not commit, tag or push when noCommit is set', async () => {
    const { cwd, packageJSONPath } = await createRepo();

    const result = await applyRecommendedBumpsByPackage({
      ...baseOpts(cwd),
      noCommit: true,
    });

    expect(result?.bumps.map(b => b.to)).toEqual(['1.0.1']);
    expect(JSON.parse(readFileSync(packageJSONPath, 'utf8')).version).toBe(
      '1.0.1',
    );
    expect(git.gitCommit).not.toHaveBeenCalled();
    expect(git.gitTag).not.toHaveBeenCalled();
    expect(git.gitPush).not.toHaveBeenCalled();
    expect(git.gitPushTags).not.toHaveBeenCalled();
  });

  it('Should commit and tag but not push when noPush is set', async () => {
    const { cwd } = await createRepo();

    await applyRecommendedBumpsByPackage({ ...baseOpts(cwd), noPush: true });

    expect(git.gitCommit).toHaveBeenCalledTimes(1);
    expect(git.gitTag).toHaveBeenCalledWith('pkg@1.0.1', cwd);
    expect(git.gitPush).not.toHaveBeenCalled();
    expect(git.gitPushTags).not.toHaveBeenCalled();
  });

  it('Should commit, tag and push by default', async () => {
    const { cwd } = await createRepo();

    await applyRecommendedBumpsByPackage(baseOpts(cwd));

    expect(git.gitCommit).toHaveBeenCalledTimes(1);
    expect(git.gitTag).toHaveBeenCalledWith('pkg@1.0.1', cwd);
    expect(git.gitPush).toHaveBeenCalledWith(cwd);
    expect(git.gitPushTags).toHaveBeenCalledWith(['pkg@1.0.1'], cwd);
  });

  it('Should only stage the files it wrote', async () => {
    const { cwd, packageJSONPath } = await createRepo();
    const changelogPath = path.join(cwd, 'CHANGELOG.md');

    await applyRecommendedBumpsByPackage({
      ...baseOpts(cwd),
      noChangelog: false,
      noPush: true,
    });

    expect(existsSync(changelogPath)).toBe(true);
    expect(git.gitCommit).toHaveBeenCalledWith(
      'Version Bump',
      'pkg@1.0.1',
      '',
      cwd,
      [packageJSONPath, changelogPath],
    );
  });

  it.each([
    ['null', () => null, false],
    ['a custom string', () => 'CUSTOM\n', true],
  ])(
    'Should %s a changelog entry when the entry formatter returns %s',
    async (_name, formatter, writesFile) => {
      const { cwd } = await createRepo();
      const changelogPath = path.join(cwd, 'CHANGELOG.md');

      await applyRecommendedBumpsByPackage({
        ...baseOpts(cwd),
        customConfig: { changelog: { changeLogEntryFormatter: formatter } },
        noChangelog: false,
        noCommit: true,
      });

      expect(existsSync(changelogPath)).toBe(writesFile);
      if (writesFile)
        expect(readFileSync(changelogPath, 'utf8')).toBe('CUSTOM\n');
    },
  );

  it('Should reject an invalid releaseAs even when there are no commits', async () => {
    const { cwd } = await createRepo();
    const opts = { cwd, noFetchAll: true, noFetchTags: true };

    await expect(
      getRecommendedBumpsByPackage({ ...opts, releaseAs: 'bogus' }),
    ).rejects.toThrow('Invalid releaseAs of "bogus"');
    await expect(
      getRecommendedBumpsByPackage({ ...opts, releaseAs: '1' }),
    ).rejects.toThrow('Invalid releaseAs of "1"');
  });

  it('Should release an exact version written as a normalized semver', async () => {
    const { cwd } = await createRepo();

    const { bumps } = await getRecommendedBumpsByPackage({
      cwd,
      force: true,
      noFetchAll: true,
      noFetchTags: true,
      releaseAs: 'v2.0.0',
    });

    expect(bumps.map(b => [b.type, b.to])).toEqual([[BumpType.EXACT, '2.0.0']]);
  });

  it('Should reject a package whose version is not semver before writing anything', async () => {
    const { cwd, packageJSONPath } = await createRepo();
    const invalid = '{"name":"pkg","version":"banana"}';
    await writeFile(packageJSONPath, invalid);

    await expect(
      applyRecommendedBumpsByPackage({ ...baseOpts(cwd), noCommit: true }),
    ).rejects.toThrow(/"banana" is not a valid semver version/);
    expect(readFileSync(packageJSONPath, 'utf8')).toBe(invalid);
  });

  it('Should give a package that is only bumped by a dependency one changelog entry', async () => {
    const cwd = path.join(import.meta.dirname, 'test1');
    const { bumps } = await getSynchronizedBumpsByPackage(
      { cwd },
      new Map([['d', BumpType.PATCH]]),
      await getPackages(cwd),
      new Map(),
    );

    const updates = getChangelogUpdateForPackageInfo({ bumps, commits: [] });
    const headersByName = Object.fromEntries(
      updates.map(u => {
        const entries = Object.values(u.entries);
        expect(entries).toHaveLength(1);
        return [
          u.bumpRecommendation.packageInfo.name,
          entries[0]?.lines[0]?.header,
        ];
      }),
    );

    expect(headersByName).toEqual({
      a: 'Version bump due to parent version bump',
      b: 'Version bump due to parent version bump',
      c: 'Version bump due to parent version bump',
      d: 'Version bump forced for all',
    });
  });

  it('Should run the package manager install once', async () => {
    const { cwd } = await createRepo();

    await applyRecommendedBumpsByPackage({
      ...baseOpts(cwd),
      noCommit: true,
      noInstall: false,
    });

    expect(install.installDependencies).toHaveBeenCalledTimes(1);
    expect(install.installDependencies).toHaveBeenCalledWith('npm', cwd);
  });

  it('Should restore the original files when the install fails', async () => {
    const { cwd, packageJSONPath } = await createRepo();
    const original = readFileSync(packageJSONPath, 'utf8');
    vi.mocked(install.installDependencies).mockImplementationOnce(() => {
      throw new Error('offline');
    });

    await expect(
      applyRecommendedBumpsByPackage({
        ...baseOpts(cwd),
        noCommit: true,
        noInstall: false,
      }),
    ).rejects.toThrow(/Failed to synchronize lock files with npm/);
    expect(readFileSync(packageJSONPath, 'utf8')).toBe(original);
  });

  it('Should not change any file during a dry run', async () => {
    const { cwd, packageJSONPath } = await createRepo();
    const original = readFileSync(packageJSONPath, 'utf8');

    const result = await applyRecommendedBumpsByPackage({
      ...baseOpts(cwd),
      dryRun: true,
      noChangelog: false,
    });

    expect(result?.bumps.map(b => b.to)).toEqual(['1.0.1']);
    expect(readFileSync(packageJSONPath, 'utf8')).toBe(original);
    expect(existsSync(path.join(cwd, 'CHANGELOG.md'))).toBe(false);
    expect(install.installDependencies).not.toHaveBeenCalled();
    expect(git.gitCommit).not.toHaveBeenCalled();
  });
});
