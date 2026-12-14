import semver from 'semver';

import { BumpType, ReleaseAsPresets } from './types.js';

export type ReleaseAs =
  | { kind: 'exact'; version: string }
  | { kind: 'preset'; preset: ReleaseAsPresets };

export function parseReleaseAs(
  releaseAs: string = ReleaseAsPresets.AUTO,
): ReleaseAs {
  if (Object.values(ReleaseAsPresets).includes(releaseAs as ReleaseAsPresets))
    return { kind: 'preset', preset: releaseAs as ReleaseAsPresets };

  const version = semver.valid(releaseAs);
  if (version) return { kind: 'exact', version };

  throw new Error(
    `Invalid releaseAs of "${releaseAs}". Expected one of ${Object.values(ReleaseAsPresets).join(', ')}, or an exact semver version`,
  );
}

export function bumpTypeForPreset(preset: ReleaseAsPresets): BumpType | null {
  switch (preset) {
    case ReleaseAsPresets.ALPHA:
    case ReleaseAsPresets.BETA:
      return BumpType.PRERELEASE;
    case ReleaseAsPresets.MAJOR:
      return BumpType.MAJOR;
    case ReleaseAsPresets.MINOR:
      return BumpType.MINOR;
    case ReleaseAsPresets.PATCH:
      return BumpType.PATCH;
    default:
      return null;
  }
}
