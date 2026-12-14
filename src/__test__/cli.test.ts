import { beforeEach, describe, expect, it, vi } from 'vitest';

import { runCli } from '../cli.js';
import {
  applyRecommendedBumpsByPackage,
  getConventionalCommitsByPackage,
  getLastVersionTagsByPackageName,
  listPackages,
} from '../lets-version.js';

vi.mock('../lets-version.js', () => ({
  applyRecommendedBumpsByPackage: vi.fn(async () => null),
  getChangedFilesSinceBranch: vi.fn(async () => []),
  getChangedFilesSinceBump: vi.fn(async () => []),
  getChangedPackagesSinceBranch: vi.fn(async () => []),
  getChangedPackagesSinceBump: vi.fn(async () => []),
  getConventionalCommitsByPackage: vi.fn(async () => []),
  getLastVersionTagsByPackageName: vi.fn(async () => []),
  getRecommendedBumpsByPackage: vi.fn(async () => ({
    bumps: [],
    bumpsByPackageName: new Map(),
    conventional: [],
    packages: [],
  })),
  listPackages: vi.fn(async () => []),
  localDepGraph: vi.fn(async () => []),
}));

const mocked = vi.mocked;

describe('cli.js tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each(['--noCommit', '--no-commit'])(
    'Should honour %s on apply-bumps',
    async flag => {
      await runCli(['apply-bumps', flag, '--yes']);

      expect(mocked(applyRecommendedBumpsByPackage)).toHaveBeenCalledWith(
        expect.objectContaining({ noCommit: true, yes: true }),
      );
    },
  );

  it.each(['--noPush', '--no-push'])(
    'Should honour %s on apply-bumps',
    async flag => {
      await runCli(['apply-bumps', flag, '--yes']);

      expect(mocked(applyRecommendedBumpsByPackage)).toHaveBeenCalledWith(
        expect.objectContaining({ noPush: true }),
      );
    },
  );

  it.each(['--noFetchAll', '--no-fetch-all'])(
    'Should forward %s to get-conventional-since-bump',
    async flag => {
      await runCli(['get-conventional-since-bump', flag, '--no-fetch-tags']);

      expect(mocked(getConventionalCommitsByPackage)).toHaveBeenCalledWith(
        expect.objectContaining({ noFetchAll: true, noFetchTags: true }),
      );
    },
  );

  it.each(['--noFetchTags', '--no-fetch-tags'])(
    'Should forward %s to last-version-tag',
    async flag => {
      await runCli(['last-version-tag', flag]);

      expect(mocked(getLastVersionTagsByPackageName)).toHaveBeenCalledWith(
        expect.objectContaining({ noFetchTags: true }),
      );
    },
  );

  it('Should exit nonzero for an unknown command', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    await expect(runCli(['bogus-command'])).resolves.toBe(1);
  });

  it('Should exit nonzero for an unknown option', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);

    await expect(runCli(['ls', '--bogus-flag'])).resolves.toBe(1);
  });

  it('Should exit zero and warn when a command has nothing to report', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    await expect(runCli(['ls'])).resolves.toBe(0);

    expect(mocked(listPackages)).toHaveBeenCalledWith({
      cwd: process.cwd(),
    });
    expect(warn).toHaveBeenCalledWith('No packages were detected');
  });

  it('Should print JSON when the json flag is set', async () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => undefined);
    const packages = [{ packagePath: '/x' }];
    mocked(listPackages).mockResolvedValueOnce(packages as never);

    await runCli(['ls', '--json']);

    expect(info).toHaveBeenCalledWith(JSON.stringify(packages, null, 2));
  });
});
