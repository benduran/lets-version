import { execSync } from 'node:child_process';
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const sandbox = mkdtempSync(path.join(tmpdir(), 'lets-version-smoke-'));
const run = (command, cwd) => execSync(command, { cwd, stdio: 'inherit' });

const libraryCheck = `
const api = await import('@better-builds/lets-version');
for (const name of ['listPackages', 'getRecommendedBumpsByPackage', 'applyRecommendedBumpsByPackage'])
  if (typeof api[name] !== 'function') throw new Error('missing export: ' + name);
const packages = await api.listPackages({ cwd: process.cwd() });
if (packages.map(pkg => pkg.name).join(',') !== 'lets-version-smoke')
  throw new Error('the library could not list the sandbox package');
`;

try {
  run(`mise x -- pnpm pack --pack-destination "${sandbox}"`, root);
  const tarballName = readdirSync(sandbox).find(file => file.endsWith('.tgz'));
  if (!tarballName) throw new Error('pnpm pack produced no tarball');

  writeFileSync(
    path.join(sandbox, 'package.json'),
    JSON.stringify({
      name: 'lets-version-smoke',
      private: true,
      version: '0.0.0',
    }),
  );
  writeFileSync(path.join(sandbox, 'check-library.mjs'), libraryCheck);

  run(
    `npm install --no-audit --no-fund "${path.join(sandbox, tarballName)}"`,
    sandbox,
  );
  run('node check-library.mjs', sandbox);
  run(
    'node node_modules/@better-builds/lets-version/dist/cli.js --version',
    sandbox,
  );
  run('node node_modules/@better-builds/lets-version/dist/cli.js ls', sandbox);
  process.stdout.write('Packed package smoke test passed\n');
} finally {
  rmSync(sandbox, { force: true, recursive: true });
}
