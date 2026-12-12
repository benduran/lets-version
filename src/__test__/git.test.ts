import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { exec } from '../exec.js';
import { getPackages } from '../getPackages.js';
import { getLastKnownPublishTagInfoForAllPackages } from '../git.js';

describe('git.js tests', () => {
  let cwd = '';

  // a repo whose "origin" can never be contacted, so any network access at all
  // shows up as a rejection rather than as a slow test
  beforeAll(async () => {
    cwd = await fs.mkdtemp(path.join(os.tmpdir(), 'lets-version-git-'));

    await fs.writeFile(
      path.join(cwd, 'package.json'),
      JSON.stringify(
        { name: 'offline', packageManager: 'bun@1.3.14', version: '1.0.0' },
        null,
        2,
      ),
    );

    const opts = { cwd, stdio: 'pipe' } as const;

    await exec('git init', opts);
    await exec('git config user.email test@test.test', opts);
    await exec('git config user.name test', opts);
    await exec('git add -A', opts);
    await exec('git commit -m initial', opts);
    await exec('git tag offline@1.0.0', opts);
    await exec(`git remote add origin ${path.join(cwd, 'nowhere.git')}`, opts);
  });

  afterAll(async () => {
    if (cwd) await fs.rm(cwd, { force: true, recursive: true });
  });

  it('Should not contact the remote when noFetchTags is set', async () => {
    const packages = await getPackages(cwd);

    await expect(
      getLastKnownPublishTagInfoForAllPackages(packages, true, cwd),
    ).resolves.toBeDefined();
  });

  it('Should still resolve local tags when noFetchTags is set', async () => {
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
});
