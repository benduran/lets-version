import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { exec } from '../exec.js';

describe('exec.js tests', () => {
  let cwd = '';

  beforeAll(async () => {
    cwd = await mkdtemp(path.join(os.tmpdir(), 'lets-version-exec-'));
  });

  afterAll(async () => {
    if (cwd) await rm(cwd, { force: true, recursive: true });
  });

  it('Should reject instead of hanging when the executable is missing', async () => {
    await expect(
      exec('definitely-not-a-real-binary', [], { cwd, stdio: 'pipe' }),
    ).rejects.toThrow();
  });

  it('Should preserve arguments that contain spaces', async () => {
    const output = await exec(
      process.execPath,
      [
        '-e',
        'console.log(JSON.stringify(process.argv.slice(1)))',
        'a b',
        'c d',
      ],
      { cwd, stdio: 'pipe' },
    );

    expect(JSON.parse(output)).toEqual(['a b', 'c d']);
  });

  it('Should reject with the stderr output when the command exits nonzero', async () => {
    await expect(
      exec(process.execPath, ['-e', "console.error('boom'); process.exit(3)"], {
        cwd,
        stdio: 'pipe',
      }),
    ).rejects.toThrow('boom');
  });

  it('Should write the provided input to stdin', async () => {
    const output = await exec(
      process.execPath,
      ['-e', 'process.stdin.pipe(process.stdout)'],
      { cwd, input: 'ping', stdio: 'pipe' },
    );

    expect(output).toBe('ping');
  });
});
