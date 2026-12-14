import type { CommitBase, CommitNote } from 'conventional-commits-parser';
import { CommitParser } from 'conventional-commits-parser';

import type { GitCommit } from './types.js';
import {
  BumpType,
  ConventionalCommitType,
  GitCommitWithConventional,
  GitConventional,
  GitConventionalNote,
} from './types.js';

const parser = new CommitParser({
  breakingHeaderPattern: /^(\w*)(?:\((.*)\))?!: (.*)$/,
  mergeCorrespondence: ['sourceType', 'source'],
  mergePattern:
    /^merge\s+(branch|tag|commit|pull\s+request|remote-tracking\s+branch)\s+'?([^']+)'?(?:\s+(?:of|into|from)\s+(\S+))?$/i,
});

type ParsedCommit = CommitBase &
  Partial<Record<'scope' | 'subject' | 'type', string | null>>;

const EMPTY_COMMIT: ParsedCommit = {
  body: null,
  footer: null,
  header: null,
  mentions: [],
  merge: null,
  notes: [] as CommitNote[],
  references: [],
  revert: null,
  scope: null,
  subject: null,
  type: null,
};

export function parseToConventional(
  commits: GitCommit[],
): GitCommitWithConventional[] {
  return commits.map(c => {
    const details: ParsedCommit = c.message.trim()
      ? parser.parse(c.message)
      : EMPTY_COMMIT;

    return new GitCommitWithConventional(
      c.author,
      c.date,
      c.email,
      c.message,
      c.sha,
      new GitConventional({
        author: c.author,
        body: details.body || null,
        breaking: details.notes.length > 0,
        email: c.email,
        footer: details.footer,
        header: details.header,
        mentions: details.mentions,
        merge: details.merge,
        notes: details.notes.map(n => new GitConventionalNote(n.title, n.text)),
        scope: details.scope ?? null,
        sha: c.sha,
        subject: details.subject || null,
        type: (details.type ?? null) as ConventionalCommitType | null,
      }),
    );
  });
}

export function conventionalCommitToBumpType(
  commit: GitCommitWithConventional,
): BumpType {
  const {
    conventional: { breaking, type },
  } = commit;

  if (breaking) return BumpType.MAJOR;
  if (type === ConventionalCommitType.FEAT) return BumpType.MINOR;
  return BumpType.PATCH;
}
