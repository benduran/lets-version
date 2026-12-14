import os from 'node:os';
import path from 'node:path';

import type { PackageJson } from 'type-fest';

export class GitCommit {
  constructor(
    public author: string,
    public date: string,
    public email: string,
    public message: string,
    public sha: string,
  ) {}
}

export class GitConventionalNote {
  constructor(
    public title: string,
    public text: string,
  ) {}
}

export type GitConventionalOpts = {
  sha: string;
  author?: string | null;
  email?: string | null;
  body: string | null;
  breaking: boolean;
  footer: string | null;
  header: string | null;
  mentions: string[] | null;
  merge: string | null;
  notes: GitConventionalNote[];
  references?: object | null;
  revert?: object | null;
  scope?: string | null;
  subject?: string | null;
  type?: ConventionalCommitType | null;
};

export class GitConventional {
  sha: string;
  author?: string | null;
  email?: string | null;
  body: string | null;
  breaking: boolean;
  footer: string | null;
  header: string | null;
  mentions: string[] | null;
  merge: string | null;
  notes: GitConventionalNote[];
  references?: object | null;
  revert?: object | null;
  scope?: string | null;
  subject?: string | null;
  type?: ConventionalCommitType | null;

  constructor({
    body,
    breaking,
    footer,
    header,
    mentions,
    merge,
    notes,
    references,
    revert,
    scope,
    sha,
    subject,
    type,
    author,
    email,
  }: GitConventionalOpts) {
    this.sha = sha;

    this.author = author ?? null;

    this.email = email ?? null;

    this.body = body;

    this.breaking = breaking;

    this.footer = footer;

    this.header = header;

    this.mentions = mentions;

    this.merge = merge;

    this.notes = notes;

    this.references = references ?? null;

    this.revert = revert ?? null;

    this.scope = scope ?? null;

    this.subject = subject ?? null;

    this.type = type ?? null;
  }
}

export class GitCommitWithConventional extends GitCommit {
  constructor(
    public override author: string,
    public override date: string,
    public override email: string,
    public override message: string,
    public override sha: string,
    public conventional: GitConventional,
  ) {
    super(author, date, email, message, sha);
  }
}

export class GitCommitWithConventionalAndPackageInfo extends GitCommitWithConventional {
  packageInfo: PackageInfo;

  constructor(
    author: string,
    date: string,
    email: string,
    message: string,
    sha: string,
    conventional: GitConventional,
    packageInfo: PackageInfo,
  ) {
    super(author, date, email, message, sha, conventional);
    this.packageInfo = packageInfo;
  }
}

export type PackageInfoOpts = {
  filesChanged?: string[];
  isPrivate: boolean;
  name: string;
  packagePath: string;
  packageJSONPath: string;
  pkg: PackageJson;
  root: boolean;
  version: string;
};

export class PackageInfo {
  isPrivate: boolean;
  name: string;
  packageJSONPath: string;
  packagePath: string;
  pkg: PackageJson;
  root: boolean;
  version: string;
  filesChanged?: string[];

  constructor({
    filesChanged,
    isPrivate,
    name,
    packageJSONPath,
    packagePath,
    pkg,
    root,
    version,
  }: PackageInfoOpts) {
    this.isPrivate = isPrivate;
    this.name = name;
    this.packageJSONPath = packageJSONPath;
    this.packagePath = packagePath;
    this.pkg = pkg;
    this.root = root;
    this.version = version;
    if (filesChanged !== undefined) this.filesChanged = filesChanged;
  }
}

export type DepType =
  | 'self'
  | 'devDependencies'
  | 'dependencies'
  | 'optionalDependencies'
  | 'peerDependencies';

export interface LocalDependencyGraphNodeOpts extends PackageInfoOpts {
  depType: DepType;
  deps: LocalDependencyGraphNode[];
}

export class LocalDependencyGraphNode extends PackageInfo {
  depType: DepType;
  deps: LocalDependencyGraphNode[];

  constructor({ depType, deps, ...info }: LocalDependencyGraphNodeOpts) {
    super(info);
    this.depType = depType;
    this.deps = deps;
  }
}

export class PublishTagInfo {
  constructor(
    public packageName: string,
    public tag: string | null,
    public sha: string | null,
  ) {}
}

export enum ReleaseAsPresets {
  ALPHA = 'alpha',
  AUTO = 'auto',
  BETA = 'beta',
  MAJOR = 'major',
  MINOR = 'minor',
  PATCH = 'patch',
}

