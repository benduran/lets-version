import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import yaml from 'yaml';

import {
  jsonAccess,
  loadCatalogs,
  parseCatalogReference,
  resolveCatalogEntry,
  yamlAccess,
} from '../catalogs.js';
import { getPackages } from '../getPackages.js';
import { planDependencyRange } from '../ranges.js';
import { loadWorkspace } from '../workspace.js';

const tempDirs: string[] = [];

const pkg = (fields: object) => `${JSON.stringify(fields, null, 2)}\n`;

async function createProject(
  files: Record<string, string>,
  parent = os.tmpdir(),
) {
  const cwd = await mkdtemp(path.join(parent, 'lets-version-workspace-'));
  tempDirs.push(cwd);
  await Promise.all(
    Object.entries(files).map(async ([file, contents]) => {
      await mkdir(path.dirname(path.join(cwd, file)), { recursive: true });
      await writeFile(path.join(cwd, file), contents);
    }),
  );
  return cwd;
}

const member = (name: string) => pkg({ name, version: '1.0.0' });

describe('workspace discovery tests', () => {
  afterEach(async () => {
    await Promise.all(
      tempDirs.splice(0).map(dir => rm(dir, { force: true, recursive: true })),
    );
  });

  it.each([
    ['array', ['packages/*']],
    ['object', { packages: ['packages/*'] }],
  ])(
    'Should discover npm workspace packages declared with the %s form',
    async (_form, workspaces) => {
      const cwd = await createProject({
        'package.json': pkg({
          name: 'root',
          packageManager: 'npm@11.0.0',
          workspaces,
        }),
        'packages/a/package.json': member('a'),
        'packages/b/package.json': member('b'),
      });

      const packages = await getPackages(cwd);

      expect(packages.map(p => [p.name, p.root])).toEqual([
        ['a', false],
        ['b', false],
        ['root', true],
      ]);
      expect((await loadWorkspace(cwd)).packageManager).toBe('npm');
    },
  );

  it('Should discover Bun workspace packages declared with the object form', async () => {
    const cwd = await createProject({
      'package.json': pkg({
        name: 'root',
        packageManager: 'bun@1.3.14',
        workspaces: { packages: ['packages/*'] },
      }),
      'packages/a/package.json': member('a'),
    });

    expect((await getPackages(cwd)).map(p => p.name)).toEqual(['a', 'root']);
    expect((await loadWorkspace(cwd)).packageManager).toBe('bun');
  });

  it('Should discover pnpm workspace packages without running pnpm', async () => {
    const cwd = await createProject({
      'package.json': pkg({ name: 'root', version: '1.0.0' }),
      'packages/a/package.json': member('a'),
      'pnpm-workspace.yaml':
        "packages:\n  - 'packages/*'\nlinkWorkspacePackages: true\n",
    });

    expect((await getPackages(cwd)).map(p => p.name)).toEqual(['a', 'root']);
    expect((await loadWorkspace(cwd)).packageManager).toBe('pnpm');
  });

  it('Should treat a repository without workspace patterns as a single package', async () => {
    const cwd = await createProject({
      'package.json': pkg({ name: 'root', packageManager: 'yarn@4.10.0' }),
    });

    expect((await getPackages(cwd)).map(p => p.name)).toEqual(['root']);
  });

  it('Should reject a pnpm workspace file that is not valid YAML', async () => {
    const cwd = await createProject({
      'package.json': pkg({ name: 'root' }),
      'pnpm-workspace.yaml': 'packages: [unclosed\n',
    });

    await expect(getPackages(cwd)).rejects.toThrow(
      /pnpm-workspace\.yaml is not valid YAML/,
    );
  });

  it('Should reject two workspace packages that share a name', async () => {
    const cwd = await createProject({
      'package.json': pkg({
        name: 'root',
        packageManager: 'npm@11.0.0',
        workspaces: ['packages/*'],
      }),
      'packages/a/package.json': member('same'),
      'packages/b/package.json': member('same'),
    });

    await expect(getPackages(cwd)).rejects.toThrow(
      /multiple workspaces with the same name/,
    );
  });

  it('Should reject a workspace package outside of the repository root', async () => {
    const parent = await createProject({
      'outside/package.json': member('outside'),
    });
    const cwd = await createProject(
      {
        'package.json': pkg({
          name: 'root',
          packageManager: 'npm@11.0.0',
          workspaces: ['../outside'],
        }),
      },
      parent,
    );

    await expect(getPackages(cwd)).rejects.toThrow(
      /outside of the repository root/,
    );
  });

  it('Should not inherit the package manager of an enclosing repository', async () => {
    const cwd = await createProject(
      { 'package.json': pkg({ name: 'root', workspaces: ['packages/*'] }) },
      import.meta.dirname,
    );

    await expect(getPackages(cwd)).rejects.toThrow(
      /failed to detect the package manager/,
    );
  });
});

