import prompts from 'prompts';
import semver from 'semver';
import type { LiteralUnion } from 'type-fest';

import type { Catalogs, PathAccess } from './catalogs.js';
import {
  getChangelogUpdateForPackageInfo,
  getFormattedChangelogDate,
} from './changelog.js';
import type { PlannedFile } from './changePlan.js';
import { renderPackageJSON, writePlannedFiles } from './changePlan.js';
import type {
  SynchronizeBumpsOpts,
  SynchronizedBumps,
} from './dependencies.js';
import {
  getBumpRecommendationForPackageInfo,
  synchronizeBumps,
} from './dependencies.js';
import { getPackageManager } from './getPackageManager.js';
import {
  filterPackagesByNames,
  getAllPackagesChangedBasedOnFilesModified,
  getPackages,
} from './getPackages.js';
import type { GitCommitsSinceOpts } from './git.js';
import {
  formatVersionTag,
  getAllFilesChangedSinceBranch,
  getAllFilesChangedSinceTagInfos,
  getLastKnownPublishTagInfoForAllPackages,
  gitCommit,
  gitConventionalForAllPackages,
  gitPush,
  gitPushTags,
  gitStatusPaths,
  gitTag,
  gitWorkdirUnclean,
} from './git.js';
import { installDependencies } from './install.js';
import { buildLocalDependencyGraph } from './localDependencyGraph.js';
import { conventionalCommitToBumpType } from './parser.js';
import { DEFAULT_CWD, resolvePath } from './paths.js';
import type { ChangelogConfig, LetsVersionConfig } from './readUserConfig.js';
import {
  defineLetsVersionConfig,
  readLetsVersionConfig,
} from './readUserConfig.js';
import type { ReleaseAs } from './release.js';
import { bumpTypeForPreset, parseReleaseAs } from './release.js';
import type {
  BumpRecommendation,
  ChangeLogEntryFormatter,
  GitCommitWithConventionalAndPackageInfo,
  PackageInfo,
  PublishTagInfo,
} from './types.js';
import {
  BumpType,
  BumpTypeToString,
  ChangelogAggregateUpdate,
  ChangelogUpdate,
  GitConventional,
  ReleaseAsPresets,
} from './types.js';
import { omitUndefined, readTextIfPresent } from './util.js';
import { loadWorkspace } from './workspace.js';

export type { ChangelogConfig, LetsVersionConfig };
export {
  ChangelogUpdate,
  defineLetsVersionConfig,
  GitConventional,
  ReleaseAsPresets,
};

export type AllCommandsBaseOpts = {
  cwd?: string;
};

export type TagsLookupOpts = {
  cwd?: string;
  names?: string[];
  noFetchTags?: boolean;
};

type TagLookup = {
  candidates: PackageInfo[];
  filteredPackages: PackageInfo[];
  fixedCWD: string;
  tagInfos: PublishTagInfo[];
};

async function lookupTags(opts: TagsLookupOpts = {}): Promise<TagLookup> {
  const fixedCWD = resolvePath(opts.cwd ?? DEFAULT_CWD);
  const { packages, root } = await loadWorkspace(fixedCWD);
  const filteredPackages = filterPackagesByNames(packages, opts.names);

  return {
    candidates: [
      ...new Map([...filteredPackages, root].map(p => [p.name, p])).values(),
    ],
    filteredPackages,
    fixedCWD,
    tagInfos: await getLastKnownPublishTagInfoForAllPackages(
      filteredPackages,
      opts.noFetchTags ?? false,
      fixedCWD,
    ),
  };
}

export async function listPackages(
  opts: AllCommandsBaseOpts,
): Promise<PackageInfo[]> {
  const fixedCWD = resolvePath(opts?.cwd ?? DEFAULT_CWD);
  return filterPackagesByNames(await getPackages(fixedCWD), undefined);
}

export async function getLastVersionTagsByPackageName(
  opts?: TagsLookupOpts,
): Promise<PublishTagInfo[]> {
  return (await lookupTags(opts)).tagInfos;
}

