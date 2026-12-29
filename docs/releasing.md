# Releasing

Release numbers come from the commit messages, through [semantic-release](https://semantic-release.org) (`.releaserc.json`). Nobody edits a version by hand.

| Branch | Workflow | Result |
|---|---|---|
| `develop` | `release-dev.yml`, on every push | Prerelease `vX.Y.Z-dev.N` with `LearnAble-Dev-…-portable.exe` against the dev backend |
| `main` | `release.yml`, on every push | Release `vX.Y.Z` with `LearnAble-…-portable.exe` against production |

## Cut a release

1. Preview the number from an up-to-date `develop`: `git fetch --tags`, then `npm run release:preview`. With nothing releasable since the last release it still prints a patch bump, which only numbers dev builds.
2. Open a pull request from `develop` to `main` and merge it with **Create a merge commit**. A squash merge hides the commit types behind one title.
3. The `release` workflow runs `npm run check`, picks the version, builds the exe, then pushes the tag and publishes the GitHub release with its notes. If the checks or the build fail, nothing is tagged or published.

To preview on GitHub, run the `release` workflow by hand on `main` with `dry_run` on.

## Which number comes next

| Commits since the last release | Change |
|---|---|
| `feat!: …`, or a `BREAKING CHANGE:` footer | Major: 1.2.3 → 2.0.0 |
| `feat: …` | Minor: 1.2.3 → 1.3.0 |
| `fix: …`, `perf: …`, `revert: …` | Patch: 1.2.3 → 1.2.4 |
| Only `chore`, `docs`, `test`, `refactor`, `style`, `ci`, `build` | No release |

The largest change wins. The first stable release is 1.0.0.

Dev builds use the number of the release they lead to, plus the workflow's run number, so `1.3.0-dev.12` comes before `1.3.0`.

## Good to know

- `version` in `package.json` stays as it is in git. Both workflows write the release number into it just before building, so the exe's file name, Windows properties and app version all match the tag.
- There is no `CHANGELOG.md`; the notes are on the GitHub release.
- No merge back from `main` to `develop` is needed after a release.
- The exe is not code-signed, so Windows SmartScreen may warn.
- Diagram previews are off in releases unless the repository secret `PROD_PLANTUML_URL` is set.
- semantic-release stays on version 25 while CI uses Node 22; version 26 needs Node 26.
