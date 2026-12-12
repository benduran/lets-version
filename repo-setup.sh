#!/usr/bin/env sh
set -eu

if ! command -v mise >/dev/null 2>&1; then
  echo "mise is required to install the toolchain versions declared in .tool-versions." >&2
  exit 1
fi

if [ "${CI:-}" = "true" ]; then
  mise x -- pnpm install --frozen-lockfile
else
  mise x -- pnpm install
  mise x -- pnpm exec husky
fi
