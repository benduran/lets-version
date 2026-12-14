> **DEPRECATED** — This project is no longer maintained. I no longer work at an organization that requires the use of a tool like this, and as such, I am not providing updates, support, or accepting contributions. Feel free to fork if you find it useful. All existing Github tickets have been closed and the repository has been archived.

# lets-version

A package that reads your conventional commits and git history and recommends (or applies) a SemVer version bump for you. Supports single-package repositories, as well as multi-package repositories!

---

## What is this package intending to be?

If you have been relying on [lerna](https://www.npmjs.com/package/lerna) to automate your package version number managements, based on your commit history, or if you just want a hands-off way of applying version bumps to your `package.json` files in CI before you publish, this is the package for you!

---

## Example

```bash
npx lets-version apply-bumps

? The following bumps will be applied:

package: my-app
  bump: 0.0.0 -> 0.0.1
  type: PATCH
  valid: true

package: node-app
  bump: 0.0.0 -> 0.0.1
  type: PATCH
  valid: true

package: shared-utils
  bump: 0.0.0 -> 0.0.1
  type: PATCH
  valid: true

Do you want to continue? › (y/N)
```

---

## CLI Documentation

```bash
lets-version [command]

Commands:
  lets-version ls                           Lists all detected packages for this
                                            repository
  lets-version local-dep-graph              Builds a local repository-only
                                            dependency graph. If you are in a
                                            monorepo, this is useful to
                                            visualize how the dependencies in
                                            said monorepo relate to each other.
  lets-version last-version-tag             Gets the last tag used when version
                                            bumping for a specific package. If
                                            no package is specified, all found
                                            tags for each package detected are
                                            returned
  lets-version changed-files-since-bump     Gets a list of all files that have
                                            changed since the last publish for a
                                            specific package or set of packages.
                                            If no results are returned, it
                                            likely means that there was not a
                                            previous version tag detected in
                                            git.
  lets-version changed-packages-since-bump  Gets a list of all packages that
                                            have changed since the last publish
                                            for a specific package or set of
                                            packages. If no results are
                                            returned, it likely means that there
                                            was not a previous version tag
                                            detected in git.
  lets-version get-conventional-since-bump  Parsed git commits for a specific
                                            package or packages, using the
                                            official Conventional Commits parser
  lets-version get-bumps                    Gets a series of recommended version
                                            bumps for a specific package or set
                                            of packages. NOTE: It is possible
                                            for your bump recommendation to not
                                            change. If this is the case, this
                                            means that your particular package
                                            has never had a version bump by the
                                            lets-version library.
  lets-version apply-bumps                  Gets a series of recommended version
                                            bumps for a specific package or set
                                            of packages, applies the version
                                            bumps, and updates all repository
                                            dependents to match the version that
                                            has been updated.
  lets-version changed-files-since-branch   Gets a list of all files that have
                                            changed in the current branch.
  lets-version                              Gets a list of all packages that
  changed-packages-since-branch             have changed in the current branch.

Options:
  --version  Show version number                                       [boolean]
  --help     Show help                                                 [boolean]
```

### `ls`

```bash
lets-version ls --help

Lists all detected packages for this repository

Options:
  --version  Show version number                                       [boolean]
  --help     Show help                                                 [boolean]
  --cwd      The folder to use as root when running command. Defaults to your
             session's CWD
  --json     If true, lists results as a JSON blob piped to your terminal
                                                      [boolean] [default: false]
```

### `local-dep-graph`

```bash
lets-version local-dep-graph --help

Builds a local repository-only dependency graph. If you are in a monorepo, this
is useful to visualize how the dependencies in said monorepo relate to each
other.

Options:
  --version  Show version number                                       [boolean]
  --help     Show help                                                 [boolean]
  --cwd      The folder to use as root when running command. Defaults to your
             session's CWD
  --json     If true, lists results as a JSON blob piped to your terminal
                                                      [boolean] [default: false]
```

### `last-version-tag`

```bash
lets-version last-version-tag --help

Gets the last tag used when version bumping for a specific package. If no
package is specified, all found tags for each package detected are returned

Options:
      --version      Show version number                               [boolean]
      --help         Show help                                         [boolean]
      --cwd          The folder to use as root when running command. Defaults to
                     your session's CWD
      --json         If true, lists results as a JSON blob piped to your
                     terminal                         [boolean] [default: false]
  -p, --package      One or more packages to check. You can specify multiple by
                     doing -p <name1> -p <name2> -p <name3>              [array]
      --noFetchAll   If true, will not fetch information from remote via "git
                     fetch origin"                    [boolean] [default: false]
      --noFetchTags  If true, does not force fetch tags from origin. By default,
                     lets-version will do "git fetch origin --tags --force" to
                     ensure your branch if up-to-date with the tags on origin
                                                      [boolean] [default: false]
```

### `changed-files-since-bump`

```bash
lets-version changed-files-since-bump --help

Gets a list of all files that have changed since the last publish for a specific
package or set of packages. If no results are returned, it likely means that
there was not a previous version tag detected in git.

Options:
      --version      Show version number                               [boolean]
      --help         Show help                                         [boolean]
      --cwd          The folder to use as root when running command. Defaults to
                     your session's CWD
      --json         If true, lists results as a JSON blob piped to your
                     terminal                         [boolean] [default: false]
  -p, --package      One or more packages to check. You can specify multiple by
                     doing -p <name1> -p <name2> -p <name3>              [array]
      --noFetchAll   If true, will not fetch information from remote via "git
                     fetch origin"                    [boolean] [default: false]
      --noFetchTags  If true, does not force fetch tags from origin. By default,
                     lets-version will do "git fetch origin --tags --force" to
                     ensure your branch if up-to-date with the tags on origin
                                                      [boolean] [default: false]
```

### `changed-packages-since-bump`

```bash
lets-version changed-packages-since-bump --help

Gets a list of all packages that have changed since the last publish for a
specific package or set of packages. If no results are returned, it likely means
that there was not a previous version tag detected in git.

Options:
      --version      Show version number                               [boolean]
      --help         Show help                                         [boolean]
      --cwd          The folder to use as root when running command. Defaults to
                     your session's CWD
      --json         If true, lists results as a JSON blob piped to your
                     terminal                         [boolean] [default: false]
  -p, --package      One or more packages to check. You can specify multiple by
                     doing -p <name1> -p <name2> -p <name3>              [array]
      --noFetchAll   If true, will not fetch information from remote via "git
                     fetch origin"                    [boolean] [default: false]
      --noFetchTags  If true, does not force fetch tags from origin. By default,
                     lets-version will do "git fetch origin --tags --force" to
                     ensure your branch if up-to-date with the tags on origin
                                                      [boolean] [default: false]
      --byName       If true and the --json flag has not been set, reports the
                     changed packages by their package.json names, instead of by
                     their relative file paths        [boolean] [default: false]
```

### `get-conventional-since-bump`

```bash
lets-version get-conventional-since-bump --help

Parsed git commits for a specific package or packages, using the official
Conventional Commits parser

Options:
      --version           Show version number                          [boolean]
      --help              Show help                                    [boolean]
      --cwd               The folder to use as root when running command.
                          Defaults to your session's CWD
      --json              If true, lists results as a JSON blob piped to your
                          terminal                    [boolean] [default: false]
  -p, --package           One or more packages to check. You can specify
                          multiple by doing -p <name1> -p <name2> -p <name3>
                                                                         [array]
      --noFetchAll        If true, will not fetch information from remote via
                          "git fetch origin"          [boolean] [default: false]
      --noFetchTags       If true, does not force fetch tags from origin. By
                          default, lets-version will do "git fetch origin --tags
                          --force" to ensure your branch if up-to-date with the
                          tags on origin              [boolean] [default: false]
      --commitDateFormat  Formats the date/timestamp returned by any "git log"
                          calls. Supports all of the options available to "git
                          log." For more information on these formats, please
                          consult the official git CLI documentation:
                          https://git-scm.com/docs/git-log#Documentation/git-log
                          .txt---dateltformatgt
```

### `get-bumps`

```bash
lets-version get-bumps --help

Gets a series of recommended version bumps for a specific package or set of
packages. NOTE: It is possible for your bump recommendation to not change. If
this is the case, this means that your particular package has never had a
version bump by the lets-version library.

Options:
      --version           Show version number                          [boolean]
      --help              Show help                                    [boolean]
      --cwd               The folder to use as root when running command.
                          Defaults to your session's CWD
      --json              If true, lists results as a JSON blob piped to your
                          terminal                    [boolean] [default: false]
  -p, --package           One or more packages to check. You can specify
                          multiple by doing -p <name1> -p <name2> -p <name3>
                                                                         [array]
      --noFetchAll        If true, will not fetch information from remote via
                          "git fetch origin"          [boolean] [default: false]
      --noFetchTags       If true, does not force fetch tags from origin. By
                          default, lets-version will do "git fetch origin --tags
                          --force" to ensure your branch if up-to-date with the
                          tags on origin              [boolean] [default: false]
      --commitDateFormat  Formats the date/timestamp returned by any "git log"
                          calls. Supports all of the options available to "git
                          log." For more information on these formats, please
                          consult the official git CLI documentation:
                          https://git-scm.com/docs/git-log#Documentation/git-log
                          .txt---dateltformatgt
      --force             If true, forces all packages to receive a bump update,
                          regardless of whether they have changed. What this
                          means, in practice, is that any package that would not
                          normally be changed will receive a PATCH update (or an
                          equivalent if --preid is set)
                                                      [boolean] [default: false]
      --forceAll          If true, forces all packages to receive a bump update,
                          regardless of whether they have changed. What this
                          means, in practice, is that any package that would not
                          normally be changed will receive a PATCH update (or an
                          equivalent if --preid is set)
                    [deprecated: Use --force instead] [boolean] [default: false]
      --preid             The "prerelease identifier" to use as a prefix for the
                          "prerelease" part of a semver. Like the rc in
                          1.2.0-rc.8. If this is specified, a bump type of
                          "prerelease" will always take place, causing any
                          "--releaseAs" setting to be ignored.          [string]
      --releaseAs         Releases each changed package as this release type or
                          as an exact version. "major" "minor" "patch" "alpha"
                          "beta" "auto" or an exact semver version number are
                          allowed.
      --uniqify           If true, will append the git SHA at version bump time
                          to the end of the version number (while maintaining
                          valid semver)               [boolean] [default: false]
      --updateOptional    If true, will update any dependent
                          "package.json#optionalDependencies" fields
                                                      [boolean] [default: false]
      --updatePeer        If true, will update any dependent
                          "package.json#peerDependencies" fields
                                                      [boolean] [default: false]
```

### `apply-bumps`

```bash
lets-version apply-bumps --help

Gets a series of recommended version bumps for a specific package or set of
packages, applies the version bumps, and updates all repository dependents to
match the version that has been updated.

Options:
      --version           Show version number                          [boolean]
      --help              Show help                                    [boolean]
      --cwd               The folder to use as root when running command.
                          Defaults to your session's CWD
      --json              If true, lists results as a JSON blob piped to your
                          terminal                    [boolean] [default: false]
  -p, --package           One or more packages to check. You can specify
                          multiple by doing -p <name1> -p <name2> -p <name3>
                                                                         [array]
      --noFetchAll        If true, will not fetch information from remote via
                          "git fetch origin"          [boolean] [default: false]
      --noFetchTags       If true, does not force fetch tags from origin. By
                          default, lets-version will do "git fetch origin --tags
                          --force" to ensure your branch if up-to-date with the
                          tags on origin              [boolean] [default: false]
      --commitDateFormat  Formats the date/timestamp returned by any "git log"
                          calls. Supports all of the options available to "git
                          log." For more information on these formats, please
                          consult the official git CLI documentation:
                          https://git-scm.com/docs/git-log#Documentation/git-log
                          .txt---dateltformatgt
      --force             If true, forces all packages to receive a bump update,
                          regardless of whether they have changed. What this
                          means, in practice, is that any package that would not
                          normally be changed will receive a PATCH update (or an
                          equivalent if --preid is set)
                                                      [boolean] [default: false]
      --forceAll          If true, forces all packages to receive a bump update,
                          regardless of whether they have changed. What this
                          means, in practice, is that any package that would not
                          normally be changed will receive a PATCH update (or an
                          equivalent if --preid is set)
                    [deprecated: Use --force instead] [boolean] [default: false]
      --preid             The "prerelease identifier" to use as a prefix for the
                          "prerelease" part of a semver. Like the rc in
                          1.2.0-rc.8. If this is specified, a bump type of
                          "prerelease" will always take place, causing any
                          "--releaseAs" setting to be ignored.          [string]
      --releaseAs         Releases each changed package as this release type or
                          as an exact version. "major" "minor" "patch" "alpha"
                          "beta" "auto" or an exact semver version number are
                          allowed.
      --uniqify           If true, will append the git SHA at version bump time
                          to the end of the version number (while maintaining
                          valid semver)               [boolean] [default: false]
      --updateOptional    If true, will update any dependent
                          "package.json#optionalDependencies" fields
                                                      [boolean] [default: false]
      --updatePeer        If true, will update any dependent
                          "package.json#peerDependencies" fields
                                                      [boolean] [default: false]
      --allowUncommitted  If true, will allow the version operation to continue
                          when there are uncommitted files in the repo at
                          version bump time. This is usefull if you have some
                          scripts that need to run after version bumps are
                          performed, but potentially before you issue a git
                          commit and subsequent npm publish operation.
                                                      [boolean] [default: false]
      --dryRun            If true, will print the changes that are expected to
                          happen at every step instead of actually writing the
                          changes                     [boolean] [default: false]
      --noChangelog       If true, will not write CHANGELOG.md updates for each
                          package that has changed    [boolean] [default: false]
      --noCommit          If true, will modify all required files but leave them
                          uncommitted after all operations have completed. This
                          will also prevent a git push from occurring
                                                      [boolean] [default: false]
      --noInstall         If true, will skip running "npm install" or your
                          package manager's equivalent install after applying
                          the bumps                   [boolean] [default: false]
      --noPush            If true, will not push changes and tags to origin
                                                      [boolean] [default: false]
      --rollupChangelog   If true, in addition to updating changelog files for
                          all packages that will be bumped, creates a "rollup"
                          CHANGELOG.md at the root of the repo that contains an
                          aggregate of changes        [boolean] [default: false]
      --saveExact         If true, saved dependencies will be configured with an
                          exact version rather than using npm's default semver
                          range operator              [boolean] [default: false]
  -y, --yes               If true, skips any confirmation prompts. Useful if you
                          need to automate this process in CI
                                                      [boolean] [default: false]
```

### `changed-files-since-branch`

```bash
lets-version changed-files-since-branch --help

Gets a list of all files that have changed in the current branch.

Options:
      --version  Show version number                                   [boolean]
      --help     Show help                                             [boolean]
      --cwd      The folder to use as root when running command. Defaults to
                 your session's CWD
      --json     If true, lists results as a JSON blob piped to your terminal
                                                      [boolean] [default: false]
  -b, --branch   Name of the branch to check against.
  -p, --package  One or more packages to check. You can specify multiple by
                 doing -p <name1> -p <name2> -p <name3>                  [array]
```

### `changed-packages-since-branch`

```bash
lets-version changed-packages-since-branch --help

Gets a list of all packages that have changed in the current branch.

Options:
      --version  Show version number                                   [boolean]
      --help     Show help                                             [boolean]
      --cwd      The folder to use as root when running command. Defaults to
                 your session's CWD
      --json     If true, lists results as a JSON blob piped to your terminal
                                                      [boolean] [default: false]
  -b, --branch   Name of the branch to check against.
  -p, --package  One or more packages to check. You can specify multiple by
                 doing -p <name1> -p <name2> -p <name3>                  [array]
      --byName   If true and the --json flag has not been set, reports the
                 changed packages by their package.json names, instead of by
                 their relative file paths            [boolean] [default: false]
```

---

## Node API

The Node API matches the CLI, and every CLI option is available as a property of the options object that each function accepts. The package is ESM-only, so import it from an ES module:

```javascript
import {
  applyRecommendedBumpsByPackage,
  getRecommendedBumpsByPackage,
} from '@better-builds/lets-version';

const { bumps } = await getRecommendedBumpsByPackage({ cwd: process.cwd() });
console.log(bumps);
```

A `require()` import and a `require` export condition are not provided. Every function that reads Git or the file system returns a promise.

### Options shared by several functions

- `cwd` - The repository root to operate in. Defaults to the application root.
- `names` - Restricts the operation to these package names. Defaults to every package.
- `noFetchAll` - Skips `git fetch origin`. Defaults to `false`.
- `noFetchTags` - Skips `git fetch origin --tags --force`. Defaults to `false`.
- `commitDateFormat` - The `--date` format passed to `git log`. Defaults to `iso-strict`.

### `listPackages(opts)`

Returns all detected packages for this repository.

### `getLastVersionTagsByPackageName(opts)`

Returns the latest Git tag of each package that a previous version bump created.

### `getChangedFilesSinceBump(opts)`

Returns the files that changed since each package's last version bump.

### `getChangedPackagesSinceBump(opts)`

Returns the packages that changed since their last version bump.

### `getChangedFilesSinceBranch(opts)`

Returns the files that changed since the current branch diverged. `opts.branch` defaults to `main`.

### `getChangedPackagesSinceBranch(opts)`

Returns the packages that changed since the current branch diverged. `opts.branch` defaults to `main`.

### `getConventionalCommitsByPackage(opts)`

Returns the Conventional Commits since each package's last version bump.

### `getRecommendedBumpsByPackage(opts)`

Reads the Git history since the last bump of each package and recommends a bump.

- Parameters
  - `opts?.releaseAs` - `auto`, `major`, `minor`, `patch`, `alpha`, `beta`, or an exact SemVer version. Defaults to `auto`.
  - `opts?.preid` - A prerelease identifier such as `rc`. When set, every bump is a prerelease bump.
  - `opts?.uniqify` - Appends the short Git commit hash to each new version. Defaults to `false`.
  - `opts?.saveExact` - Writes dependents without a range operator. Defaults to `false`.
  - `opts?.force` - Gives every selected package at least a patch bump. Defaults to `false`.
  - `opts?.updatePeer` - Updates dependent `peerDependencies` ranges. Defaults to `false`.
  - `opts?.updateOptional` - Updates dependent `optionalDependencies` ranges. Defaults to `false`.
- Returns `{ bumps, bumpsByPackageName, packages, conventional, updates }`. `packages` holds the proposed state of each bumped package and is a copy, so the objects you passed in are never changed.

### `getSynchronizedBumpsByPackage(opts, bumpTypeByPackageName, allPackages, tagsForPackagesMap)`

Computes the same result as `getRecommendedBumpsByPackage` from bump types that you supply, which is useful when you decide the bump types yourself.

### `applyRecommendedBumpsByPackage(opts)`

Recommends the bumps, writes them, and commits, tags and pushes the result. It accepts every option of `getRecommendedBumpsByPackage`, plus:

- `opts?.saveExact` - See above.
- `opts?.noInstall` - Skips the package manager install. Defaults to `false`.
- `opts?.noChangelog` - Skips the `CHANGELOG.md` updates. Defaults to `false`.
- `opts?.rollupChangelog` - Also writes an aggregated changelog at the repository root. Defaults to `false`.
- `opts?.noCommit` - Leaves the changes uncommitted, which also prevents a push. Defaults to `false`.
- `opts?.noPush` - Commits and tags without pushing. Defaults to `false`.
- `opts?.allowUncommitted` - Runs even when the repository has uncommitted changes. Defaults to `false`.
- `opts?.dryRun` - Prints the plan without writing anything. Defaults to `false`.
- `opts?.yes` - Skips the confirmation prompt. Defaults to `false`.
- `opts?.customConfig` - Uses this configuration instead of reading `letsVersion.config.mjs`.

The function throws when the install fails, after it has restored every file it wrote. It never calls `process.exit()`.

### `localDepGraph(cwd)`

Returns the repository-local dependency graph.

### Advanced configuration

Create a `letsVersion.config.mjs` file in the root of your repository to customize the changelogs. Use the `defineLetsVersionConfig(config)` function to get TypeScript types for the options. Every option is optional.

```javascript
import { defineLetsVersionConfig } from '@better-builds/lets-version';

export default defineLetsVersionConfig({
  changelog: {
    changeLogEntryFormatter(updates, allUpdates) {
      return ''; // Return a string to replace the entry, or null to omit it
    },

    changelogLineFormatter(conventional) {
      return ''; // Return a string to replace the line, or null to omit it
    },

    changeLogRollupFormatter(aggregatedUpdate) {
      return ''; // Return a string to replace the rollup changelog, or null to skip it
    },
  },
});
```

- `changeLogEntryFormatter(updates, allUpdates)` receives one `ChangelogUpdate` and every update of the run, and returns the text of the entry.
- `changelogLineFormatter(conventional)` receives one `GitConventional` commit and returns one changelog line.
- `changeLogRollupFormatter(aggregatedUpdate)` receives a `ChangelogAggregateUpdate` and returns the rollup changelog.

---

## Workspaces, catalogs and the `workspace:` protocol

lets-version reads the workspace configuration of the package manager it detects in your repository. It never runs the package manager to discover packages.

| Package manager | Workspace declaration                                                              | Catalogs                                                                                     |
| --------------- | ---------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| npm             | `workspaces` in the root `package.json`, as an array or as `{ "packages": [...] }` | Not supported                                                                                |
| pnpm            | `packages` in `pnpm-workspace.yaml`                                                | `catalog`, `catalog.entries` and `catalogs` in `pnpm-workspace.yaml`                         |
| Yarn            | `workspaces` in the root `package.json`                                            | `catalog` and `catalogs` in `.yarnrc.yml`                                                    |
| Bun             | `workspaces` in the root `package.json`                                            | `catalog` and `catalogs` in the root `package.json`, at the top level or inside `workspaces` |

The package manager is detected from the lockfile or the `packageManager` field of the repository root. lets-version never uses the package manager of a directory above the repository root.

When a bumped package is a dependency of another workspace package:

- A plain SemVer range in the dependent's `package.json` is updated, and its range operator is kept.
- A `workspace:` reference is left unchanged.
- A `catalog:` or `catalog:<name>` reference is left unchanged, and the catalog entry it resolves to is updated instead. A catalog entry that several packages share is updated once.
- A range that is not a single SemVer range, such as `>=1.0.0 <2.0.0`, `npm:`, `file:` or `link:`, stops the run with an error, because lets-version cannot rewrite it without changing its meaning.
- Root `overrides` are never rewritten.

---

## Migrating to 2.0.0

2.0.0 changes the package to ESM-only and corrects several long-standing behaviours.

### Breaking changes

- **ESM-only package.** Import the package from an ES module. `require()` no longer works.
- **Node.js 24.15 or newer.** Node.js 26 is supported as well.
- **Conventional Commits are parsed with `conventional-commits-parser` 7.** A breaking change is now recognised in every form the specification allows:
  - `feat(scope)!: subject` keeps its type and scope.
  - `BREAKING-CHANGE:` footers are breaking changes, like `BREAKING CHANGE:` footers.
  - A `BREAKING CHANGE` footer that follows body text is a breaking change.
  - GitHub, GitLab and Git merge commits are parsed from the Conventional Commit on the next line, instead of from the `Merge` line.
  - An empty commit message no longer aborts the run.
- **`--no-commit` implies `--no-push`.** The CLI used to warn about the combination and then push.
- **Negative flags accept kebab-case and camelCase.** `--no-commit` and `--noCommit` both work. `--no-commit` used to be ignored.
- **Unknown commands and unknown options exit with code 1.**
- **`get-conventional-since-bump` honours `--noFetchAll` and `--noFetchTags`.**
- **`releaseAs` is validated before anything is read or written.** A value that is not a preset or an exact SemVer version, such as `1`, stops the run.
- **A package whose `version` is not valid SemVer stops the run** before any file is written.
- **Workspace discovery reads the file system.** `pnpm list` is no longer run, so pnpm does not need to be installed to discover the packages of a pnpm workspace. A malformed `pnpm-workspace.yaml`, two workspace packages with the same name, and a workspace package outside the repository root are errors.
- **`catalog:` and `workspace:` references are preserved.** Earlier versions replaced them with plain SemVer ranges. Catalog entries are updated instead.
- **A dependent is bumped once.** A package that lists the same local dependency in several sections, or that several bumped packages depend on, is bumped from its original version instead of once per reference.
- **Dependency cycles no longer stop a run.**
- **`peerDependencies` and `optionalDependencies` only cause a dependent to be bumped** when `updatePeer` or `updateOptional` is enabled. Earlier versions bumped the dependent but left the range unchanged.
- **A monorepo root is only bumped when you select it by name.**
- **Changelogs.** A package that is bumped only because one of its dependencies was bumped receives one entry, "Version bump due to parent version bump", instead of two. A `changeLogEntryFormatter` that returns `null` omits the entry.
- **Written files use LF line endings** on every operating system, including `package.json` and `CHANGELOG.md`.
- **A failed install restores every file** that the run wrote, and then throws. Earlier versions called `process.exit(1)` after writing the new `package.json` files.
- **`apply-bumps` stages only the files it wrote** and the files that the install changed. `git add .` is no longer used, so your unrelated changes stay unstaged.
- **`apply-bumps` runs the install once** instead of twice.
- **Dry runs write nothing.** Earlier versions could still change the objects that a library caller passed in.
- **`GitConventional` no longer has the `references` and `revert` properties.** They were always `null`.
- **`getRecommendedBumpsByPackage` returns an `updates` property** that lists every dependency range and catalog entry it would change.
- **`--uniqify` keeps versions valid** when the short commit hash consists of digits only. Such a hash is prefixed with `sha`, for example `1.0.1-sha0123456`.
- **Dependency removal.** `fs-extra` is no longer a dependency.

### Unchanged

- The commit that `apply-bumps` creates, its `Version Bump` message, and the `<package name>@<version>` tags.
- `apply-bumps` passes `--no-verify` to its own `git commit` and `git push`, so your Git hooks do not run for the version bump. Enable `--no-commit` and commit yourself when you want them to run.

---

## Get started contributing

1. Install [mise](https://mise.jdx.io). It installs the Node.js and pnpm versions that `.tool-versions` pins.
2. Clone this repository.
3. Run `./repo-setup.sh`, which installs the dependencies with pnpm and enables the Git hooks.
4. Run every toolchain command through mise:

```bash
mise x -- pnpm run lint
mise x -- pnpm run typecheck
mise x -- pnpm run test
mise x -- pnpm run build
mise x -- pnpm run test:packed
```

`test:packed` packs the package, installs the tarball into a temporary directory, and checks that the library imports and the CLI runs.

Continuous integration runs the same checks on Ubuntu and Windows with Node.js 24 and 26.
