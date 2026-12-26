# Publishing from CI

The package is versioned with Changesets and released from `v<version>` tags.
When a reviewed version PR merges to `main`, the version workflow tags the
commit that set the new version and starts
[`release.yml`](.github/workflows/release.yml) on that tag. The release builds
and tests that exact commit, then stages the tested package on npm with trusted
publishing. A maintainer reviews the staged package on npm and approves it with
2FA.

## The first release

npm can only set up trusted publishing for a package that is there already, so
0.1.0 is published by hand. `package.json` has that version and `CHANGELOG.md`
describes it, so there is no changeset for it.

**Leave the workflows "Update release PR" and "Release" disabled until the tag
is there.** While 0.1.0 is not on npm and has no tag, the first one tags the
commit that set the version, which is the oldest one of this repository, and
starts a release of that.

1. Publish from a clean clone of `main`, after the same checks as in the release
   workflow:

   ```sh
   git clone https://github.com/cloudexible-labs/convex-back-office && cd convex-back-office
   npm ci
   npx changeset status # should have no packages to be bumped
   grep -A 2 '^## 0.1.0$' CHANGELOG.md # should print the release notes
   npm run build
   npm run check
   npm run test:e2e
   git status --porcelain # should print nothing
   npm publish --access public
   ```

2. Tag that commit:

   ```sh
   gh api repos/cloudexible-labs/convex-back-office/git/refs -f ref=refs/tags/v0.1.0 -f sha=$(git rev-parse HEAD)
   ```

3. Register stage-only npm trusted publishing for `release.yml`:

   ```sh
   npm trust github convex-back-office --repo cloudexible-labs/convex-back-office --file release.yml --allow-stage-publish
   ```

4. Allow GitHub Actions to create pull requests, for the Changesets version PR.
5. Require the always-running `Test and lint` check on `main`. GitHub asks a
   maintainer to approve workflow runs on bot-created version PRs before that
   check can complete.
6. Enable the workflows:

   ```sh
   gh workflow enable release.yml -R cloudexible-labs/convex-back-office
   gh workflow enable version.yml -R cloudexible-labs/convex-back-office
   ```

From then on, every change that users notice comes with a changeset, and the
version PR turns those into the next entry of `CHANGELOG.md`.

## Releasing another commit

To release a commit other than the one CI tags, such as a prerelease from a
branch, tag it yourself:

```sh
gh api repos/cloudexible-labs/convex-back-office/git/refs -f ref=refs/tags/v1.2.3 -f sha=<commit>
```

The tag must match `package.json`'s version, and stable releases must be on
`main`. The first prerelease identifier selects the npm channel, such as
`alpha`.

## Recovery

The tag records intent to release; npm is the source of truth for what was
staged. If the workflow fails, check npm's staged packages first:

- Tagged, but Release didn't start: start it on the tag with
  `gh workflow run release.yml -R cloudexible-labs/convex-back-office --ref v1.2.3`.
- Not staged: rerun the failed jobs
  (`gh run rerun <run-id> -R cloudexible-labs/convex-back-office --failed`). A
  rerun uses the run's original commit and works for 30 days. To release a
  different commit, fix the source and move the tag:

  ```sh
  gh api -X PATCH repos/cloudexible-labs/convex-back-office/git/refs/tags/v1.2.3 -f sha=<commit> -F force=true
  ```

- Staged, but rejected in review: `npm stage reject <stage-id>` frees the
  version, so you can move the tag to a corrected commit. A published version
  cannot be reused; prepare a new version instead.
