import { execSync } from 'node:child_process';
import os from 'node:os';
import path from 'node:path';
import appRootPath from 'app-root-path';
import fs from 'fs-extra';
import prompts from 'prompts';
import type { LiteralUnion } from 'type-fest';

import {
  getChangelogUpdateForPackageInfo,
  getFormattedChangelogDate,
} from './changelog.js';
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
  formatVersionTagForPackage,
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
import { buildLocalDependencyGraph } from './localDependencyGraph.js';
import { conventionalCommitToBumpType } from './parser.js';
import { resolvePath } from './paths.js';
import type { ChangelogConfig, LetsVersionConfig } from './readUserConfig.js';
import {
  defineLetsVersionConfig,
  readLetsVersionConfig,
} from './readUserConfig.js';
import { bumpTypeForPreset, parseReleaseAs } from './release.js';
import type {
  BumpRecommendation,
  ChangeLogEntryFormatter,
  GitCommitWithConventionalAndPackageInfo,
  PublishTagInfo,
} from './types.js';
import {
  BumpType,
  BumpTypeToString,
  ChangelogAggregateUpdate,
  ChangelogUpdate,
  GitConventional,
  PackageInfo,
  ReleaseAsPresets,
} from './types.js';
import { omitUndefined } from './util.js';
import { writePackageJSON } from './writePackageJSON.js';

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

export async function listPackages(
  opts: AllCommandsBaseOpts,
): Promise<PackageInfo[]> {
  const fixedCWD = resolvePath(opts?.cwd || appRootPath.toString());

  return filterPackagesByNames(
    await getPackages(fixedCWD),
    undefined,
    fixedCWD,
  );
}

export type GetLastVersionTagsByPackageNameOpts = {
  cwd?: string;
  names?: string[];
  noFetchTags?: boolean;
};

export async function getLastVersionTagsByPackageName(
  opts?: GetLastVersionTagsByPackageNameOpts,
): Promise<PublishTagInfo[]> {
  const {
    names,
    noFetchTags = false,
    cwd = appRootPath.toString(),
  } = opts ?? {};
  const fixedCWD = resolvePath(cwd);

  const filteredPackages = await filterPackagesByNames(
    await getPackages(fixedCWD),
    names,
    fixedCWD,
  );

  if (!filteredPackages) return [];

  return getLastKnownPublishTagInfoForAllPackages(
    filteredPackages,
    noFetchTags,
    fixedCWD,
  );
}

export async function getChangedFilesSinceBump(
  opts?: GetLastVersionTagsByPackageNameOpts,
): Promise<string[]> {
  const {
    names,
    noFetchTags = false,
    cwd = appRootPath.toString(),
  } = opts ?? {};
  const fixedCWD = resolvePath(cwd);
  const filteredPackages = await filterPackagesByNames(
    await getPackages(fixedCWD),
    names,
    fixedCWD,
  );

  if (!filteredPackages) return [];

  const tagResults = await getLastKnownPublishTagInfoForAllPackages(
    filteredPackages,
    noFetchTags,
    fixedCWD,
  );

  return getAllFilesChangedSinceTagInfos(
    filteredPackages,
    tagResults,
    fixedCWD,
  );
}

export type GetChangedFilesSinceBranchOpts = {
  cwd?: string;
  names?: string[];
  branch?: string;
};

export async function getChangedFilesSinceBranch(
  opts?: GetChangedFilesSinceBranchOpts,
): Promise<string[]> {
  const { names, cwd = appRootPath.toString(), branch = 'main' } = opts ?? {};
  const fixedCWD = resolvePath(cwd);
  const filteredPackages = await filterPackagesByNames(
    await getPackages(fixedCWD),
    names,
    fixedCWD,
  );

  if (!filteredPackages) return [];

  return getAllFilesChangedSinceBranch(filteredPackages, branch, fixedCWD);
}

