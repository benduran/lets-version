import { mkdtemp, rm, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

import semver from 'semver';

import { exec } from './exec.js';
import { parseToConventional } from './parser.js';
import {
  DEFAULT_CWD,
  isPathInside,
  resolvePath,
  splitLines,
  splitNul,
} from './paths.js';
import type { PackageInfo } from './types.js';
import {
  GitCommit,
  GitCommitWithConventionalAndPackageInfo,
  PublishTagInfo,
} from './types.js';
import { chunkArray } from './util.js';

const COMMIT_FIELD = '~~~***~~~';
const COMMIT_END = '====----====++++====';

type TagRefs = [name: string, sha: string][];

type GitCache = {
  fetchedAll: boolean;
  fetchedTags: boolean;
  localTags: TagRefs | null;
  remoteTags: TagRefs | null;
};

const gitCaches = new Map<string, GitCache>();

function getGitCache(cwd: string): GitCache {
  const key = resolvePath(cwd);
  let cache = gitCaches.get(key);
  if (!cache) {
    cache = {
      fetchedAll: false,
      fetchedTags: false,
      localTags: null,
      remoteTags: null,
    };
    gitCaches.set(key, cache);
  }
  return cache;
}

function git(
  cwd: string,
  args: readonly string[],
  stdio: 'ignore' | 'inherit' | 'pipe' = 'pipe',
  input?: string,
) {
  return exec('git', args, { cwd: resolvePath(cwd), input, stdio });
}

async function gitFetchAll(cwd = DEFAULT_CWD) {
  const cache = getGitCache(cwd);
  if (cache.fetchedAll) return;

  const isShallow = (
    await stat(path.join(resolvePath(cwd), '.git', 'shallow'), {
      throwIfNoEntry: false,
    })
  )?.isFile();
  if (isShallow)
    console.warn(
      'Current git repository is a **SHALLOW CLONE**. Limited git history may be available, which may result in "lets-version" version bump failures due to missing or incomplete git history.',
    );

  await git(cwd, ['fetch', 'origin'], 'ignore');
  cache.fetchedAll = true;
}

async function gitFetchAllTags(cwd = DEFAULT_CWD) {
  const cache = getGitCache(cwd);
  if (cache.fetchedTags) return;

  await git(cwd, ['fetch', 'origin', '--tags', '--force'], 'ignore');
  cache.fetchedTags = true;
}

export type GitCommitsSinceOpts = {
  commitDateFormat?: string;
  cwd?: string;
  since?: string;
  relPath?: string;
};

function parseTagRefs(output: string): TagRefs {
  return splitLines(output)
    .map(line => line.split(/\s+/))
    .filter(([, ref = '']) => ref !== '' && !ref.endsWith('^{}'))
    .map(([sha = '', ref = '']) => [ref.replace(/^refs\/tags\//, ''), sha]);
}

export async function gitCommitsSince(
  opts?: GitCommitsSinceOpts,
): Promise<GitCommit[]> {
  const {
    commitDateFormat = 'iso-strict',
    cwd = DEFAULT_CWD,
    relPath = '',
    since = '',
  } = opts ?? {};
  const args = [
    '--no-pager',
    'log',
    `--format=${COMMIT_FIELD}%H${COMMIT_FIELD}%an${COMMIT_FIELD}%ae${COMMIT_FIELD}%ad${COMMIT_FIELD}%B${COMMIT_END}`,
  ];
  if (commitDateFormat) args.push(`--date=${commitDateFormat}`);
  if (since) args.push(`${since}..`);
  if (relPath) args.push('--', relPath);

  const stdout = await git(cwd, args);

  return stdout
    .split(COMMIT_END)
    .filter(Boolean)
    .map(entry => {
      const [sha = '', author = '', email = '', date = '', message = ''] = entry
        .trim()
        .split(COMMIT_FIELD)
        .filter(Boolean);
      return new GitCommit(author, date, email, message, sha);
    })
    .filter(commit => commit.sha !== '');
}

async function gitRemoteTags(
  cwd = DEFAULT_CWD,
  noFetchTags = false,
): Promise<TagRefs> {
  const cache = getGitCache(cwd);
  if (cache.remoteTags) return cache.remoteTags;
  if (noFetchTags) return [];

  cache.remoteTags = parseTagRefs(
    await git(cwd, ['ls-remote', '--tags', 'origin']),
  );
  return cache.remoteTags;
}

async function gitLocalTags(cwd = DEFAULT_CWD): Promise<TagRefs> {
  const cache = getGitCache(cwd);
  if (cache.localTags) return cache.localTags;

  try {
    cache.localTags = parseTagRefs(await git(cwd, ['show-ref', '--tags']));
  } catch {
    cache.localTags = [];
  }
  return cache.localTags;
}

export function formatVersionTagForPackage(packageInfo: PackageInfo): string {
  return `${packageInfo.name}@${packageInfo.version}`;
}

export async function gitLastKnownPublishTagInfoForPackage(
  packageInfo: PackageInfo,
  cwd = DEFAULT_CWD,
  noFetchTags = false,
): Promise<PublishTagInfo | null> {
  const [remoteTags, localTags] = await Promise.all([
    gitRemoteTags(cwd, noFetchTags),
    gitLocalTags(cwd),
  ]);

  const shasByTag = new Map([...remoteTags, ...localTags]);
  const tagPrefix = `${packageInfo.name}@`;

  let tag = formatVersionTagForPackage(packageInfo);
  if (!shasByTag.has(tag)) {
    const versioned = [...shasByTag.keys()]
      .filter(candidate => candidate.startsWith(tagPrefix))
      .flatMap(candidate => {
        const version = semver.coerce(
          candidate.slice(tagPrefix.length),
        )?.version;
        return version ? [{ tag: candidate, version }] : [];
      });
    const latest = versioned.sort((a, b) =>
      semver.compare(b.version, a.version),
    )[0];
    if (!latest) return null;
    tag = latest.tag;
  }

  const sha = shasByTag.get(tag);
  return sha ? new PublishTagInfo(packageInfo.name, tag, sha) : null;
}

export async function getLastKnownPublishTagInfoForAllPackages(
  packages: PackageInfo[],
  noFetchTags: boolean,
  cwd = DEFAULT_CWD,
): Promise<PublishTagInfo[]> {
  if (!noFetchTags) await gitFetchAllTags(cwd);

  return Promise.all(
    packages.map(async p => {
      const result = await gitLastKnownPublishTagInfoForPackage(
        p,
        cwd,
        noFetchTags,
      );
      return new PublishTagInfo(
        p.name,
        result?.tag ?? null,
        result?.sha ?? null,
      );
    }),
  );
}

export async function gitAllFilesChangedSinceSha(
  sha: string,
  cwd = DEFAULT_CWD,
): Promise<string[]> {
  const fixedCWD = resolvePath(cwd);
  const stdout = await git(cwd, [
    '--no-pager',
    'diff',
    '--name-only',
    '-z',
    `${sha}..`,
  ]);
  return splitNul(stdout).map(filePath => path.resolve(fixedCWD, filePath));
}

function filterFilesToPackages(files: string[], packages: PackageInfo[]) {
  const allowed = packages.map(pkg => resolvePath(pkg.packagePath));
  return files.filter(file => allowed.some(dir => isPathInside(dir, file)));
}

export async function getAllFilesChangedSinceTagInfos(
  filteredPackages: PackageInfo[],
  tagInfos: PublishTagInfo[],
  cwd = DEFAULT_CWD,
) {
  const packagesByName = new Map(filteredPackages.map(p => [p.name, p]));

  const results = (
    await Promise.all(
      tagInfos.map(async t => {
        if (!t.sha) return [];
        const changed = await gitAllFilesChangedSinceSha(t.sha, cwd);
        const pkg = packagesByName.get(t.packageName);
        return pkg ? filterFilesToPackages(changed, [pkg]) : changed;
      }),
    )
  ).flat();

  return Array.from(new Set(results));
}

export async function getAllFilesChangedSinceBranch(
  filteredPackages: PackageInfo[],
  branch: string,
  cwd = DEFAULT_CWD,
) {
  const allFiles = await gitAllFilesChangedSinceSha(branch, cwd);
  return Array.from(new Set(filterFilesToPackages(allFiles, filteredPackages)));
}

export async function gitStatusPaths(cwd = DEFAULT_CWD): Promise<string[]> {
  const fixedCWD = resolvePath(cwd);
  const entries = splitNul(await git(cwd, ['status', '--porcelain', '-z']));
  const paths: string[] = [];

  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i] ?? '';
    paths.push(path.resolve(fixedCWD, entry.slice(3)));
    if (/[RC]/.test(entry.slice(0, 2))) i++;
  }

  return paths;
}

async function withoutGitIgnored(
  cwd: string,
  paths: string[],
): Promise<string[]> {
  if (paths.length === 0) return [];
  try {
    const input = `${paths.join('\0')}\0`;
    const ignored = new Set(
      splitNul(
        await git(cwd, ['check-ignore', '-z', '--stdin'], 'pipe', input),
      ),
    );
    return paths.filter(p => !ignored.has(p));
  } catch {
    return paths;
  }
}

export async function gitCommit(
  header: string,
  body: string,
  footer: string,
  cwd: string,
  paths: string[],
) {
  const fixedCWD = resolvePath(cwd);
  const staggable = await withoutGitIgnored(fixedCWD, paths);
  const message = [header, body, footer]
    .filter(Boolean)
    .join(`${os.EOL}${os.EOL}`);
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'lets-version-'));

  try {
    const pathspecFile = path.join(tempDir, 'paths');
    const messageFile = path.join(tempDir, 'message');
    await Promise.all([
      writeFile(pathspecFile, `${staggable.join('\n')}\n`, 'utf8'),
      writeFile(messageFile, message, 'utf8'),
    ]);
    if (staggable.length > 0)
      await git(
        fixedCWD,
        ['add', `--pathspec-from-file=${pathspecFile}`],
        'ignore',
      );
    await git(fixedCWD, ['commit', '-F', messageFile, '--no-verify'], 'ignore');
  } finally {
    await rm(tempDir, { force: true, recursive: true });
  }
}

