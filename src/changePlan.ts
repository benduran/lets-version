import { randomUUID } from 'node:crypto';
import { mkdir, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

import detectIndent from 'detect-indent';
import type { PackageJson } from 'type-fest';

import { readTextIfPresent } from './util.js';

export type PlannedFile = {
  filePath: string;
  render: () => string | Promise<string>;
};

export function renderPackageJSON(
  contents: PackageJson,
  original: string | null | undefined,
): string {
  const indent = original ? detectIndent(original).indent : undefined;
  return `${JSON.stringify(contents, null, indent ?? '  ')}\n`;
}

async function writeFileAtomically(filePath: string, contents: string) {
  await mkdir(path.dirname(filePath), { recursive: true });
  const tempPath = `${filePath}.${randomUUID()}.tmp`;
  await writeFile(tempPath, contents, 'utf8');
  await rename(tempPath, filePath);
}

async function restoreFiles(
  files: PlannedFile[],
  originals: (string | null)[],
  indexes: number[],
) {
  for (const index of indexes) {
    const file = files[index];
    const original = originals[index];
    if (!file) continue;
    if (original === null || original === undefined)
      await rm(file.filePath, { force: true });
    else await writeFileAtomically(file.filePath, original);
  }
}

export async function writePlannedFiles(
  files: PlannedFile[],
): Promise<() => Promise<void>> {
  const filesByPath = new Map(files.map(file => [file.filePath, file]));
  if (filesByPath.size !== files.length)
    throw new Error('The change plan lists the same file more than once');

  const uniqueFiles = [...filesByPath.values()];
  const contents = await Promise.all(uniqueFiles.map(file => file.render()));
  const originals = await Promise.all(
    uniqueFiles.map(file => readTextIfPresent(file.filePath)),
  );
  const written: number[] = [];

  try {
    for (let index = 0; index < uniqueFiles.length; index++) {
      const file = uniqueFiles[index];
      const text = contents[index];
      if (!file || text === undefined) continue;
      written.push(index);
      await writeFileAtomically(file.filePath, text);
    }
  } catch (error) {
    await restoreFiles(uniqueFiles, originals, written);
    throw error;
  }

  return () => restoreFiles(uniqueFiles, originals, written);
}
