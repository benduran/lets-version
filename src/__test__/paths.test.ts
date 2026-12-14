import path from 'node:path';

import { describe, expect, it } from 'vitest';

import { isPathInside, resolvePath, splitLines, splitNul } from '../paths.js';

describe('paths.js tests', () => {
  it('Should leave an absolute path untouched', () => {
    const abs = path.resolve('../');
    expect(abs).toBe(resolvePath(abs));
  });

  it('Should upgrade a relative path to abs', () => {
    const expected = path.resolve('../');

    expect(expected).toBe(resolvePath('../'));
  });

  it('Should only treat descendants as inside a parent path', () => {
    const parent = path.resolve('packages/a');

    expect(isPathInside(parent, path.join(parent, 'src', 'index.ts'))).toBe(
      true,
    );
    expect(isPathInside(parent, parent)).toBe(false);
    expect(
      isPathInside(parent, path.resolve('packages/ab', 'src', 'x.ts')),
    ).toBe(false);
    expect(isPathInside(parent, path.resolve('packages/a..b', 'x.ts'))).toBe(
      false,
    );
    expect(isPathInside(parent, path.resolve('other', 'x.ts'))).toBe(false);
  });

  it('Should split lines terminated by LF or CRLF', () => {
    expect(splitLines('a\r\nb\nc\r\n')).toEqual(['a', 'b', 'c']);
    expect(splitLines('a\n')).toEqual(['a']);
    expect(splitLines('')).toEqual([]);
  });

  it('Should split NUL-delimited output without splitting its entries', () => {
    expect(splitNul('a b\0c\nd\0')).toEqual(['a b', 'c\nd']);
    expect(splitNul('')).toEqual([]);
  });
});