export async function getChangedPackagesSinceBump(
  opts?: GetLastVersionTagsByPackageNameOpts,
): Promise<PackageInfo[]> {
  const {
    names,
    noFetchTags = false,
    cwd = appRootPath.toString(),
  } = opts ?? {};
  const fixedCWD = resolvePath(cwd);

  const allPackages = await getPackages(fixedCWD);
  const rootPackage = allPackages.find(p => p.root);
  const filteredPackages = await filterPackagesByNames(
    allPackages,
    names,
    fixedCWD,
  );

  if (filteredPackages.length === 0) return [];

  const tagInfos = await getLastKnownPublishTagInfoForAllPackages(
    filteredPackages,
    noFetchTags,
    fixedCWD,
  );
  const changedFiles = await getAllFilesChangedSinceTagInfos(
    filteredPackages,
    tagInfos,
    fixedCWD,
  );

  const allPackagesFilteredPlusRoot = [...filteredPackages];
  if (rootPackage) allPackagesFilteredPlusRoot.push(rootPackage);

  const deduped = Array.from(
    new Map(allPackagesFilteredPlusRoot.map(p => [p.name, p])).values(),
  );

  return getAllPackagesChangedBasedOnFilesModified(
    changedFiles,
    deduped,
    fixedCWD,
  );
}

export async function getChangedPackagesSinceBranch(
  opts?: GetChangedFilesSinceBranchOpts,
): Promise<PackageInfo[]> {
  const { names, cwd = appRootPath.toString(), branch = 'main' } = opts ?? {};
  const fixedCWD = resolvePath(cwd);

  const allPackages = await getPackages(fixedCWD);
  const rootPackage = allPackages.find(p => p.root);
  const filteredPackages = await filterPackagesByNames(
    allPackages,
    names,
    fixedCWD,
  );

  if (filteredPackages.length === 0) return [];

  const changedFiles = await getAllFilesChangedSinceBranch(
    filteredPackages,
    branch,
    fixedCWD,
  );

  const allPackagesFilteredPlusRoot = [...filteredPackages];
  if (rootPackage) allPackagesFilteredPlusRoot.push(rootPackage);

  const deduped = Array.from(
    new Map(allPackagesFilteredPlusRoot.map(p => [p.name, p])).values(),
  );

  return getAllPackagesChangedBasedOnFilesModified(
    changedFiles,
    deduped,
    fixedCWD,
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
  const {
    commitDateFormat,
    cwd = appRootPath.toString(),
    names,
    noFetchAll = false,
    noFetchTags = false,
  } = opts ?? {};
  const fixedCWD = resolvePath(cwd);

  const filteredPackages = await filterPackagesByNames(
    await getPackages(fixedCWD),
    names,
    fixedCWD,
  );

  if (filteredPackages.length === 0) return [];

  return gitConventionalForAllPackages(
    omitUndefined({
      commitDateFormat,
      cwd: fixedCWD,
      noFetchAll,
      noFetchTags,
      packageInfos: filteredPackages,
    }),
  );
}

export type GetRecommendedBumpsByPackageReturnType = {
  bumps: BumpRecommendation[];
  bumpsByPackageName: Map<string, BumpRecommendation>;
  packages: PackageInfo[];
  conventional: GitCommitWithConventionalAndPackageInfo[];
};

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
    releaseAs = ReleaseAsPresets.AUTO,
    noFetchAll = false,
    noFetchTags = false,
    cwd = appRootPath.toString(),
  } = opts ?? {};

  let preid = opts?.preid || '';

  const release = parseReleaseAs(releaseAs);
  const isExactRelease = release.kind === 'exact';
  const preset = release.kind === 'preset' ? release.preset : undefined;

  const fixedCWD = resolvePath(cwd);

  const allPackages = await getPackages(fixedCWD);

  const versionedPackages = allPackages.filter(p => Boolean(p.version));

  for (const { name } of allPackages.filter(p => !p.version)) {
    console.warn(
      `Skipping ${name} because its package.json has no "version" to bump`,
    );
  }

  const filteredPackages = await filterPackagesByNames(
    versionedPackages,
    names,
    fixedCWD,
  );

  if (filteredPackages.length === 0)
    return {
      bumps: [],
      bumpsByPackageName: new Map(),
      conventional: [],
      packages: [],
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

  const tagsForPackagesMap = new Map(
    (
      await getLastKnownPublishTagInfoForAllPackages(
        filteredPackages,
        noFetchTags,
        fixedCWD,
      )
    ).map(t => [t.packageName, t]),
  );

  const bumpTypeByPackageName = new Map<string, BumpType>();

  if (preid && releaseAs) {
    console.warn('Both preid and releaseAs were set. preid takes precedence');
  }

  if (!isExactRelease) {
    for (const commit of conventional) {
      let bumpType = Math.max(
        bumpTypeByPackageName.get(commit.packageInfo.name) ?? BumpType.PATCH,
        preid ? BumpType.PRERELEASE : conventionalCommitToBumpType(commit),
      );

      const presetBumpType =
        preid || !preset ? null : bumpTypeForPreset(preset);
      if (presetBumpType !== null) {
        bumpType = presetBumpType;
        if (presetBumpType === BumpType.PRERELEASE && preset) preid = preset;
      }

      bumpTypeByPackageName.set(commit.packageInfo.name, bumpType);
    }
  }

  if (isExactRelease) {
    for (const packageInfo of filteredPackages) {
      bumpTypeByPackageName.set(packageInfo.name, BumpType.EXACT);
    }
  }

  const updatedOpts = { ...opts, isExactRelease, preid, releaseAs };
  const synchronizedBumps = await getSynchronizedBumpsByPackage(
    updatedOpts,
    bumpTypeByPackageName,
    versionedPackages,
    tagsForPackagesMap,
  );
  return { ...synchronizedBumps, conventional };
}