describe('catalog tests', () => {
  afterEach(async () => {
    await Promise.all(
      tempDirs.splice(0).map(dir => rm(dir, { force: true, recursive: true })),
    );
  });

  const pnpmProjects: Record<string, string> = {
    entries: `catalog:\n  entries:\n    react: ^19.0.0\n  mode: prefer\ncatalogs:\n  react18:\n    react: ^18.3.1\n`,
    map: `# shared versions\ncatalog:\n  react: ^19.0.0\ncatalogs:\n  react18:\n    react: ^18.3.1\n`,
    namedDefault: `catalogs:\n  default:\n    react: ^19.0.0\n  react18:\n    react: ^18.3.1\n`,
  };

  it.each(Object.entries(pnpmProjects))(
    'Should resolve pnpm catalogs declared with the %s form',
    async (_form, workspaceFile) => {
      const cwd = await createProject({
        'package.json': pkg({ name: 'root' }),
        'pnpm-workspace.yaml': workspaceFile,
      });
      const { catalogs } = await loadWorkspace(cwd);

      const defaultEntry = resolveCatalogEntry(catalogs, '', 'react');
      const namedEntry = resolveCatalogEntry(catalogs, 'react18', 'react');

      expect([defaultEntry.value, namedEntry.value]).toEqual([
        '^19.0.0',
        '^18.3.1',
      ]);
      expect(defaultEntry.access.filePath).toBe(
        path.join(cwd, 'pnpm-workspace.yaml'),
      );
      expect(() => resolveCatalogEntry(catalogs, 'react17', 'react')).toThrow(
        /No catalog defines an entry for "react"/,
      );
    },
  );

  it.each([
    ['top-level', { root: [] }],
    ['nested', { root: ['workspaces'] }],
  ])(
    'Should resolve Bun catalogs declared with the %s form',
    async (_form, { root }) => {
      const cwd = await createProject({
        'package.json': pkg({
          name: 'root',
          packageManager: 'bun@1.3.14',
          ...(root.length > 0
            ? {
                workspaces: {
                  catalog: { react: '^19.0.0' },
                  catalogs: { testing: { jest: '30.0.0' } },
                },
              }
            : {
                catalog: { react: '^19.0.0' },
                catalogs: { testing: { jest: '30.0.0' } },
              }),
        }),
      });
      const { catalogs } = await loadWorkspace(cwd);

      expect(resolveCatalogEntry(catalogs, '', 'react').value).toBe('^19.0.0');
      expect(resolveCatalogEntry(catalogs, 'testing', 'jest').value).toBe(
        '30.0.0',
      );
      expect(resolveCatalogEntry(catalogs, '', 'react').path).toEqual([
        ...(root.length > 0 ? ['workspaces'] : []),
        'catalog',
        'react',
      ]);
    },
  );

  it('Should resolve Yarn catalogs', async () => {
    const cwd = await createProject({
      '.yarnrc.yml':
        'catalog:\n  react: ^19.0.0\ncatalogs:\n  react18:\n    react: ^18.3.1\n',
      'package.json': pkg({ name: 'root', packageManager: 'yarn@4.10.0' }),
    });
    const { catalogs } = await loadWorkspace(cwd);

    expect(resolveCatalogEntry(catalogs, '', 'react').value).toBe('^19.0.0');
    expect(resolveCatalogEntry(catalogs, 'react18', 'react').value).toBe(
      '^18.3.1',
    );
  });

  it('Should reject catalog references for package managers without catalogs', async () => {
    const cwd = await createProject({
      'package.json': pkg({ name: 'root', packageManager: 'npm@11.0.0' }),
    });
    const { catalogs } = await loadWorkspace(cwd);

    expect(() => resolveCatalogEntry(catalogs, '', 'react')).toThrow(
      /"catalog:" is not supported because npm does not define catalogs/,
    );
  });

  it('Should reject recursive catalog definitions', () => {
    const contents: Record<string, unknown> = {
      catalogs: { a: { react: 'catalog:b' }, b: { react: 'catalog:a' } },
    };
    const catalogs = loadCatalogs('bun', {
      'package.json': jsonAccess('package.json', contents),
    });

    expect(() => resolveCatalogEntry(catalogs, 'a', 'react')).toThrow(
      /are recursive/,
    );
  });

  it('Should parse catalog references', () => {
    expect(parseCatalogReference('catalog:')).toBe('');
    expect(parseCatalogReference('catalog: react18 ')).toBe('react18');
    expect(parseCatalogReference('^1.0.0')).toBeNull();
    expect(parseCatalogReference('workspace:^')).toBeNull();
  });

  it('Should preserve comments when a YAML catalog entry is updated', async () => {
    const filePath = path.join(
      await createProject({
        'pnpm-workspace.yaml': '# shared\ncatalog:\n  react: ^19.0.0\n',
      }),
      'pnpm-workspace.yaml',
    );
    const doc = yaml.parseDocument(await readFile(filePath, 'utf8'));
    const access = yamlAccess(filePath, doc);

    access.set(['catalog', 'react'], '^19.1.0');
    await writeFile(filePath, await access.render(), 'utf8');

    expect(await readFile(filePath, 'utf8')).toBe(
      '# shared\ncatalog:\n  react: ^19.1.0\n',
    );
  });
});

