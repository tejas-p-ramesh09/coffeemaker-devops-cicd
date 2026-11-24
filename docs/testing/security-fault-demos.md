# Security Gate Fault-Injection Tests

**GitHub Issue:** #68
**Workflow under test:** `.github/workflows/security.yml` (`Security`)
**Runner:** self-hosted, `[self-hosted, coffeemaker-ci]`
**Test date:** November 23, 2026

## Objective

Verify that each security gate actually blocks a known-bad change, and that the
same gate returns to passing once the fault is removed.

A gate that has only ever seen clean code is indistinguishable from a gate that
does nothing. These tests supply the negative case for the three enforcement
points described in [docs/security-gates.md](../security-gates.md): dependency
auditing, secret scanning, and static analysis.

Each fault was injected on its own short-lived branch, confirmed to fail
locally before any CI run, and reverted on the same branch so the recovery is
recorded against the same gate. No fault branch was ever merged, no real
credential was used, and nothing was pushed to `main` or a `release/*` branch.

## Test Configuration

| Fault | Branch | Job exercised | Blocking rule |
|---|---|---|---|
| Vulnerable production dependency | `test/68-vulnerable-dependency` | Dependency Audit (SCA) | `npm audit --omit=dev --audit-level=high` |
| Hardcoded credential | `test/68-synthetic-secret` | Container & Secret Scan | `trivy fs --scanners secret --exit-code 1` |
| High-severity code pattern | `test/68-codeql` | CodeQL (SAST) | `check-codeql-sarif.js`, `security-severity >= 7.0` |

Every branch carries exactly two commits: one that introduces the fault and one
that removes it. Runs were started with `gh workflow run Security --ref <branch>`,
because `security.yml` triggers automatically only on pull requests and on
pushes to `dev`, `main`, and `release/*` — a bare feature branch gets no run of
its own.

Scanner versions were those pinned by the workflow: Trivy 0.76.1 and CodeQL
Action 3.39.4.

## Results Summary