export async function getSynchronizedBumpsByPackage(
  opts: GetRecommendedBumpsByPackageOpts,
  bumpTypeByPackageName: Map<string, BumpType>,
  allPackages: PackageInfo[],
  tagsForPackagesMap: Map<string, PublishTagInfo>,
  isExactRelease = false,
) {
  const {
    uniqify = false,
    saveExact = false,
    force = false,
    updatePeer = false,
    updateOptional = false,
    preid = '',
    cwd = appRootPath.toString(),
    names,
    releaseAs = ReleaseAsPresets.AUTO,
  } = opts ?? {};
  const release = parseReleaseAs(releaseAs);
  const fixedCWD = resolvePath(cwd);

  const filteredPackages = await filterPackagesByNames(
    allPackages,
    names,
    fixedCWD,
  );
  const filteredPackagesByName = new Map(
    filteredPackages.map(p => [p.name, p]),
  );

  if (force) {
    for (const packageInfo of filteredPackages) {
      if (bumpTypeByPackageName.has(packageInfo.name)) continue;

      bumpTypeByPackageName.set(
        packageInfo.name,
        (release.kind === 'preset'
          ? bumpTypeForPreset(release.preset)
          : null) ?? BumpType.PATCH,
      );
    }
  }

  const bumps: BumpRecommendation[] = [];
  for (const [packageName, bumpType] of bumpTypeByPackageName.entries()) {
    const packageInfo = filteredPackagesByName.get(packageName);
    if (!packageInfo) {
      throw new Error(
        `No package info for ${packageName} was loaded in memory. Unable to get recommended bump.`,
      );
    }
    const tagInfo = tagsForPackagesMap.get(packageName);

    const from =
      force || preid || isExactRelease || tagInfo?.sha
        ? packageInfo.version
        : null;

    bumps.push(
      await getBumpRecommendationForPackageInfo(
        packageInfo,
        from,
        bumpType,
        undefined,
        releaseAs,
        preid,
        uniqify,
        fixedCWD,
      ),
    );
  }

  const synchronized = await synchronizeBumps(
    bumps,
    new Map(bumps.map(b => [b.packageInfo.name, b])),
    allPackages,
    releaseAs,
    preid,
    uniqify,
    saveExact,
    updatePeer,
    updateOptional,
    fixedCWD,
  );

  return { ...synchronized };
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
        `package: ${b.packageInfo.name}${os.EOL}  bump: ${
          b.from ? `${b.from} -> ${b.to}` : `First time -> ${b.to}`
        }${os.EOL}  type: ${BumpTypeToString[b.type]}${os.EOL}  valid: ${
          b.isValid
        }${os.EOL}  private: ${b.packageInfo.isPrivate}`,
    )
    .join(`${os.EOL}${os.EOL}`);
}