describe('dependency range planning tests', () => {
  const plan = (reference: string, exact = false) =>
    planDependencyRange({
      catalogs: loadCatalogs('npm', {}),
      exact,
      name: 'lib',
      reference,
      version: '2.0.0',
    });

  it.each([
    ['^1.0.0', false, '^2.0.0'],
    ['~1.0.0', false, '~2.0.0'],
    ['1.0.0', false, '2.0.0'],
    ['>=1.0.0', false, '>=2.0.0'],
    ['1.0.0', true, '2.0.0'],
    ['^1.0.0', true, '2.0.0'],
  ])('Should plan %s as %s', (reference, exact, value) => {
    expect(plan(reference, exact)).toEqual({ kind: 'manifest', value });
  });

  it.each([
    'workspace:',
    'workspace:*',
    'workspace:^',
    'workspace:~',
    'workspace:^1.0.0',
  ])('Should leave the %s reference untouched', reference => {
    expect(plan(reference)).toBeNull();
  });

  it.each([
    'banana',
    'file:../lib',
    'link:../lib',
    'npm:lib@1',
    '',
    '>=1.0.0 <2.0.0',
    '^1.0.0 || ^2.0.0',
  ])('Should reject the unsupported range %j', reference => {
    expect(() => plan(reference)).toThrow(/is not a single semver range/);
  });

  it('Should plan an update to the catalog entry instead of the manifest', () => {
    const contents: Record<string, unknown> = { catalog: { lib: '^1.0.0' } };
    const entry = resolveCatalogEntry(
      loadCatalogs('bun', {
        'package.json': jsonAccess('package.json', contents),
      }),
      '',
      'lib',
    );

    expect(entry.access.get(entry.path)).toBe('^1.0.0');
    expect(
      planDependencyRange({
        catalogs: loadCatalogs('bun', {
          'package.json': jsonAccess('package.json', contents),
        }),
        exact: false,
        name: 'lib',
        reference: 'catalog:',
        version: '2.0.0',
      }),
    ).toMatchObject({ kind: 'catalog', value: '^2.0.0' });
  });
});
