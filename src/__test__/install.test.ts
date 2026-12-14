import { execSync } from 'node:child_process';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { installDependencies } from '../install.js';

vi.mock('node:child_process', () => ({ execSync: vi.fn() }));

const execSyncMock = vi.mocked(execSync);

describe('install.js tests', () => {
  beforeEach(() => {
    execSyncMock.mockReset();
  });

  it.each(['npm', 'pnpm', 'yarn', 'bun'])(
    'Should run a single %s install in the target repository',
    packageManager => {
      installDependencies(packageManager, '/repo');

      expect(execSyncMock).toHaveBeenCalledTimes(1);
      expect(execSyncMock).toHaveBeenCalledWith(`${packageManager} install`, {
        cwd: '/repo',
        stdio: 'inherit',
      });
    },
  );

  it('Should let the install failure propagate to the caller', () => {
    execSyncMock.mockImplementationOnce(() => {
      throw new Error('offline');
    });

    expect(() => installDependencies('pnpm', '/repo')).toThrow('offline');
  });
});
