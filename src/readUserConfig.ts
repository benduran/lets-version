import { stat } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { PackageJson } from 'type-fest';

import { resolvePath } from './paths.js';
import type {
  ChangeLogEntryFormatter,
  ChangeLogLineFormatter,
  ChangeLogRollupFormatter,
} from './types.js';

export type ChangelogConfig = {
  changeLogEntryFormatter?: ChangeLogEntryFormatter;
  changelogLineFormatter?: ChangeLogLineFormatter;
  changeLogRollupFormatter?: ChangeLogRollupFormatter;
};

export type LetsVersionConfig = {
  changelog?: ChangelogConfig;
};

const CONFIG_FILE_NAME = 'letsVersion.config.mjs';

function getFoldersUpToRoot(cwd: string): string[] {
  const root = resolvePath(cwd);
  const folders = [root];

  let current = root;
  while (current !== path.dirname(current)) {
    current = path.dirname(current);
    folders.push(current);
  }

  return folders;
}

export async function readLetsVersionConfig(
  cwd: string,
): Promise<LetsVersionConfig | null> {
  for (const folder of getFoldersUpToRoot(cwd)) {
    const configPath = path.join(folder, CONFIG_FILE_NAME);
    const isFile =
      (await stat(configPath, { throwIfNoEntry: false }))?.isFile() ?? false;
    if (!isFile) continue;

    const config = await import(pathToFileURL(configPath).href);
    return config.default;
  }

  return null;
}

export function defineLetsVersionConfig(
  config: LetsVersionConfig,
): LetsVersionConfig {
  return config;
}

export type {
  ChangeLogEntryFormatter,
  ChangeLogLineFormatter,
  ChangeLogRollupFormatter,
  PackageJson,
};
