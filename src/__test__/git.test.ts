import { mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

import { afterAll, describe, expect, it } from 'vitest';

import { exec } from '../exec.js';
import { getPackages } from '../getPackages.js';
import {
  getAllFilesChangedSinceTagInfos,
  getLastKnownPublishTagInfoForAllPackages,
  gitCommit,
  gitStatusPaths,
  gitTag,
} from '../git.js';
import { PackageInfo, PublishTagInfo } from '../types.js';
import { createTempRepo } from './helpers.js';

const offlinePackage = {
  name: 'offline',
  packageManager: 'bun@1.3.14',
  version: '1.0.0',
};

describe('git.js tests', () => {
  const repos: Awaited<ReturnType<typeof createTempRepo>>[] = [];

  async function createOfflineRepo(tags: string[] = []) {
    const repo = await createTempRepo();
    repos.push(repo);
    await writeFile(
      path.join(repo.cwd, 'package.json'),
      JSON.stringify(offlinePackage, null, 2),
    );
    await repo.git('add', '-A');
    await repo.git('commit', '-m', 'offline');
    for (const tag of tags) await repo.git('tag', tag);
    await repo.git(
      'remote',
      'add',
      'origin',
      path.join(repo.cwd, 'nowhere.git'),
    );
    return repo;
  }

  afterAll(async () => {
    await Promise.all(
      repos.map(repo => rm(repo.cwd, { force: true, recursive: true })),
    );
  });

  it('Should not contact the remote when noFetchTags is set', async () => {
    const { cwd } = await createOfflineRepo(['offline@1.0.0']);
    const packages = await getPackages(cwd);

    await expect(
      getLastKnownPublishTagInfoForAllPackages(packages, true, cwd),
    ).resolves.toBeDefined();
  });

  it('Should still resolve local tags when noFetchTags is set', async () => {
    const { cwd } = await createOfflineRepo(['offline@1.0.0']);
    const packages = await getPackages(cwd);

    const [info] = await getLastKnownPublishTagInfoForAllPackages(
      packages,
      true,
      cwd,
    );

    expect(info?.packageName).toBe('offline');
    expect(info?.tag).toBe('offline@1.0.0');
    expect(info?.sha).toBeTruthy();
  });

  it('Should not share tag state between repositories', async () => {
    const first = await createOfflineRepo(['offline@1.0.0']);
    const second = await createOfflineRepo(['offline@9.9.9']);
    const [secondInfo] = await getLastKnownPublishTagInfoForAllPackages(
      await getPackages(second.cwd),
      true,
      second.cwd,
    );
    const [firstInfo] = await getLastKnownPublishTagInfoForAllPackages(
      await getPackages(first.cwd),
      true,
      first.cwd,
    );

    expect(firstInfo?.tag).toBe('offline@1.0.0');
    expect(secondInfo?.tag).toBe('offline@9.9.9');
  });

  it('Should see local tags that were created after the first lookup', async () => {
    const { cwd } = await createOfflineRepo();
    const packages = await getPackages(cwd);

    const [before] = await getLastKnownPublishTagInfoForAllPackages(
      packages,
      true,
      cwd,
    );
    await gitTag('offline@1.0.0', cwd);
    const [after] = await getLastKnownPublishTagInfoForAllPackages(
      packages,
      true,
      cwd,
    );

    expect(before?.tag).toBeNull();
    expect(after?.tag).toBe('offline@1.0.0');
  });

  it('Should only match tags that belong to the package', async () => {
    const { cwd } = await createOfflineRepo([
      'offline@1.0.0',
      'offline-extra@9.0.0',
    ]);
    const [packageInfo] = await getPackages(cwd);
    if (!packageInfo) throw new Error('no package was discovered');

    const info = await getLastKnownPublishTagInfoForAllPackages(
      [new PackageInfo({ ...packageInfo, version: '2.0.0' })],
      true,
      cwd,
    );

    expect(info[0]?.tag).toBe('offline@1.0.0');
  });

  it('Should not assign files from sibling packages that share a path prefix', async () => {
    const repo = await createTempRepo();
    repos.push(repo);
    await repo.git('tag', 'pkg@1.0.0');
    for (const folder of ['packages/a', 'packages/ab']) {
      await mkdir(path.join(repo.cwd, folder), { recursive: true });
      await writeFile(path.join(repo.cwd, folder, 'file.txt'), '');
    }
    await repo.git('add', '-A');
    await repo.git('commit', '-m', 'siblings');
    const sha = (await repo.git('rev-parse', 'pkg@1.0.0')).trim();
    const packageA = new PackageInfo({
      isPrivate: false,
      name: 'a',
      packageJSONPath: path.join(repo.cwd, 'packages/a/package.json'),
      packagePath: path.join(repo.cwd, 'packages/a'),
      pkg: { name: 'a', version: '1.0.0' },
      root: false,
      version: '1.0.0',
    });

    const changedFiles = await getAllFilesChangedSinceTagInfos(
      [packageA],
      [new PublishTagInfo('a', 'pkg@1.0.0', sha)],
      repo.cwd,
    );

    expect(changedFiles).toEqual([path.join(repo.cwd, 'packages/a/file.txt')]);
  });

  it('Should commit only the planned files with the intended message', async () => {
    const repo = await createTempRepo();
    const packageJSONPath = path.join(repo.cwd, 'package.json');

    await writeFile(packageJSONPath, '{"name":"pkg","version":"1.0.1"}');
    await writeFile(path.join(repo.cwd, 'unrelated.txt'), 'keep me');

    await gitCommit('header', 'body', '', repo.cwd, [packageJSONPath]);

    expect((await repo.git('log', '-1', '--format=%B')).trim()).toBe(
      'header\n\nbody',
    );
    expect(await gitStatusPaths(repo.cwd)).toEqual([
      path.join(repo.cwd, 'unrelated.txt'),
    ]);
    expect(await repo.git('show', '--name-only', '--format=', 'HEAD')).toBe(
      'package.json\n',
    );
  });

  it('Should pass arguments that contain spaces to git unchanged', async () => {
    const repo = await createTempRepo();
    repos.push(repo);
    await writeFile(path.join(repo.cwd, 'with space.txt'), '');
    await exec('git', ['add', '--', 'with space.txt'], {
      cwd: repo.cwd,
      stdio: 'ignore',
    });

    expect(await gitStatusPaths(repo.cwd)).toEqual([
      path.join(repo.cwd, 'with space.txt'),
    ]);
  });
});