export async function getChangedFilesSinceBump(
  opts?: TagsLookupOpts,
): Promise<string[]> {
  const { filteredPackages, fixedCWD, tagInfos } = await lookupTags(opts);
  return getAllFilesChangedSinceTagInfos(filteredPackages, tagInfos, fixedCWD);
}

export type GetChangedFilesSinceBranchOpts = {
  cwd?: string;
  names?: string[];
  branch?: string;
};

export async function getChangedFilesSinceBranch(
  opts?: GetChangedFilesSinceBranchOpts,
): Promise<string[]> {
  const fixedCWD = resolvePath(opts?.cwd ?? DEFAULT_CWD);
  const filteredPackages = filterPackagesByNames(
    await getPackages(fixedCWD),
    opts?.names,
  );
  if (filteredPackages.length === 0) return [];

  return getAllFilesChangedSinceBranch(
    filteredPackages,
    opts?.branch ?? 'main',
    fixedCWD,
  );
}

async function changedPackageInfos(
  opts: TagsLookupOpts | undefined,
  changedFiles: (lookup: TagLookup) => Promise<string[]>,
): Promise<PackageInfo[]> {
  const lookup = await lookupTags(opts);
  if (lookup.filteredPackages.length === 0) return [];

  return getAllPackagesChangedBasedOnFilesModified(
    await changedFiles(lookup),
    lookup.candidates,
    lookup.fixedCWD,
  );
}

export function getChangedPackagesSinceBump(
  opts?: TagsLookupOpts,
): Promise<PackageInfo[]> {
  return changedPackageInfos(
    opts,
    async ({ filteredPackages, fixedCWD, tagInfos }) =>
      getAllFilesChangedSinceTagInfos(filteredPackages, tagInfos, fixedCWD),
  );
}

export function getChangedPackagesSinceBranch(
  opts?: GetChangedFilesSinceBranchOpts,
): Promise<PackageInfo[]> {
  const branch = opts?.branch ?? 'main';
  return changedPackageInfos(opts, async ({ filteredPackages, fixedCWD }) =>
    getAllFilesChangedSinceBranch(filteredPackages, branch, fixedCWD),
  );
}

export interface GetConventionalCommitsByPackageOpts
  extends Pick<GitCommitsSinceOpts, 'commitDateFormat'> {
  cwd?: string;
  names?: string[];
  noFetchTags?: boolean;
  noFetchAll?: boolean;
}

export async function getConventionalCommitsByPackage(
  opts?: GetConventionalCommitsByPackageOpts,
): Promise<GitCommitWithConventionalAndPackageInfo[]> {
  const fixedCWD = resolvePath(opts?.cwd ?? DEFAULT_CWD);
  const filteredPackages = filterPackagesByNames(
    await getPackages(fixedCWD),
    opts?.names,
  );
  if (filteredPackages.length === 0) return [];

  return gitConventionalForAllPackages(
    omitUndefined({
      commitDateFormat: opts?.commitDateFormat,
      cwd: fixedCWD,
      noFetchAll: opts?.noFetchAll,
      noFetchTags: opts?.noFetchTags,
      packageInfos: filteredPackages,
    }),
  );
}

export type GetRecommendedBumpsByPackageReturnType = SynchronizedBumps & {
  conventional: GitCommitWithConventionalAndPackageInfo[];
};

type BumpComputationOpts = {
  cwd?: string;
  names?: string[];
  releaseAs?: LiteralUnion<ReleaseAsPresets, string>;
  preid?: string;
  uniqify?: boolean;
  saveExact?: boolean;
  force?: boolean;
  updatePeer?: boolean;
  updateOptional?: boolean;
};

