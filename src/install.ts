import { execSync } from 'node:child_process';

export function installDependencies(packageManager: string, cwd: string) {
  execSync(`${packageManager} install`, { cwd, stdio: 'inherit' });
}
