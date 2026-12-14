import { describe, expect, it } from 'vitest';

import {
  conventionalCommitToBumpType,
  parseToConventional,
} from '../parser.js';
import { BumpType, GitCommit } from '../types.js';

const parse = (message: string) =>
  parseToConventional([new GitCommit('a', 'd', 'e', message, 'sha')])[0]
    ?.conventional;

describe('parser.mjs tests', () => {
  const sampleCommits = [
    new GitCommit(
      'John Doe',
      '2023-05-29',
      'john@example.com',
      'feat: add new feature',
      'abcdef123456',
    ),
    new GitCommit(
      'Jane Doe',
      '2023-05-28',
      'jane@example.com',
      'fix: resolve issue',
      'fedcba654321',
    ),
    new GitCommit(
      'Jane Doe',
      '2023-05-28',
      'jane@example.com',
      'feat(datepicker)!: rewrote API',
      '123maiomsdoim234',
    ),
    new GitCommit(
      'John Doe',
      '2023-05-27',
      'john@example.com',
      'BREAKING CHANGE: refactored entire module',
      '123abc456def',
    ),
  ];

  it('parseToConventional should correctly parse conventional commits', () => {
    const result = parseToConventional(sampleCommits);
    expect(result.length).toBe(sampleCommits.length);
    result.forEach((commit, i) => {
      expect(commit.author).toBe(sampleCommits[i]?.author);
      expect(commit.date).toBe(sampleCommits[i]?.date);
      expect(commit.email).toBe(sampleCommits[i]?.email);
      expect(commit.message).toBe(sampleCommits[i]?.message);
      expect(commit.sha).toBe(sampleCommits[i]?.sha);
    });
  });

  it('conventionalCommitToBumpType should correctly determine bump type', () => {
    const result = parseToConventional(sampleCommits);

    const bumpTypes = result.map(conventionalCommitToBumpType);

    expect(bumpTypes[0]).toBe(BumpType.MINOR);
    expect(bumpTypes[1]).toBe(BumpType.PATCH);
    expect(bumpTypes[2]).toBe(BumpType.MAJOR);
  });

  it('Should keep the type and scope of a breaking change marked with a bang', () => {
    const parsed = parse('feat(datepicker)!: rewrote API');

    expect(parsed?.breaking).toBe(true);
    expect(parsed?.type).toBe('feat');
    expect(parsed?.scope).toBe('datepicker');
    expect(parsed?.subject).toBe('rewrote API');
  });

  it.each([
    'feat: ok\n\nBREAKING CHANGE: boom',
    'feat: ok\n\nBREAKING-CHANGE: boom',
    'fix: x\n\nbody\nBREAKING CHANGE: later',
    'refactor(core)!: drop node 18\n\nBREAKING-CHANGE: node 18 is no longer supported',
  ])('Should treat %j as a breaking change', message => {
    expect(parse(message)?.breaking).toBe(true);
  });

  it.each([
    'feat: ok',
    'feat: ok\n\nbody text\n\nCloses #12',
    'BREAKING CHANGES: not a note keyword',
  ])('Should not treat %j as a breaking change', message => {
    expect(parse(message)?.breaking).toBe(false);
  });

  it.each([
    [
      'Merge pull request #12 from benduran/bump-deps\n\nfeat: merged thing',
      'feat: merged thing',
      'Merge pull request #12 from benduran/bump-deps',
    ],
    [
      "Merge remote-tracking branch 'origin/main'\n\nchore: x",
      'chore: x',
      "Merge remote-tracking branch 'origin/main'",
    ],
    [
      "Merge branch 'feat/x' into 'main'\n\nfix(scope): a squash-style body",
      'fix(scope): a squash-style body',
      "Merge branch 'feat/x' into 'main'",
    ],
  ])(
    'Should parse the conventional header of the merge commit %j',
    (message, header, merge) => {
      const parsed = parse(message);

      expect(parsed?.header).toBe(header);
      expect(parsed?.merge).toBe(merge);
    },
  );

  it('Should return an empty result for a merge commit with no conventional header', () => {
    const parsed = parse("Merge branch 'feat/x' into main");

    expect(parsed?.header).toBeNull();
    expect(parsed?.type).toBeNull();
    expect(parsed?.breaking).toBe(false);
  });

  it('Should not let an empty message abort the other commits', () => {
    const result = parseToConventional([
      new GitCommit('a', 'd', 'e', '   ', 'empty'),
      new GitCommit('a', 'd', 'e', 'feat: real', 'real'),
    ]);

    expect(result.map(c => c.conventional.header)).toEqual([
      null,
      'feat: real',
    ]);
  });
});