| Fault | Commit | Run | Conclusion |
|---|---|---|---|
| Vulnerable dependency introduced | `1a4ef7e` | [45220395275](https://github.com/jmuthuk_ncstate/csc519-devops-project/actions/runs/45220395275) | failure |
| Vulnerable dependency removed | `efd626c` | [45221354396](https://github.com/jmuthuk_ncstate/csc519-devops-project/actions/runs/45221354396) | success |
| Credential introduced | `034456d` | [45224940919](https://github.com/jmuthuk_ncstate/csc519-devops-project/actions/runs/45224940919) | failure |
| Credential removed | `dd70cad` | [45225549663](https://github.com/jmuthuk_ncstate/csc519-devops-project/actions/runs/45225549663) | success |
| Command injection introduced | `9b2c7d8` | [45226231201](https://github.com/jmuthuk_ncstate/csc519-devops-project/actions/runs/45226231201) | failure |
| Command injection removed | `f4c5f54` | [45226950072](https://github.com/jmuthuk_ncstate/csc519-devops-project/actions/runs/45226950072) | success |

## Test 1 — Vulnerable Production Dependency

`axios@0.21.0` was pinned as a production dependency. It carries advisories that
`npm audit` rates `high`, so it should fail the production audit step while the
baseline `dev` tree passes it cleanly.

**Observed result:** the run failed, and it failed in two independent jobs.

`Dependency Audit (SCA)` stopped at `Audit production dependencies (blocking on
high/critical)`:

```text
axios  <=0.32.0
Severity: high
...
1 high severity vulnerability
##[error]Process completed with exit code 1.
```

The step enumerated 25 distinct GHSA advisories for the pinned version.

`Container & Secret Scan` independently stopped at `Scan image for
vulnerabilities (blocking on fixable high/critical)`, because `npm ci --omit=dev`
installs the same dependency into the runtime image:

```text
│ axios (package.json) │ CVE-2021-3749  │ HIGH     │ fixed  │ 0.21.0            │ 0.21.2         │ nodejs-axios: Regular expression denial of service in trim   │
```

Trivy reported 12 distinct CVEs against the installed package, all with a fixed
version available and therefore not suppressed by `--ignore-unfixed`.

`CodeQL (SAST)` passed, which is the correct outcome: a vulnerable dependency is
not a code-pattern finding.

**Recovery:** `npm uninstall axios` restored the baseline. The audit step
reported `found 0 vulnerabilities` and the image scan returned no findings.

![Run 45220395275, showing Dependency Audit (SCA) and Container & Secret Scan both failing while CodeQL (SAST) passes](evidence/issue-68/vulnerable-dependency-failed.png)

![Run 45221354396, showing all three jobs passing once the dependency is removed](evidence/issue-68/vulnerable-dependency-recovered.png)

**Result:** Expected failure detected, and recovery confirmed.

## Test 2 — Hardcoded Credential

A file named `deploy-token.txt` containing a synthetic GitHub personal access
token was committed at the repository root. The token was generated from
`/dev/urandom` and was never a valid credential. The content was:

```text
# FAULT FIXTURE (#68) - synthetic credential, never valid. Never merged.
GITHUB_TOKEN=ghp_****************************************
```

Root placement was deliberate. `.dockerignore` excludes `docs`, `test`, and
`.github` from the build context, so a fixture in any of those directories would
reach the repository scan but never the image. Only a file at the root is seen
by both.

**Observed result:** the run failed at `Scan repository for hardcoded secrets`:

```text
deploy-token.txt (secrets)
==========================
Total: 1 (UNKNOWN: 0, LOW: 0, MEDIUM: 0, HIGH: 0, CRITICAL: 1)

CRITICAL: GitHub (github-pat)
GitHub Personal Access Token
 deploy-token.txt:2 (offset: 86 bytes)
##[error]Process completed with exit code 1.
```

Trivy masks the matched value in its own output, so neither the run log nor this
report discloses the token.

Because that step precedes `Scan image layers for hardcoded secrets`, the job
short-circuited and the image-layer scan never executed. To confirm the second
layer independently, the same image was built and scanned locally:

```text
/app/deploy-token.txt (secrets)
===============================
Total: 1 (UNKNOWN: 0, LOW: 0, MEDIUM: 0, HIGH: 0, CRITICAL: 1)

CRITICAL: GitHub (github-pat)
 /app/deploy-token.txt:2 (offset: 86 bytes) (added by 'COPY --chown=node:node . . # buildkit')
```

Trivy attributed the finding to the specific image layer that introduced it, so
the credential would have been caught even if the repository scan had been
bypassed.

**Recovery:** removing the file returned both the repository scan and the
image-layer scan to clean.

![Run 45224940919, showing Container & Secret Scan failing at the repository secret scan with the remaining steps skipped](evidence/issue-68/synthetic-secret-failed.png)

![Run 45225549663, showing all three jobs passing once the file is removed](evidence/issue-68/synthetic-secret-recovered.png)

**Result:** Expected failure detected, and recovery confirmed.

## Test 3 — High-Severity Code Pattern

A route was added to `app.js` that passes a query parameter directly into
`child_process.exec`:

```js
const { exec } = require('child_process');

app.get('/admin/ping', (req, res) => {
	exec(`ping -c 1 ${req.query.host}`, (err, stdout) => {
		res.type('text/plain').send(stdout);
	});
});
```

**Observed result:** the run failed at `Enforce CodeQL severity threshold`, the
repository-local gate that compensates for GitHub Advanced Security being
unavailable on this private repository:

```text
## CodeQL results

Threshold: fail on security-severity >= 7.0

Total findings: 2 (critical: 1, high: 1, medium: 0, low: 0, unrated: 0)

### 2 finding(s) at or above the threshold

- `js/command-line-injection` (9.8) at app.js:58
  - This command line depends on a [user-provided value](1).
- `js/missing-rate-limiting` (7.5) at app.js:57
  - This route handler performs [a system command](1), but is not rate-limited.

Failing: 2 CodeQL finding(s) at or above security-severity 7.0.
##[error]Process completed with exit code 1.
```

CodeQL found a second issue that was not deliberately planted:
`js/missing-rate-limiting` at 7.5, because the handler runs a system command
without rate limiting. Both findings cleared the 7.0 threshold, so the gate
reported two blocking findings rather than one.

**Recovery:** restoring `app.js` from `dev` returned the gate to
`Total findings: 0`.

![Run 45226231201, showing CodeQL (SAST) failing at Enforce CodeQL severity threshold](evidence/issue-68/codeql-failed.png)

![Run 45226950072, showing all three jobs passing once the route is removed](evidence/issue-68/codeql-recovered.png)

**Result:** Expected failure detected, and recovery confirmed.

## Observations

**The gates are not redundant with linting.** ESLint parses the same injected
route and reports it only as a warning:

```text
  58:2  warning  Found child_process.exec() with non Literal first argument  security/detect-child-process
```

With zero errors, `eslint` exits `0`, so `Lint & Test` would have passed the
same code that CodeQL rated 9.8 and blocked. The linter saw the problem and did
not stop it. This is the clearest argument in these tests for keeping a separate
severity-enforcing gate rather than relying on lint rules.

**Two of the three faults were caught by more than one scanner.** The vulnerable
dependency failed both the source-level audit and the image-level vulnerability
scan. The credential was detected by the repository scan and, when verified
separately, by the image-layer scan as well. Agreement between independent
scanners on the same artifact is itself evidence the configuration is sound.

**Failure ordering hides later gates.** A job stops at its first failing step, so
the recorded logs show only the earliest gate to fire. Demonstrating a later gate
in the same job requires either removing the earlier fault or reproducing the
step locally, as was done in Test 2.

## Cleanup

Each fault was reverted on its own branch before the branch was deleted, so the
final commit on every branch is a clean tree. The three `test/68-*` branches were
deleted from the remote after evidence capture, and none was merged. `dev` never
contained any fault commit.

## Reproducing the Fault Tests

The fault content is reproduced in the sections above rather than committed as
files under `docs/testing/fixtures/`, which is the pattern the deployment tests
use. This is deliberate: these particular fixtures would trip the very gates they
exist to demonstrate. A committed token file is read by `trivy fs`, which scans
every text file in the repository regardless of `.dockerignore`, and a committed
`.js` fixture is analyzed by CodeQL, whose configuration only excludes
`node_modules` and `coverage`. Either would turn every subsequent run of the
`Security` workflow red.

To repeat a test, branch from `dev` and apply the fault:

```bash
# Test 1
npm install --save-exact axios@0.21.0

# Test 2 - generate a fresh synthetic token; do not reuse a real one
printf 'GITHUB_TOKEN=ghp_%s\n' \
  "$(head -c 200 /dev/urandom | base64 | tr -dc 'A-Za-z0-9' | head -c 36)" \
  > deploy-token.txt

# Test 3 - append the route shown in Test 3 to app.js
```

Confirm the fault fails locally before pushing:

```bash
npm audit --omit=dev --audit-level=high

docker run --rm -v "$PWD:/work:ro" aquasec/trivy:0.76.1 \
  fs /work --scanners secret --skip-dirs /work/node_modules --exit-code 1
```

Then dispatch the workflow and capture both runs:

```bash
gh workflow run Security --ref <branch>
gh run view <run-id> --log > <name>.log
gh run view <run-id> --json url,conclusion --jq '"\(.conclusion)  \(.url)"'
```

Use the run ID printed by `gh workflow run`. Resolving it with
`gh run list --limit 1` immediately afterwards can return the previous run,
because the new one takes a few seconds to appear in the API.

Allow each run to finish before pushing the fix. `security.yml` sets
`cancel-in-progress: true` on a concurrency group keyed to the ref, so a second
dispatch on the same branch cancels the first and destroys the evidence.

## Evidence

- [Issue #68](https://github.com/jmuthuk_ncstate/csc519-devops-project/issues/68)

| Test | Failed run | Recovered run |
|---|---|---|
| Vulnerable dependency | [log](evidence/issue-68/vulnerable-dependency-failed.log), [screenshot](evidence/issue-68/vulnerable-dependency-failed.png) | [log](evidence/issue-68/vulnerable-dependency-recovered.log), [screenshot](evidence/issue-68/vulnerable-dependency-recovered.png) |
| Hardcoded credential | [log](evidence/issue-68/synthetic-secret-failed.log), [screenshot](evidence/issue-68/synthetic-secret-failed.png) | [log](evidence/issue-68/synthetic-secret-recovered.log), [screenshot](evidence/issue-68/synthetic-secret-recovered.png) |
| Command injection | [log](evidence/issue-68/codeql-failed.log), [screenshot](evidence/issue-68/codeql-failed.png) | [log](evidence/issue-68/codeql-recovered.log), [screenshot](evidence/issue-68/codeql-recovered.png) |

The committed logs are extracts covering the steps that decided each run. Full
logs remain available at the run URLs in the results table above, subject to
GitHub's retention period. The screenshots are `gh run watch` output captured as
each run completed, downscaled and colour-reduced for size.

## Limitations

These tests exercise the `Security` workflow in isolation on feature branches.
They do not demonstrate a blocked merge end to end, because `docker-publish.yml`
is gated on `Security` succeeding on `main` or `release/*` only, so no downstream
job is reachable from a `test/*` branch. The evidence is that the gate fails, not
that a pull request was mechanically prevented from merging.

Scan reports are normally uploaded as workflow artifacts, but the account-level
artifact storage quota is exhausted, so the upload steps reported
`Failed to CreateArtifact: Artifact storage quota has been hit`. Those steps are
marked `continue-on-error: true` and did not affect any conclusion; it does mean
the JSON scan reports are not retrievable for these runs and the step logs are
the primary record.

Test 2 required `git commit --no-verify`. The workstation used for these tests
carries a centrally managed global `pre-commit` hook that runs gitleaks, which
independently detected the token as `github-pat` and refused the commit. That
hook is local developer tooling, not a control this pipeline provides, and it
should not be counted as a project gate. It is noted here so that a teammate
reproducing Test 2 on a machine without that hook is not surprised when the
bypass turns out to be unnecessary.

An initial attempt at Test 2 produced two passing runs rather than a failure,
because the blocked commit meant the pushed branch contained no fault at all.
The runs were genuine but scanned a clean tree. Confirming that a fault commit
exists, with `git show --stat HEAD`, before dispatching a run is worth the extra
step.