export enum ConventionalCommitType {
  BUILD = 'build',
  CHORE = 'chore',
  CI = 'ci',
  DOCS = 'docs',
  FEAT = 'feat',
  FIX = 'fix',
  PERF = 'perf',
  REFACTOR = 'refactor',
  REVERT = 'revert',
  STYLE = 'style',
  TEST = 'test',
}

export enum BumpType {
  PATCH = 0,
  MINOR = 1,
  MAJOR = 2,
  FIRST = 3,
  PRERELEASE = 4,
  EXACT = 5,
}

export enum ChangelogEntryType {
  BREAKING = 'BREAKING',
  DOCS = 'DOCS',
  FEATURES = 'FEATURES',
  FIXES = 'FIXES',
  MISC = 'MISC',
}

export const getChangelogEntryTypeRenderer = (type: ChangelogEntryType) => {
  switch (type) {
    case ChangelogEntryType.BREAKING:
      return '🚨 Breaking Changes 🚨';
    case ChangelogEntryType.DOCS:
      return '📖 Docs 📖';
    case ChangelogEntryType.FEATURES:
      return '✨ Features ✨';
    case ChangelogEntryType.FIXES:
      return '🛠️ Fixes 🛠️';
    default:
      return '🔀 Miscellaneous 🔀';
  }
};

export const BumpTypeToString: Record<number, string> = Object.entries(
  BumpType,
).reduce(
  (prev, [key, val]) => ({
    ...prev,
    [val]: key,
  }),
  {},
);

export class BumpRecommendation {
  parentBumps: Set<BumpRecommendation>;

  constructor(
    public packageInfo: PackageInfo,
    public from: string | null,
    public to: string,
    public type: BumpType,
    parentBump?: BumpRecommendation,
  ) {
    this.parentBumps = new Set(parentBump ? [parentBump] : []);
  }

  get isValid(): boolean {
    return this.from !== this.to;
  }

  get bumpTypeName(): string {
    for (const [key, val] of Object.entries(BumpType)) {
      if (this.type === val) return key.toLowerCase();
    }
    throw new Error(`Invalid bump type of "${this.type}" detected`);
  }
}

export type ChangeLogEntryFormatter = (
  updates: ChangelogUpdate,
  allUpdates: ChangelogUpdate[],
) => string | null;

export type ChangeLogLineFormatter = (line: GitConventional) => string | null;

export type ChangeLogRollupFormatter = (
  aggregatedUpdate: ChangelogAggregateUpdate,
) => string | null;

export class ChangelogUpdateEntry {
  static defaultFormatter(line: GitConventional): string {
    const formatted = `${line.header || line.subject || ''} ${line.sha ? `(${line.sha})` : ''}`;
    return `- ${formatted.trim()}`;
  }

  constructor(
    public type: ChangelogEntryType,
    public lines: GitConventional[],
    public formatter: ChangeLogLineFormatter = ChangelogUpdateEntry.defaultFormatter,
  ) {}

  toString(): string {
    return `### ${getChangelogEntryTypeRenderer(this.type)}${os.EOL}${os.EOL}${this.lines
      .map(l => this.formatter(l))
      .filter(Boolean)
      .join(os.EOL)}`;
  }
}

export class ChangelogUpdate {
  constructor(
    public formattedDate: string,
    public bumpRecommendation: BumpRecommendation,
    public entries: Record<string, ChangelogUpdateEntry>,
  ) {}

  get changelogPath(): string {
    return path.join(
      this.bumpRecommendation.packageInfo.packagePath,
      'CHANGELOG.md',
    );
  }

  toString() {
    const header = `## ${this.bumpRecommendation.to} (${this.formattedDate})`;
    const entries = Object.values(this.entries)
      .map(e => e.toString())
      .join(`${os.EOL}${os.EOL}${os.EOL}${os.EOL}`);

    return `${header}${os.EOL}${os.EOL}${entries}${os.EOL}`;
  }
}

export class ChangelogAggregateUpdate {
  constructor(
    public cwd: string,
    public formattedDate: string,
    public changelogUpdates: ChangelogUpdate[],
  ) {}

  get changelogPath() {
    return path.join(this.cwd, 'CHANGELOG.md');
  }

  toString(): string {
    const header = `# __All updates from ${this.formattedDate} are below:__`;

    const perChangeUpdates = this.changelogUpdates.reduce((prev, c) => {
      let update = `# ${c.bumpRecommendation.packageInfo.name} Updates${os.EOL}${os.EOL}`;
      update += `${c.toString()}${os.EOL}${os.EOL}`;
      return `${update}${prev}`;
    }, '');

    return `${header}${os.EOL}${os.EOL}${perChangeUpdates}---${os.EOL}`;
  }
}