async function gitCurrentBranchName(cwd = DEFAULT_CWD) {
  return (await git(cwd, ['rev-parse', '--abbrev-ref', 'HEAD'])).trim();
}

async function gitEnsureBranchExistsOnOrigin(cwd: string) {
  const currentBranchName = await gitCurrentBranchName(cwd);
  if (!currentBranchName)
    throw new Error(
      "gitEnsureBranchExistsOnOrigin() failed because your repository's current branch name could not be properly computed. this is a bug 🐛",
    );

  const branchExistsOnUpstream = Boolean(
    (
      await git(cwd, ['ls-remote', '--heads', 'origin', currentBranchName])
    ).trim(),
  );

  if (!branchExistsOnUpstream)
    await git(
      cwd,
      ['push', '--set-upstream', 'origin', currentBranchName],
      'inherit',
    );
}

export async function gitPush(cwd = DEFAULT_CWD) {
  await gitEnsureBranchExistsOnOrigin(cwd);
  await git(cwd, ['push', '--no-verify'], 'inherit');
}

async function gitPushTag(tag: string, cwd: string) {
  await gitEnsureBranchExistsOnOrigin(cwd);
  await git(cwd, ['push', 'origin', tag, '--no-verify'], 'inherit');
}

export async function gitPushTags(tags: string[], cwd = DEFAULT_CWD) {
  for (const chunk of chunkArray(tags))
    await Promise.all(chunk.map(tag => gitPushTag(tag, cwd)));
}

