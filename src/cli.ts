import { readFile } from 'node:fs/promises';
import path from 'node:path';

import chalk from 'chalk';
import type { Options } from 'yargs';
import yargs from 'yargs';
import { hideBin } from 'yargs/helpers';

import {
  applyRecommendedBumpsByPackage,
  getChangedFilesSinceBranch,
  getChangedFilesSinceBump,
  getChangedPackagesSinceBranch,
  getChangedPackagesSinceBump,
  getConventionalCommitsByPackage,
  getLastVersionTagsByPackageName,
  getRecommendedBumpsByPackage,
  listPackages,
  localDepGraph,
} from './lets-version.js';
import { resolvePath } from './paths.js';
import type {
  LocalDependencyGraphNode,
  PackageInfo,
  ReleaseAsPresets,
} from './types.js';
import { BumpTypeToString } from './types.js';
import { indentStr, omitUndefined } from './util.js';

const sharedOptions = {
  cwd: {
    default: process.cwd(),
    description:
      "The folder to use as root when running command. Defaults to your session's CWD",
    type: 'string',
  },
  json: {
    default: false,
    description: 'If true, lists results as a JSON blob piped to your terminal',
    type: 'boolean',
  },
} as const satisfies Record<string, Options>;

const packageOption = {
  alias: 'p',
  description:
    'One or more packages to check. You can specify multiple by doing -p <name1> -p <name2> -p <name3>',
  string: true,
  type: 'array',
} as const satisfies Options;

const fetchOptions = {
  noFetchAll: {
    default: false,
    description:
      'If true, will not fetch information from remote via "git fetch origin"',
    type: 'boolean',
  },
  noFetchTags: {
    default: false,
    description:
      'If true, does not force fetch tags from origin. By default, lets-version will do "git fetch origin --tags --force" to ensure your branch if up-to-date with the tags on origin',
    type: 'boolean',
  },
} as const satisfies Record<string, Options>;

const versionOptions = {
  ...sharedOptions,
  package: packageOption,
  ...fetchOptions,
};

const branchOptions = {
  ...sharedOptions,
  branch: {
    alias: 'b',
    default: 'main',
    description: 'Name of the branch to check against.',
    type: 'string',
  },
  package: packageOption,
} as const satisfies Record<string, Options>;

const byNameOptions = {
  byName: {
    default: false,
    description:
      'If true and the --json flag has not been set, reports the changed packages by their package.json names, instead of by their relative file paths',
    type: 'boolean',
  },
} as const satisfies Record<string, Options>;

const gitOptions = {
  commitDateFormat: {
    default: 'iso-strict',
    description:
      'Formats the date/timestamp returned by any "git log" calls. Supports all of the options available to "git log." For more information on these formats, please consult the official git CLI documentation: https://git-scm.com/docs/git-log#Documentation/git-log.txt---dateltformatgt',
    type: 'string',
  },
} as const satisfies Record<string, Options>;

const releaseOptions = {
  force: {
    default: false,
    description:
      'If true, forces all packages to receive a bump update, regardless of whether they have changed. What this means, in practice, is that any package that would not normally be changed will receive a PATCH update (or an equivalent if --preid is set)',
    type: 'boolean',
  },
  forceAll: {
    default: false,
    deprecate: 'Use --force instead',
    description:
      'If true, forces all packages to receive a bump update, regardless of whether they have changed. What this means, in practice, is that any package that would not normally be changed will receive a PATCH update (or an equivalent if --preid is set)',
    type: 'boolean',
  },
  preid: {
    description:
      'The "prerelease identifier" to use as a prefix for the "prerelease" part of a semver. Like the rc in 1.2.0-rc.8. If this is specified, a bump type of "prerelease" will always take place, causing any "--releaseAs" setting to be ignored.',
    type: 'string',
  },
  releaseAs: {
    default: 'auto',
    description:
      'Releases each changed package as this release type or as an exact version. "major" "minor" "patch" "alpha" "beta" "auto" or an exact semver version number are allowed.',
    type: 'string',
  },
  uniqify: {
    default: false,
    description:
      'If true, will append the git SHA at version bump time to the end of the version number (while maintaining valid semver)',
    type: 'boolean',
  },
  updateOptional: {
    default: false,
    description:
      'If true, will update any dependent "package.json#optionalDependencies" fields',
    type: 'boolean',
  },
  updatePeer: {
    default: false,
    description:
      'If true, will update any dependent "package.json#peerDependencies" fields',
    type: 'boolean',
  },
} as const satisfies Record<string, Options>;

