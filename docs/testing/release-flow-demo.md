# Release Flow — End-to-End Verification (v1.0.1)

**Test date:** November 25, 2026
**Result:** Passed. Release v1.0.1 was cut, staged, tagged, deployed to production, rolled back to an older release, and restored.

## Objective

Verify the release workflow added in the release-trigger work:

- **Cut Release** creates `release/X.Y.Z` from `dev`, bumps `package.json`, and starts CI and Security on the new branch.
- A release branch push is built and deployed to **staging** (SHA-tagged image only, never `latest`).
- Merging the release PR into `main` creates the tag `vX.Y.Z` from the branch name.
- **Deploy Production** deploys a chosen `main` SHA, and with `allow_rollback` it accepts an older `main` commit that already passed all gates.

The flow is documented in [RELEASING.md](../../RELEASING.md).

## Flow Tested

| # | Step | Result | Run |
|---|---|---|---|
| 1 | Cut Release (`patch`) creates `release/1.0.1` from `dev` with a version bump commit | Passed | [Cut Release](https://github.com/jmuthuk_ncstate/csc519-devops-project/actions/runs/45687412656) |
| 2 | Release branch push: Security, then Docker Publish builds the SHA-tagged image and deploys to staging | Passed | [Docker Publish (release)](https://github.com/jmuthuk_ncstate/csc519-devops-project/actions/runs/45687933233) |
| 3 | Release PR #78 (`release/1.0.1` into `main`) merged; Release Tag created `v1.0.1` | Passed | [Release Tag](https://github.com/jmuthuk_ncstate/csc519-devops-project/actions/runs/45690961219) |
| 4 | Merge to `main`: Docker Publish builds the SHA and `latest` images and deploys to staging | Passed | [Docker Publish (main)](https://github.com/jmuthuk_ncstate/csc519-devops-project/actions/runs/45691415217) |
| 5 | Deploy Production with `03fd238` (the release merge commit) | Passed | [Deploy Production](https://github.com/jmuthuk_ncstate/csc519-devops-project/actions/runs/45692269299) |
| 6 | Rollback: Deploy Production with older SHA `8520505` and `allow_rollback` ticked | Passed | [Rollback run](https://github.com/jmuthuk_ncstate/csc519-devops-project/actions/runs/45693734917) |
| 7 | Restore: Deploy Production with `03fd238`, no rollback flag | Passed | [Restore run](https://github.com/jmuthuk_ncstate/csc519-devops-project/actions/runs/45694467744) |

Step 6 used the older commit `8520505305c0f4a809df1bdc51cebc9195b2fb9f`, whose Docker Publish run had already succeeded ([run](https://github.com/jmuthuk_ncstate/csc519-devops-project/actions/runs/45488926494)).

## Key Evidence

**Rollback accepted (step 6), from the "Validate requested release SHA" step:**

```text
Rollback to an older main commit approved: 8520505305c0f4a809df1bdc51cebc9195b2fb9f
Release SHA validated: 8520505305c0f4a809df1bdc51cebc9195b2fb9f
```

**Normal release (step 7).** The latest `main` commit needs no rollback permission:

```text
Release SHA validated: 03fd238f2adef8d6416e15d6378da7d778998798
```

**Production health after the restore:**

```json
{"status":"ok"}
```

**Independent VM verification after the restore (step 7).** Checked on the VM with `docker ps` and through nginx:

| Container | Image tag | Role |
|---|---|---|
| `coffeemaker-green` | `03fd238` | Live, serving production traffic |
| `coffeemaker-blue` | `8520505` | Idle standby, left on the previous release by the rollback run |
| `coffeemaker-staging` | `03fd238` | Staging |

- `/health` through nginx returned HTTP 200 with `{"status":"ok"}`.
- The response header `X-Backend-Server: 192.168.12.68:3000` shows the request was served by the green backend.

**Independent VM verification of the first v1.0.1 production deployment (step 5).** Checked directly on the VM, separately from the workflow's own health step:

- Nginx returned HTTP 200 with `{"status":"ok"}`.
- The `green` container was running the image tagged `03fd238` (the release merge commit).
- Both the `blue` and `green` containers were healthy.

**Tag:** `git tag -l "v*"` lists `v1.0.1`, created by the Release Tag workflow from the merged `release/1.0.1` branch.

## Failures During Setup (not expected, all fixed)

None of the runs in the table above failed. Getting there, three bugs in the new workflows caused failed runs. They were unplanned and were fixed through hotfix PRs into `main`, each followed by a `main` to `dev` sync.

| Failure | Cause | Fix | Failed run |
|---|---|---|---|
| Release Tag did not start | It used `runs-on: ubuntu-latest`, but GitHub-hosted runners are disabled for this repository | #66: run it on the self-hosted `coffeemaker-ci` runner and drop the `gh` CLI and `node` dependency | [Release Tag](https://github.com/jmuthuk_ncstate/csc519-devops-project/actions/runs/45069104651) |
| Cut Release failed in the `RELEASE_PAT` check: `SyntaxError: Identifier 'octokit' has already been declared` | `actions/github-script@v7` already defines `octokit`, `getOctokit` and `github` | #74: rename the locals | [Cut Release](https://github.com/jmuthuk_ncstate/csc519-devops-project/actions/runs/45648691634) |
| Cut Release failed in the `RELEASE_PAT` check: `Cannot find module '@actions/github'` | `github-script` is bundled and cannot `require` that module | #76: call the GitHub REST API with `fetch` instead | [Cut Release](https://github.com/jmuthuk_ncstate/csc519-devops-project/actions/runs/45684532856) |

The deliberate fault-injection demonstrations live in their own documents: [blue-green rollback](blue-green-rollback-demo.md), [staging abort](staging-abort-fault-demo.md) and [security gates](security-fault-demos.md).

## Limitations

- The app code in the rolled-back image (`8520505`) and the release image (`03fd238`) is the same, since the commits in between changed only workflows and the `package.json` version. The rollback therefore shows in the run logs and the deployed image tag, not in application behavior.
- The application has no `/version` endpoint, so the running release cannot be read from the app itself.
- Production health was checked with the workflow's own health step, which returned `{"status":"ok"}` after the restore.
- Branch protection on `release/**` was not exercised.
