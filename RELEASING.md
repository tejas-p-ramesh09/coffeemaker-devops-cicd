# Releasing

Branches: `feature/*` -> `dev` (integration) -> `release/X.Y.Z` (release candidate) -> `main` (released) -> tag `vX.Y.Z`.

## Cut a release

**Automated:** in the Actions tab, run **Cut Release** and choose `patch`, `minor` or `major`. It works out the next version from the latest `vX.Y.Z` tag, creates `release/X.Y.Z` from `dev`, bumps `package.json` and pushes it. It needs the `RELEASE_PAT` repository secret (a fine-grained token with Contents: read and write; it expires, so renew it when it does). Then continue from step 3.

**Manual:**

1. From up-to-date `dev`: `git checkout -b release/1.1.0 origin/dev`
2. Bump `"version"` in `package.json` (e.g. `1.1.0`) and commit.
3. `git push -u origin release/1.1.0`. This triggers CI and Security. When Security passes, Docker Publish builds the image (tagged with the commit SHA only, never `latest`) and deploys it to **staging**.
4. Test the release candidate on staging. Fixes only (no new features): commit them to `release/1.1.0` through PRs targeting that branch.
5. Open a PR `release/1.1.0` -> `main` and merge it. Security + Docker Publish run on `main`, and the **Release Tag** workflow creates the tag `v1.1.0` from the branch name (skipped if the tag already exists).
6. Deploy to production manually: run **Deploy Production** with the SHA of the new `main` commit.
7. Merge `main` back into `dev` (PR `main` -> `dev`) so fixes made on the release branch are not lost, then delete `release/1.1.0`.

## Rollback

Run **Deploy Production** with the previous release's `main` SHA (find it with `git rev-list -n 1 v1.0.0`) and **tick `allow_rollback`**. Without that box, only the latest `main` commit is accepted. With it, an older SHA is accepted only if it is in `main`'s history, and the usual check still applies: that exact SHA must have passed Security, Docker Publish and staging. Images are immutable and SHA-tagged, so the old image is still in the registry.

Limits: the check looks at the 100 most recent Docker Publish runs and GitHub keeps run history for a limited time, so a very old SHA may fail verification. Re-run the publish for it first if that happens.

## Notes

- The tag comes from the branch name `release/X.Y.Z`, so the branch must use exactly three numbers. If `package.json` disagrees, the tag job fails and creates no tag.
- Tags are created only when the commit on `main` came from a `release/*` PR. Bump the version on the release branch only, never on `dev` or a feature branch. A `dev` -> `main` promotion creates no tag, even if it carries a version change.