export async function gitTag(tag: string, cwd = DEFAULT_CWD) {
  await git(cwd, ['tag', tag], 'ignore');
  gitCaches.delete(resolvePath(cwd));
}

export async function gitWorkdirUnclean(cwd = DEFAULT_CWD) {
  return (await git(cwd, ['status', '--porcelain'])).length > 0;
}

export async function gitCurrentSHA(cwd = DEFAULT_CWD) {
  return (await git(cwd, ['rev-parse', '--short', 'HEAD'])).trim();
}

export interface GitConventionalForPackageOpts extends GitCommitsSinceOpts {
  noFetchAll?: boolean;
  noFetchTags?: boolean;
  packageInfo: PackageInfo;
}

export async function gitConventionalForPackage(
  opts: GitConventionalForPackageOpts,
): Promise<GitCommitWithConventionalAndPackageInfo[]> {
  const {
    packageInfo,
    noFetchAll = false,
    noFetchTags = false,
    cwd = DEFAULT_CWD,
    ...rest
  } = opts;

  if (!noFetchAll) await gitFetchAll(cwd);

  const tagInfo = await gitLastKnownPublishTagInfoForPackage(
    packageInfo,
    cwd,
    noFetchTags,
  );

  const commits = await gitCommitsSince({
    ...rest,
    cwd,
    relPath: path.relative(resolvePath(cwd), packageInfo.packagePath),
    since: tagInfo?.sha ?? '',
  });

  return parseToConventional(commits).map(
    c =>
      new GitCommitWithConventionalAndPackageInfo(
        c.author,
        c.date,
        c.email,
        c.message,
        c.sha,
        c.conventional,
        packageInfo,
      ),
  );
}

export async function gitConventionalForAllPackages(
  opts: Omit<GitConventionalForPackageOpts, 'packageInfo'> & {
    packageInfos: PackageInfo[];
  },
): Promise<GitCommitWithConventionalAndPackageInfo[]> {
  const { packageInfos, ...rest } = opts;
  return (
    await Promise.all(
      packageInfos.map(packageInfo =>
        gitConventionalForPackage({ ...rest, packageInfo }),
      ),
    )
  ).flat();
}
