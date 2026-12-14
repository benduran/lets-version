import { readFile } from 'node:fs/promises';

type DefinedProperties<T> = {
  [K in keyof T as undefined extends T[K] ? never : K]: T[K];
} & {
  [K in keyof T as undefined extends T[K] ? K : never]?: Exclude<
    T[K],
    undefined
  >;
};

export function omitUndefined<T extends object>(
  value: T,
): DefinedProperties<T> {
  return Object.fromEntries(
    Object.entries(value).filter(([, entry]) => entry !== undefined),
  ) as DefinedProperties<T>;
}

export function chunkArray<T>(arr: T[], size = 5): T[][] {
  const out: T[][] = [];

  for (let i = 0; i < arr.length; i += size) {
    out.push(arr.slice(i, i + size));
  }

  return out;
}

export function isPackageJSONDependencyKeySupported(
  key: string,
  updatePeer: boolean,
  updateOptional: boolean,
): boolean {
  if (key === 'dependencies' || key === 'devDependencies') return true;
  if (key === 'peerDependencies' && updatePeer) return true;
  if (key === 'optionalDependencies' && updateOptional) return true;

  return false;
}

export function indentStr(content: string, indentChar = ' ', depth = 0) {
  let out = content;

  for (let i = 0; i < depth; i++) {
    out = `${indentChar}${out}`;
  }

  return out;
}

export async function readTextIfPresent(
  filePath: string,
): Promise<string | null> {
  try {
    return await readFile(filePath, 'utf8');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw error;
  }
}