async function createSeedBumps({
  allPackages,
  bumpTypeByPackageName,
  cwd,
  force,
  isExactRelease,
  preid,
  release,
  releaseAs,
  scope,
  tags,
  uniqify,
}: {
  allPackages: PackageInfo[];
  bumpTypeByPackageName: Map<string, BumpType>;
  cwd: string;
  force: boolean;
  isExactRelease: boolean;
  preid: string;
  release: ReleaseAs;
  releaseAs: string;
  scope: PackageInfo[];
  tags: Map<string, PublishTagInfo>;
  uniqify: boolean;
}): Promise<BumpRecommendation[]> {
  const types = new Map(bumpTypeByPackageName);
  const forcedType =
    release.kind === 'preset' ? bumpTypeForPreset(release.preset) : null;

  if (force)
    for (const packageInfo of scope)
      if (!types.has(packageInfo.name))
        types.set(packageInfo.name, forcedType ?? BumpType.PATCH);

  const packagesByName = new Map(allPackages.map(p => [p.name, p]));
  const seeds: BumpRecommendation[] = [];

  for (const [name, type] of types) {
    const packageInfo = packagesByName.get(name);
    if (!packageInfo)
      throw new Error(
        `No package info for ${name} was loaded in memory. Unable to get recommended bump.`,
      );
    if (!semver.valid(packageInfo.version))
      throw new Error(
        `Unable to bump "${name}" because "${packageInfo.version}" is not a valid semver version`,
      );

    seeds.push(
      await getBumpRecommendationForPackageInfo(
        packageInfo,
        force || preid || isExactRelease || tags.get(name)?.sha
          ? packageInfo.version
          : null,
        type,
        undefined,
        releaseAs,
        preid,
        uniqify,
        cwd,
      ),
    );
  }

  return seeds;
}

function synchronizeOptions(
  opts: BumpComputationOpts,
  catalogs: Catalogs,
  cwd: string,
  preid: string,
): SynchronizeBumpsOpts {
  return omitUndefined({
    catalogs,
    cwd,
    exact: Boolean(
      opts.releaseAs === ReleaseAsPresets.ALPHA ||
        opts.releaseAs === ReleaseAsPresets.BETA ||
        preid ||
        opts.saveExact,
    ),
    preid,
    releaseAs: opts.releaseAs ?? ReleaseAsPresets.AUTO,
    uniqify: opts.uniqify ?? false,
    updateOptional: opts.updateOptional,
    updatePeer: opts.updatePeer,
  });
}

export interface GetRecommendedBumpsByPackageOpts
  extends Pick<GitCommitsSinceOpts, 'commitDateFormat'> {
  names?: string[];
  releaseAs?: LiteralUnion<ReleaseAsPresets, string>;
  preid?: string;
  uniqify?: boolean;
  saveExact?: boolean;
  force?: boolean;
  noFetchAll?: boolean;
  noFetchTags?: boolean;
  updatePeer?: boolean;
  updateOptional?: boolean;
  cwd?: string;
}

