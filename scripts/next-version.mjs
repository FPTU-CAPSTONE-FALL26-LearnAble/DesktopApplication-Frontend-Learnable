// Prints the next stable version, from the commits since the last stable release.
// Uses the same rules as semantic-release (.releaserc.json), so a dev build is numbered after the release it leads to.
// It compares with the newest stable tag in the whole repo: release tags sit on main and are not in develop's history.
// Usage: node scripts/next-version.mjs   (needs full history and tags)
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { analyzeCommits } from '@semantic-release/commit-analyzer';
import semver from 'semver';

const git = (...args) => execFileSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
const { preset } = JSON.parse(fs.readFileSync(new URL('../.releaserc.json', import.meta.url), 'utf8'));

// Same as semantic-release's own first release number.
const FIRST_RELEASE = '1.0.0';

const last = git('tag', '--list', 'v*')
  .split('\n')
  .map((tag) => tag.trim())
  .filter((tag) => semver.valid(tag) && !semver.prerelease(tag))
  .sort(semver.rcompare)[0];

if (!last) {
  console.log(FIRST_RELEASE);
} else {
  const commits = git('log', '-z', '--format=%H%n%B', `${last}..HEAD`)
    .split('\0')
    .filter(Boolean)
    .map((entry) => {
      const end = entry.indexOf('\n');
      return { hash: entry.slice(0, end), message: entry.slice(end + 1).trim() };
    });
  const type = await analyzeCommits({ preset }, { commits, cwd: process.cwd(), logger: { log() {} } });
  // Nothing releasable yet: still number the dev build above the last release.
  console.log(semver.inc(last, type ?? 'patch'));
}