const bumpOptions = {
  ...versionOptions,
  ...gitOptions,
  ...releaseOptions,
};

const applyOptions = {
  ...bumpOptions,
  allowUncommitted: {
    default: false,
    description:
      'If true, will allow the version operation to continue when there are uncommitted files in the repo at version bump time. This is usefull if you have some scripts that need to run after version bumps are performed, but potentially before you issue a git commit and subsequent npm publish operation.',
    type: 'boolean',
  },
  dryRun: {
    default: false,
    description:
      'If true, will print the changes that are expected to happen at every step instead of actually writing the changes',
    type: 'boolean',
  },
  noChangelog: {
    default: false,
    description:
      'If true, will not write CHANGELOG.md updates for each package that has changed',
    type: 'boolean',
  },
  noCommit: {
    default: false,
    description:
      'If true, will modify all required files but leave them uncommitted after all operations have completed. This will also prevent a git push from occurring',
    type: 'boolean',
  },
  noInstall: {
    default: false,
    description: `If true, will skip running "npm install" or your package manager's equivalent install after applying the bumps`,
    type: 'boolean',
  },
  noPush: {
    default: false,
    description: 'If true, will not push changes and tags to origin',
    type: 'boolean',
  },
  rollupChangelog: {
    default: false,
    description:
      'If true, in addition to updating changelog files for all packages that will be bumped, creates a "rollup" CHANGELOG.md at the root of the repo that contains an aggregate of changes',
    type: 'boolean',
  },
  saveExact: {
    default: false,
    description:
      "If true, saved dependencies will be configured with an exact version rather than using npm's default semver range operator",
    type: 'boolean',
  },
  yes: {
    alias: 'y',
    default: false,
    description:
      'If true, skips any confirmation prompts. Useful if you need to automate this process in CI',
    type: 'boolean',
  },
} as const satisfies Record<string, Options>;

const NO_BUMP_HINT =
  'This likely means you have not yet created your first version with the lets-version library, or no changes have occurred since the last version bump.';

type Report<T> = {
  empty?: string;
  text: (value: T) => string;
};

function report<T>(
  args: { json: boolean },
  value: T,
  { empty, text }: Report<T>,
) {
  if (args.json) return console.info(JSON.stringify(value, null, 2));

  const output = text(value);
  if (output) console.info(output);
  else if (empty) console.warn(empty);
}

const lines =
  <T>(format: (item: T) => string) =>
  (items: T[]) =>
    items.map(format).join('\n');

const block =
  <T>(format: (item: T) => string) =>
  (items: T[]) =>
    items.map(format).join('\n\n');

function renderChangedPackages(
  changedPackages: PackageInfo[],
  byName: boolean,
  cwd: string,
): string {
  const root = resolvePath(cwd);
  return changedPackages
    .map(p => {
      const heading = byName
        ? p.name
        : `./${path.relative(root, p.packagePath)}`;
      return [heading, ...(p.filesChanged ?? []).map(fp => `  ${fp}`)].join(
        '\n',
      );
    })
    .join('\n');
}

function renderDependencyGraph(
  nodes: LocalDependencyGraphNode[],
  depth = 0,
): string {
  return nodes
    .map(node => {
      const line = indentStr(
        `${node.name}@${node.version} - depType: ${node.depType}`,
        '-',
        depth,
      );
      return [
        depth <= 0 ? chalk.blue(line) : line,
        renderDependencyGraph(node.deps, depth + 2),
      ]
        .filter(Boolean)
        .join('\n');
    })
    .join('\n');
}