export async function getRecommendedBumpsByPackage(
  opts?: GetRecommendedBumpsByPackageOpts,
): Promise<GetRecommendedBumpsByPackageReturnType> {
  const {
    commitDateFormat,
    names,
    noFetchAll = false,
    noFetchTags = false,
    cwd = DEFAULT_CWD,
  } = opts ?? {};
  const releaseAs = opts?.releaseAs ?? ReleaseAsPresets.AUTO;
  const release = parseReleaseAs(releaseAs);
  const isExactRelease = release.kind === 'exact';
  const fixedCWD = resolvePath(cwd);
  let preid = opts?.preid || '';

  const workspace = await loadWorkspace(fixedCWD);
  for (const { name } of workspace.packages.filter(p => !p.version))
    console.warn(
      `Skipping ${name} because its package.json has no "version" to bump`,
    );

  const filteredPackages = filterPackagesByNames(
    workspace.packages.filter(p => p.version),
    names,
  );
  if (filteredPackages.length === 0)
    return {
      bumps: [],
      bumpsByPackageName: new Map(),
      conventional: [],
      packages: [],
      updates: [],
    };

  const conventional = await gitConventionalForAllPackages(
    omitUndefined({
      commitDateFormat,
      cwd: fixedCWD,
      noFetchAll,
      noFetchTags,
      packageInfos: filteredPackages,
    }),
  );
  const tags = new Map(
    (
      await getLastKnownPublishTagInfoForAllPackages(
        filteredPackages,
        noFetchTags,
        fixedCWD,
      )
    ).map(tag => [tag.packageName, tag]),
  );
  const bumpTypeByPackageName = new Map<string, BumpType>();

  if (preid && releaseAs)
    console.warn('Both preid and releaseAs were set. preid takes precedence');

  if (!isExactRelease) {
    for (const commit of conventional) {
      let bumpType = Math.max(
        bumpTypeByPackageName.get(commit.packageInfo.name) ?? BumpType.PATCH,
        preid ? BumpType.PRERELEASE : conventionalCommitToBumpType(commit),
      );

      const presetBumpType =
        preid || release.kind !== 'preset'
          ? null
          : bumpTypeForPreset(release.preset);
      if (presetBumpType !== null) {
        bumpType = presetBumpType;
        if (presetBumpType === BumpType.PRERELEASE)
          preid = release.kind === 'preset' ? release.preset : preid;
      }

      bumpTypeByPackageName.set(commit.packageInfo.name, bumpType);
    }
  } else {
    for (const packageInfo of filteredPackages)
      bumpTypeByPackageName.set(packageInfo.name, BumpType.EXACT);
  }

  const seeds = await createSeedBumps({
    allPackages: workspace.packages,
    bumpTypeByPackageName,
    cwd: fixedCWD,
    force: opts?.force ?? false,
    isExactRelease,
    preid,
    release,
    releaseAs,
    scope: filteredPackages,
    tags,
    uniqify: opts?.uniqify ?? false,
  });

  return {
    ...(await synchronizeBumps(
      seeds,
      workspace.packages,
      synchronizeOptions(opts ?? {}, workspace.catalogs, fixedCWD, preid),
    )),
    conventional,
  };
}

export async function getSynchronizedBumpsByPackage(
  opts: BumpComputationOpts,
  bumpTypeByPackageName: Map<string, BumpType>,
  allPackages: PackageInfo[],
  tagsForPackagesMap: Map<string, PublishTagInfo>,
  isExactRelease = false,
): Promise<SynchronizedBumps> {
  const {
    cwd = DEFAULT_CWD,
    force = false,
    preid = '',
    releaseAs = ReleaseAsPresets.AUTO,
  } = opts ?? {};
  const fixedCWD = resolvePath(cwd);

  const seeds = await createSeedBumps({
    allPackages,
    bumpTypeByPackageName,
    cwd: fixedCWD,
    force,
    isExactRelease,
    preid,
    release: parseReleaseAs(releaseAs),
    releaseAs,
    scope: filterPackagesByNames(allPackages, opts.names),
    tags: tagsForPackagesMap,
    uniqify: opts.uniqify ?? false,
  });

  return synchronizeBumps(
    seeds,
    allPackages,
    synchronizeOptions(
      opts,
      (await loadWorkspace(fixedCWD)).catalogs,
      fixedCWD,
      preid,
    ),
  );
}

export type ApplyRecommendedBumpsByPackageOpts = {
  commitDateFormat?: string;
  names?: string[];
  releaseAs?: LiteralUnion<ReleaseAsPresets, string>;
  preid?: string;
  uniqify?: boolean;
  saveExact?: boolean;
  force?: boolean;
  noCommit?: boolean;
  noFetchAll?: boolean;
  noFetchTags?: boolean;
  noInstall?: boolean;
  yes?: boolean;
  updatePeer?: boolean;
  updateOptional?: boolean;
  noPush?: boolean;
  rollupChangelog?: boolean;
  noChangelog?: boolean;
  dryRun?: boolean;
  cwd?: string;
  allowUncommitted?: boolean;
  customConfig?: LetsVersionConfig;
};

function describeBumps(bumps: BumpRecommendation[]): string {
  return bumps
    .map(
      b =>
        `package: ${b.packageInfo.name}\n  bump: ${
          b.from ? `${b.from} -> ${b.to}` : `First time -> ${b.to}`
        }\n  type: ${BumpTypeToString[b.type]}\n  valid: ${b.isValid}\n  private: ${b.packageInfo.isPrivate}`,
    )
    .join('\n\n');
}

