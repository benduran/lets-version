import dayjs from 'dayjs';

import { conventionalCommitToBumpType } from './parser.js';
import type {
  BumpRecommendation,
  ChangeLogLineFormatter,
  GitCommitWithConventionalAndPackageInfo,
} from './types.js';
import {
  BumpType,
  ChangelogEntryType,
  ChangelogUpdate,
  ChangelogUpdateEntry,
  ConventionalCommitType,
  GitConventional,
} from './types.js';

export function getFormattedChangelogDate(): string {
  return dayjs().format('YYYY-MM-DD');
}

export type GenerateChangelogOpts = {
  bumps: BumpRecommendation[];
  commits: GitCommitWithConventionalAndPackageInfo[];
  lineFormatter?: ChangeLogLineFormatter | undefined;
};

const entryTypeByCommitType: Partial<
  Record<ConventionalCommitType, ChangelogEntryType>
> = {
  [ConventionalCommitType.DOCS]: ChangelogEntryType.DOCS,
  [ConventionalCommitType.FIX]: ChangelogEntryType.FIXES,
};

function entryTypeForCommit(commit: GitCommitWithConventionalAndPackageInfo) {
  switch (conventionalCommitToBumpType(commit)) {
    case BumpType.FIRST:
    case BumpType.MAJOR:
      return ChangelogEntryType.BREAKING;
    case BumpType.MINOR:
      return ChangelogEntryType.FEATURES;
    default:
      return (
        entryTypeByCommitType[
          commit.conventional.type ?? ConventionalCommitType.CHORE
        ] ?? ChangelogEntryType.MISC
      );
  }
}

export function getChangelogUpdateForPackageInfo(
  opts: GenerateChangelogOpts,
): ChangelogUpdate[] {
  const bumpByPackageName = new Map(
    opts.bumps.map(b => [b.packageInfo.name, b]),
  );

  const commitsByPackageName = new Map<
    string,
    GitCommitWithConventionalAndPackageInfo[]
  >();
  for (const commit of opts.commits) {
    commitsByPackageName.set(commit.packageInfo.name, [
      ...(commitsByPackageName.get(commit.packageInfo.name) ?? []),
      commit,
    ]);
  }

  const fromCommits = [...commitsByPackageName.entries()].map(
    ([packageName, commits]) => {
      const bumpRecommendation = bumpByPackageName.get(packageName);
      if (!bumpRecommendation)
        throw new Error(
          `Unable to getChangelogUpdateForPackageInfo because ${packageName} was not found in the bumpsByPackageName map`,
        );

      const entries: Record<string, ChangelogUpdateEntry> = {};
      for (const commit of commits) {
        if (!commit.conventional.header) continue;
        const type = entryTypeForCommit(commit);
        entries[type] = new ChangelogUpdateEntry(
          type,
          [...(entries[type]?.lines ?? []), commit.conventional],
          opts.lineFormatter,
        );
      }
      return new ChangelogUpdate(
        getFormattedChangelogDate(),
        bumpRecommendation,
        entries,
      );
    },
  );

  const withCommits = new Set(commitsByPackageName.keys());
  const fromBumps = opts.bumps
    .filter(bump => !withCommits.has(bump.packageInfo.name))
    .map(bump => {
      const type = ChangelogEntryType.MISC;
      return new ChangelogUpdate(getFormattedChangelogDate(), bump, {
        [type]: new ChangelogUpdateEntry(
          type,
          [
            new GitConventional({
              body: null,
              breaking:
                bump.type === BumpType.MAJOR || bump.type === BumpType.EXACT,
              footer: null,
              header: syntheticHeaderForBump(bump),
              mentions: [],
              merge: null,
              notes: [],
              sha: '',
            }),
          ],
          opts.lineFormatter,
        ),
      });
    });

  return [...fromCommits, ...fromBumps];
}

function syntheticHeaderForBump(bump: BumpRecommendation): string {
  if (bump.type === BumpType.EXACT)
    return `Version bumped exactly to ${bump.to}`;
  if (bump.parentBumps.size > 0)
    return 'Version bump due to parent version bump';
  return 'Version bump forced for all';
}