async function buildCli(argv: readonly string[]) {
  const { version } = JSON.parse(
    await readFile(path.join(import.meta.dirname, '../package.json'), 'utf-8'),
  ) as { version?: string };

  return yargs(argv)
    .scriptName('lets-version')
    .version(version ?? '')
    .parserConfiguration({ 'boolean-negation': false })
    .strict()
    .command(
      'ls',
      'Lists all detected packages for this repository',
      sharedOptions,
      async args => {
        const packages = await listPackages({ cwd: args.cwd });
        report(args, packages, {
          empty: 'No packages were detected',
          text: lines((p: PackageInfo) => p.packagePath),
        });
      },
    )
    .command(
      'local-dep-graph',
      'Builds a local repository-only dependency graph. If you are in a monorepo, this is useful to visualize how the dependencies in said monorepo relate to each other.',
      sharedOptions,
      async args => {
        const nodes = await localDepGraph(args.cwd);
        report(args, nodes, {
          empty: 'No packages were detected',
          text: renderDependencyGraph,
        });
      },
    )
    .command(
      'last-version-tag',
      'Gets the last tag used when version bumping for a specific package. If no package is specified, all found tags for each package detected are returned',
      versionOptions,
      async args => {
        const tags = await getLastVersionTagsByPackageName(
          omitUndefined({
            cwd: args.cwd,
            names: args.package,
            noFetchTags: args.noFetchTags,
          }),
        );
        report(args, tags, {
          empty: 'No existing publish tags were found for your arguments',
          text: block(
            r => `${r.packageName}:\n  tag: ${r.tag}\n  sha: ${r.sha}`,
          ),
        });
      },
    )
    .command(
      'changed-files-since-bump',
      `Gets a list of all files that have changed since the last publish for a specific package or set of packages. If no results are returned, it likely means that there was not a previous version tag detected in git.`,
      versionOptions,
      async args => {
        const changedFiles = await getChangedFilesSinceBump(
          omitUndefined({
            cwd: args.cwd,
            names: args.package,
            noFetchTags: args.noFetchTags,
          }),
        );
        report(args, changedFiles, {
          empty: `No files have changed. ${NO_BUMP_HINT}`,
          text: lines(fp => fp),
        });
      },
    )
    .command(
      'changed-packages-since-bump',
      'Gets a list of all packages that have changed since the last publish for a specific package or set of packages. If no results are returned, it likely means that there was not a previous version tag detected in git.',
      { ...versionOptions, ...byNameOptions },
      async args => {
        const changedPackages = await getChangedPackagesSinceBump(
          omitUndefined({
            cwd: args.cwd,
            names: args.package,
            noFetchTags: args.noFetchTags,
          }),
        );
        report(args, changedPackages, {
          empty: `No files have changed. ${NO_BUMP_HINT}`,
          text: packages =>
            renderChangedPackages(packages, args.byName, args.cwd),
        });
      },
    )
    .command(
      'get-conventional-since-bump',
      'Parsed git commits for a specific package or packages, using the official Conventional Commits parser',
      { ...versionOptions, ...gitOptions },
      async args => {
        const commits = await getConventionalCommitsByPackage(
          omitUndefined({
            commitDateFormat: args.commitDateFormat,
            cwd: args.cwd,
            names: args.package,
            noFetchAll: args.noFetchAll,
            noFetchTags: args.noFetchTags,
          }),
        );
        report(args, commits, {
          empty: 'No conventional commits could be parsed',
          text: block(
            c =>
              `package: ${c.packageInfo.name}\n  message: ${c.message}  commit: ${c.sha}\n  author: ${c.author}\n  email: ${c.email}\n  date: ${c.date}`,
          ),
        });
      },
    )
    .command(
      'get-bumps',
      'Gets a series of recommended version bumps for a specific package or set of packages. NOTE: It is possible for your bump recommendation to not change. If this is the case, this means that your particular package has never had a version bump by the lets-version library.',
      bumpOptions,
      async args => {
        const { bumps } = await getRecommendedBumpsByPackage(
          omitUndefined({
            commitDateFormat: args.commitDateFormat,
            cwd: args.cwd,
            force: args.forceAll || args.force,
            names: args.package,
            noFetchAll: args.noFetchAll,
            noFetchTags: args.noFetchTags,
            preid: args.preid,
            releaseAs: args.releaseAs as ReleaseAsPresets,
            uniqify: args.uniqify,
            updateOptional: args.updateOptional,
            updatePeer: args.updatePeer,
          }),
        );
        report(args, bumps, {
          empty: `No bumps can be applied. ${NO_BUMP_HINT}`,
          text: block(
            b =>
              `package: ${b.packageInfo.name}\n  bump: ${
                b.from ? `${b.from} -> ${b.to}` : `First time -> ${b.to}`
              }\n  type: ${BumpTypeToString[b.type]}\n  valid: ${b.isValid}`,
          ),
        });
      },
    )
    .command(
      'apply-bumps',
      'Gets a series of recommended version bumps for a specific package or set of packages, applies the version bumps, and updates all repository dependents to match the version that has been updated.',
      applyOptions,
      async args => {
        await applyRecommendedBumpsByPackage(
          omitUndefined({
            allowUncommitted: args.allowUncommitted,
            commitDateFormat: args.commitDateFormat,
            cwd: args.cwd,
            dryRun: args.dryRun,
            force: args.forceAll || args.force,
            names: args.package,
            noChangelog: args.noChangelog,
            noCommit: args.noCommit,
            noFetchAll: args.noFetchAll,
            noFetchTags: args.noFetchTags,
            noInstall: args.noInstall,
            noPush: args.noPush,
            preid: args.preid,
            releaseAs: args.releaseAs as ReleaseAsPresets,
            rollupChangelog: args.rollupChangelog,
            saveExact: args.saveExact,
            uniqify: args.uniqify,
            updateOptional: args.updateOptional,
            updatePeer: args.updatePeer,
            yes: args.yes,
          }),
        );
      },
    )
    .command(
      'changed-files-since-branch',
      'Gets a list of all files that have changed in the current branch.',
      branchOptions,
      async args => {
        const changedFiles = await getChangedFilesSinceBranch(
          omitUndefined({
            branch: args.branch,
            cwd: args.cwd,
            names: args.package,
          }),
        );
        report(args, changedFiles, {
          empty:
            'No files have changed. This likely means no changes have occurred since the branch was created.',
          text: lines(fp => fp),
        });
      },
    )
    .command(
      'changed-packages-since-branch',
      'Gets a list of all packages that have changed in the current branch.',
      { ...branchOptions, ...byNameOptions },
      async args => {
        const changedPackages = await getChangedPackagesSinceBranch(
          omitUndefined({
            branch: args.branch,
            cwd: args.cwd,
            names: args.package,
          }),
        );
        report(args, changedPackages, {
          empty:
            'No files have changed. This likely means no changes have occurred since the branch was created.',
          text: packages =>
            renderChangedPackages(packages, args.byName, args.cwd),
        });
      },
    )
    .help();
}

export async function runCli(argv: readonly string[]): Promise<number> {
  const cli = await buildCli(argv);

  try {
    const args = await cli.parseAsync(argv);
    if (args._.length === 0) cli.showHelp();
    return 0;
  } catch (error) {
    const command = argv.find(arg => !arg.startsWith('-'));
    console.error(`lets-version ${command ?? ''}`.trim(), 'failed');
    console.error(error instanceof Error ? error.message : error);
    return 1;
  }
}

if (import.meta.main)
  runCli(hideBin(process.argv)).then(code => {
    process.exitCode = code;
  });