function renderChangelogUpdate(
  update: ChangelogUpdate,
  allUpdates: ChangelogUpdate[],
  formatter: ChangeLogEntryFormatter | undefined,
): string | null {
  const rendered = formatter?.(update, allUpdates);
  return rendered === undefined ? `${update.toString()}\n---\n\n` : rendered;
}

function planChangelogFiles(
  bumps: BumpRecommendation[],
  commits: GitCommitWithConventionalAndPackageInfo[],
  opts: {
    changelog: ChangelogConfig | undefined;
    cwd: string;
    rollupChangelog: boolean;
  },
  packages: PackageInfo[],
): PlannedFile[] {
  const updates = getChangelogUpdateForPackageInfo({
    bumps,
    commits,
    lineFormatter: opts.changelog?.changelogLineFormatter,
  });
  const prepend = (filePath: string, addition: string | null): PlannedFile[] =>
    addition === null
      ? []
      : [
          {
            filePath,
            render: async () =>
              `${addition}${(await readTextIfPresent(filePath)) ?? ''}`,
          },
        ];

  const files = updates.flatMap(update =>
    prepend(
      update.changelogPath,
      renderChangelogUpdate(
        update,
        updates,
        opts.changelog?.changeLogEntryFormatter,
      ),
    ),
  );
  if (!opts.rollupChangelog) return files;

  const isMultiPackage =
    packages.length > 1 || (packages.length === 1 && !packages[0]?.root);
  if (!isMultiPackage) return files;

  const rollup = new ChangelogAggregateUpdate(
    opts.cwd,
    getFormattedChangelogDate(),
    updates,
  );
  const rollupFormatter = opts.changelog?.changeLogRollupFormatter;
  return [
    ...files,
    ...prepend(
      rollup.changelogPath,
      rollupFormatter ? rollupFormatter(rollup) : rollup.toString(),
    ),
  ];
}

