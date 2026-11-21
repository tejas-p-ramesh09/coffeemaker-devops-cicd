# Releasing

Branches: `feature/*` -> `dev` (integration) -> `release/X.Y.Z` (release candidate) -> `main` (released) -> tag `vX.Y.Z`.

## Cut a release

1. From up-to-date `dev`: `git checkout -b release/1.1.0 origin/dev`
2. Bump `"version"` in `package.json` (e.g. `1.1.0`) and commit.
3. `git push -u origin release/1.1.0`. This triggers CI and Security. When Security passes, Docker Publish builds the image (tagged with the commit SHA only, never `latest`) and deploys it to **staging**.
4. Test the release candidate on staging. Fixes only (no new features): commit them to `release/1.1.0` through PRs targeting that branch.
5. Open a PR `release/1.1.0` -> `main` and merge it. Security + Docker Publish run on `main`, and the **Release Tag** workflow creates the tag `v1.1.0` from `package.json` (skipped if the tag already exists).
6. Deploy to production manually: run **Deploy Production** with the SHA of the new `main` commit.
7. Merge `main` back into `dev` (PR `main` -> `dev`) so fixes made on the release branch are not lost, then delete `release/1.1.0`.

## Rollback

Production is rolled back by running **Deploy Production** with the previous release's `main` SHA (find it with `git rev-list -n 1 v1.0.0`). Images are immutable and SHA-tagged, so the old image is still in the registry.

## Notes

- The tag is derived from `package.json`: forgetting the bump in step 2 means no new tag.
- A normal `dev` -> `main` promotion with no version bump creates no tag.