async function readTextFileIfPresent(filePath: string): Promise<string> {
  try {
    return await fs.readFile(filePath, 'utf-8');
  } catch {
    return '';
  }
}

async function writeTextPrepended(
  filePath: string,
  addition: string,
): Promise<void> {
  await fs.ensureDir(path.dirname(filePath));
  await fs.writeFile(
    filePath,
    `${addition}${await readTextFileIfPresent(filePath)}`,
    'utf-8',
  );
}

function renderChangelogUpdate(
  update: ChangelogUpdate,
  allUpdates: ChangelogUpdate[],
  formatter: ChangeLogEntryFormatter | undefined,
): string | null {
  const rendered = formatter?.(update, allUpdates);
  return rendered === undefined
    ? `${update.toString()}${os.EOL}---${os.EOL}${os.EOL}`
    : rendered;
}

function syncLockfiles(packageManager: string, cwd: string): boolean {
  try {
    execSync(`${packageManager} install`, { cwd, stdio: 'inherit' });
    return true;
  } catch {
    return false;
  }
}

export async function applyRecommendedBumpsByPackage(
  opts?: ApplyRecommendedBumpsByPackageOpts,
): Promise<GetRecommendedBumpsByPackageReturnType | null> {
  const {
    allowUncommitted = false,
    customConfig: customConfigOverride,
    cwd = appRootPath.toString(),
    dryRun = false,
    force = false,
    names,
    noChangelog = false,
    noCommit = false,
    noFetchAll = false,
    noFetchTags = false,
    noInstall = false,
    noPush: noPushRequested = false,
    preid = '',
    releaseAs = ReleaseAsPresets.AUTO,
    rollupChangelog = false,
    uniqify = false,
    saveExact = false,
    updateOptional = false,
    updatePeer = false,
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

  const workingDirUnclean =
    !allowUncommitted && (await gitWorkdirUnclean(fixedCWD));

  if (workingDirUnclean) {
    console.warn(
      'Unable to apply version bumps because',
      fixedCWD,
      'has uncommitted changes',
    );
    return null;
  }

  const synchronized = await getRecommendedBumpsByPackage(
    omitUndefined({
      cwd: fixedCWD,
      force,
      names,
      noFetchAll,
      noFetchTags,
      preid,
      releaseAs,
      saveExact,
      uniqify,
      updateOptional,
      updatePeer,
    }),
  );

  const bumps = synchronized.bumps.filter(b => b.isValid);

  if (synchronized.bumps.length === 0) {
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
  const commits = synchronized.conventional.filter(c =>
    bumpsByPackageName.has(c.packageInfo.name),
  );
  const message = describeBumps(bumps);

  if (!yes) {
    const response = await prompts([
      {
        message: `The following bumps will be applied:${os.EOL}${os.EOL}${message}${os.EOL}${os.EOL}Do you want to continue?`,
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

  console.info(
    `Will perform the following updates:${os.EOL}${os.EOL}${message}`,
  );

  const writtenPaths = bumps.map(b => b.packageInfo.packageJSONPath);

  await Promise.all(
    bumps.map(b => {
      if (dryRun) {
        console.info(
          `Will write package.json updates for ${b.packageInfo.name} to ${b.packageInfo.packageJSONPath}`,
        );
        return;
      }
      return writePackageJSON(b.packageInfo.pkg, b.packageInfo.packageJSONPath);
    }),
  );

  const pathsBeforeInstall =
    !noInstall && !dryRun ? new Set(await gitStatusPaths(fixedCWD)) : null;

  if (!noInstall) {
    const packageManager = await getPackageManager(fixedCWD);
    if (dryRun)
      console.info(
        `Will run ${packageManager} install to synchronize lockfiles`,
      );
    else if (!syncLockfiles(packageManager, fixedCWD))
      throw new Error(
        'Failed to synchronize lock files. Aborting remaining operations',
      );
  }

  if (pathsBeforeInstall)
    writtenPaths.push(
      ...(await gitStatusPaths(fixedCWD)).filter(
        filePath => !pathsBeforeInstall.has(filePath),
      ),
    );

  if (!noChangelog) {
    const changelogInfo = getChangelogUpdateForPackageInfo({
      bumps,
      commits,
      lineFormatter: customConfig?.changelog?.changelogLineFormatter,
    });

    await Promise.all(
      changelogInfo.map(async c => {
        const changelogUpdates = renderChangelogUpdate(
          c,
          changelogInfo,
          customConfig?.changelog?.changeLogEntryFormatter,
        );
        if (changelogUpdates === null) return;

        if (dryRun) {
          console.info(
            `Will write the following changelog update to ${c.changelogPath}:${os.EOL}${os.EOL}${changelogUpdates}`,
          );
          return;
        }
        await writeTextPrepended(c.changelogPath, changelogUpdates);
        writtenPaths.push(c.changelogPath);
      }),
    );

    const rollup = new ChangelogAggregateUpdate(
      fixedCWD,
      getFormattedChangelogDate(),
      changelogInfo,
    );
    const isMultiPackageRollup =
      synchronized.packages.length > 1 ||
      (synchronized.packages.length === 1 && !synchronized.packages[0]?.root);
    const rollupFormatter = customConfig?.changelog?.changeLogRollupFormatter;

    if (rollupChangelog && isMultiPackageRollup) {
      const rollupUpdates = rollupFormatter
        ? rollupFormatter(rollup)
        : rollup.toString();

      if (rollupUpdates !== null) {
        if (dryRun)
          console.info(
            `Will write the following rollup changelog updated to ${rollup.changelogPath}:${os.EOL}${os.EOL}${rollupUpdates}`,
          );
        else {
          await writeTextPrepended(rollup.changelogPath, rollupUpdates);
          writtenPaths.push(rollup.changelogPath);
        }
      }
    }
  }

  const tagsToPush: string[] = [];

  if (!noCommit) {
    const header = 'Version Bump';
    const body = bumps.map(b => `${b.packageInfo.name}@${b.to}`).join(os.EOL);

    if (dryRun)
      console.info(
        `~~~~~${os.EOL}Will create a git commit with the following message:${os.EOL}${os.EOL}${header}${os.EOL}${os.EOL}${body}${os.EOL}~~~~~`,
      );
    else await gitCommit(header, body, '', fixedCWD, writtenPaths);

    tagsToPush.push(
      ...(await Promise.all(
        bumps.map(async b => {
          const tag = formatVersionTagForPackage(
            new PackageInfo({ ...b.packageInfo, version: b.to }),
          );
          if (dryRun) console.info(`Will create the following git tag: ${tag}`);
          else await gitTag(tag, fixedCWD);
          return tag;
        }),
      )),
    );
  }

  if (!noPush) {
    if (dryRun)
      console.info(
        `Will git push --no-verify all changes made during the version bump operation`,
      );
    else await gitPush(fixedCWD);

    if (dryRun)
      console.info(`Will push the following git tags: ${tagsToPush.join(' ')}`);
    else if (tagsToPush.length > 0) await gitPushTags(tagsToPush, fixedCWD);
  }

  return { ...synchronized, bumps, bumpsByPackageName, conventional: commits };
}

export async function localDepGraph(cwd = appRootPath.toString()) {
  const fixedCWD = resolvePath(cwd);
  const allPackages = await getPackages(fixedCWD);
  return buildLocalDependencyGraph(allPackages);
}