export async function applyRecommendedBumpsByPackage(
  opts?: ApplyRecommendedBumpsByPackageOpts,
): Promise<GetRecommendedBumpsByPackageReturnType | null> {
  const {
    allowUncommitted = false,
    customConfig: customConfigOverride,
    cwd = DEFAULT_CWD,
    dryRun = false,
    names,
    noChangelog = false,
    noCommit = false,
    noPush: noPushRequested = false,
    rollupChangelog = false,
  } = opts ?? {};
  const fixedCWD = resolvePath(cwd);
  const noPush = noPushRequested || noCommit;
  const customConfig =
    customConfigOverride ?? (await readLetsVersionConfig(fixedCWD));
  let yes = opts?.yes || false;

  if (dryRun) console.warn('**Dry Run has been enabled**');

  if (noCommit && !noPushRequested)
    console.warn(
      'You supplied --no-commit but not --no-push. This will set --no-push to true to avoid pushing uncommitted changes',
    );

  if (!allowUncommitted && (await gitWorkdirUnclean(fixedCWD))) {
    console.warn(
      'Unable to apply version bumps because',
      fixedCWD,
      'has uncommitted changes',
    );
    return null;
  }

  const recommended = await getRecommendedBumpsByPackage(
    omitUndefined({
      commitDateFormat: opts?.commitDateFormat,
      cwd: fixedCWD,
      force: opts?.force,
      names,
      noFetchAll: opts?.noFetchAll,
      noFetchTags: opts?.noFetchTags,
      preid: opts?.preid,
      releaseAs: opts?.releaseAs,
      saveExact: opts?.saveExact,
      uniqify: opts?.uniqify,
      updateOptional: opts?.updateOptional,
      updatePeer: opts?.updatePeer,
    }),
  );
  const bumps = recommended.bumps.filter(b => b.isValid);

  if (recommended.bumps.length === 0) {
    console.warn(
      'Unable to apply version bumps because no packages need bumping.',
    );
    return null;
  }
  if (bumps.length === 0) {
    console.warn(
      'Unable to apply version bumps because none of the recommended bumps were valid.',
    );
    return null;
  }

  const bumpsByPackageName = new Map(bumps.map(b => [b.packageInfo.name, b]));
  const commits = recommended.conventional.filter(c =>
    bumpsByPackageName.has(c.packageInfo.name),
  );
  const message = describeBumps(bumps);

  if (!yes) {
    const response = await prompts([
      {
        message: `The following bumps will be applied:\n\n${message}\n\nDo you want to continue?`,
        name: 'yes',
        type: 'confirm',
      },
    ]);
    yes = response.yes;
  }
  if (!yes) {
    console.warn('User did not confirm changes. Aborting now.');
    return null;
  }
  console.info(`Will perform the following updates:\n\n${message}`);

  const packageJSONPaths = new Set(
    bumps.map(b => b.packageInfo.packageJSONPath),
  );
  const catalogAccessByPath = new Map<string, PathAccess>();
  for (const update of recommended.updates)
    if (
      update.kind === 'catalog' &&
      !packageJSONPaths.has(update.entry.access.filePath)
    )
      catalogAccessByPath.set(
        update.entry.access.filePath,
        update.entry.access,
      );

  const catalogFiles: PlannedFile[] = [...catalogAccessByPath].map(
    ([filePath, access]) => ({ filePath, render: () => access.render() }),
  );

  const tags = bumps.map(bump =>
    formatVersionTag(bump.packageInfo.name, bump.to),
  );
  const files: PlannedFile[] = [
    ...bumps.map(b => ({
      filePath: b.packageInfo.packageJSONPath,
      render: async () =>
        renderPackageJSON(
          b.packageInfo.pkg,
          await readTextIfPresent(b.packageInfo.packageJSONPath),
        ),
    })),
    ...catalogFiles,
    ...(noChangelog
      ? []
      : planChangelogFiles(
          bumps,
          commits,
          {
            changelog: customConfig?.changelog,
            cwd: fixedCWD,
            rollupChangelog,
          },
          recommended.packages,
        )),
  ];

  if (dryRun) {
    for (const file of files)
      console.info(`Will write updates to ${file.filePath}`);
    const commitBody = bumps.map(b => `${b.packageInfo.name}@${b.to}`);
    if (!noCommit) {
      console.info(
        `Will create a git commit "Version Bump" with the body:\n\n${commitBody.join('\n')}`,
      );
      for (const tag of tags)
        console.info(`Will create the following git tag: ${tag}`);
    }
    if (!noPush) console.info('Will push the commit and its tags to origin');
    return recommended;
  }

  const statusBeforeWrite = new Set(await gitStatusPaths(fixedCWD));
  const rollback = await writePlannedFiles(files);

  if (!(opts?.noInstall ?? false)) {
    const packageManager = await getPackageManager(fixedCWD);
    try {
      installDependencies(packageManager, fixedCWD);
    } catch (error) {
      await rollback();
      throw new Error(
        `Failed to synchronize lock files with ${packageManager}. Aborting remaining operations`,
        { cause: error },
      );
    }
  }

  const writtenPaths = [
    ...files.map(file => file.filePath),
    ...(await gitStatusPaths(fixedCWD)).filter(
      filePath =>
        !statusBeforeWrite.has(filePath) &&
        !files.some(file => file.filePath === filePath),
    ),
  ];

  if (!noCommit) {
    await gitCommit(
      'Version Bump',
      bumps.map(b => `${b.packageInfo.name}@${b.to}`).join('\n'),
      '',
      fixedCWD,
      writtenPaths,
    );
    for (const tag of tags) await gitTag(tag, fixedCWD);
  }

  if (!noPush) {
    await gitPush(fixedCWD);
    if (!noCommit) await gitPushTags(tags, fixedCWD);
  }

  return { ...recommended, bumps, bumpsByPackageName, conventional: commits };
}

export async function localDepGraph(cwd = DEFAULT_CWD) {
  return buildLocalDependencyGraph(await getPackages(resolvePath(cwd)));
}
