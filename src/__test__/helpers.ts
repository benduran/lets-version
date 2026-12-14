import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { exec } from '../exec.js';

export async function createTempRepo() {
  const cwd = await mkdtemp(path.join(os.tmpdir(), 'lets-version-test-'));
  const git = (...args: string[]) => exec('git', args, { cwd, stdio: 'pipe' });

  await writeFile(
    path.join(cwd, 'package.json'),
    JSON.stringify({ name: 'pkg', version: '1.0.0' }, null, 2),
  );
  await git('init');
  await git('config', 'user.email', 'test@test.test');
  await git('config', 'user.name', 'test');
  await git('add', '-A');
  await git('commit', '-m', 'initial');

  return {
    cleanup: () => rm(cwd, { force: true, recursive: true }),
    cwd,
    git,
  };
}
