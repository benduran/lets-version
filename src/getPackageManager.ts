import type { StrategyContext } from 'package-manager-detector';
import { DEFAULT_STRATEGIES, detect } from 'package-manager-detector';

function stayInStartDirectory({ cwd, directory, stop }: StrategyContext) {
  if (directory !== cwd) stop();
  return null;
}

export async function getPackageManager(cwd: string): Promise<string> {
  const result = await detect({
    cwd,
    strategies: [stayInStartDirectory, ...DEFAULT_STRATEGIES],
  });
  if (!result?.name) {
    throw new Error(
      `failed to detect the package manager being used in ${cwd}`,
    );
  }

  return result.name;
}
