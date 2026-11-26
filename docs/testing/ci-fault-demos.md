# CI Gate Fault-Injection Tests (Unit Test and Lint)

**GitHub Issue:** [#85](https://github.com/jmuthuk_ncstate/csc519-devops-project/issues/85)
**Workflow under test:** `.github/workflows/ci.yml` (`CI`, job `Lint & Test`)
**Runner:** self-hosted, `[self-hosted, coffeemaker-ci]`
**Test date:** November 26, 2026

## Objective

Verify that the CI gate blocks a known-bad change at the correct step, and that
the same gate returns to passing once the fault is removed.

The `Lint & Test` job runs two blocking steps in order: `npm run lint`
(ESLint with the `security` and `sonarjs` plugins) and `npm test` (Jest with
coverage). A gate that has only ever seen clean code cannot be told apart from a
gate that does nothing, so each step is shown failing on a deliberate fault and
recovering when the fault is reverted.

Each fault was injected on its own short-lived branch cut from `origin/dev`,
confirmed to fail locally first, and opened as a draft pull request into `dev`
so that `ci.yml` ran through its normal pull request trigger. The fault was then
reverted on the same branch so the recovery is recorded against the same gate.
Both pull requests were closed without merging. `dev` never contained either
fault.

## Test Configuration

| Fault | Branch | PR | Step exercised | Blocking rule |
|---|---|---|---|---|
| `/health` returns the wrong status | `fault/ci-failing-test-demo` | #86 | `Run tests with coverage` | Jest exits non-zero on any failing test |
| Undefined variable in `app.js` | `fault/ci-lint-violation` | #88 | `Lint (ESLint + security plugins)` | ESLint exits non-zero on any error-level rule (`no-undef`) |

Every branch carries exactly two commits: one that introduces the fault and one
that removes it.

## Results Summary

| Fault | Commit | Run | Conclusion |
|---|---|---|---|
| Test regression introduced | `a42667a` | [45896151090](https://github.com/jmuthuk_ncstate/csc519-devops-project/actions/runs/45896151090/job/140170429834) | failure |
| Test regression removed | `9f324cb` | [45896540069](https://github.com/jmuthuk_ncstate/csc519-devops-project/actions/runs/45896540069/job/140171715349) | success |
| Lint error introduced | `6fae51c` | [45897585750](https://github.com/jmuthuk_ncstate/csc519-devops-project/actions/runs/45897585750/job/140175205165) | failure |
| Lint error removed | `8dbf487` | [45898224977](https://github.com/jmuthuk_ncstate/csc519-devops-project/actions/runs/45898224977/job/140177321684) | success |

## Test 1: Failing Unit Test (Application Regression)

The `/health` handler in `app.js` was changed to return a different status
while the test was left untouched, so the test suite caught a real behavioural
regression rather than a test that had been edited to fail:

```diff
-  res.status(200).json({ status: 'ok' });
+  res.status(200).json({ status: 'degraded' });
```

Locally, `npx jest --coverage=false test/app.test.js` reported 1 failed and 5
passed before any push.

**Observed result:** the run failed at `Run tests with coverage`. The lint step
passed, because the change is syntactically valid.

```text
FAIL test/app.test.js
  ● Coffee Delivery Service API › GET /health › should return HTTP 200 with healthy status
    expected { status: 'degraded' } to deeply equal { status: 'ok' }
Test Suites: 1 failed, 1 passed, 2 total
Tests:       1 failed, 9 passed, 10 total
```

Reverting the line produced `Tests: 10 passed, 10 total` and a green run.

The lines `Failing: 1 CodeQL finding(s) at or above security-severity 7.0` that
appear in the same log are not a CodeQL failure. They are console output from
`test/codeql-gate.test.js`, which feeds synthetic findings to the CodeQL gate
script. That suite passed.

## Test 2: Lint Violation

An error-level reference to an undefined variable was appended to `app.js`:

```js
const demoValue = notDefinedAnywhere + 1;
module.exports.demoValue = demoValue;
```

Locally, `npx eslint app.js` reported `1 problem (1 error, 0 warnings)`.

**Observed result:** the run failed at `Lint (ESLint + security plugins)` and
the `Run tests with coverage` step was skipped, so a lint failure stops the job
before any test runs.

```text
app.js
  55:19  error  'notDefinedAnywhere' is not defined  no-undef
test/codeql-gate.test.js
  11:2  warning  Found mkdirSync from package "fs" with non literal argument at index 0      security/detect-non-literal-fs-filename
  40:2  warning  Found writeFileSync from package "fs" with non literal argument at index 0  security/detect-non-literal-fs-filename
✖ 3 problems (1 error, 2 warnings)
Error: Process completed with exit code 1.
```

Reverting the change gave `2 problems (0 errors, 2 warnings)`, exit code 0,
and `Tests: 10 passed, 10 total`.

## Observations

**Warnings do not block; errors do.** The two
`security/detect-non-literal-fs-filename` warnings were already present on `dev`
and appear in every green run. They are reported but never fail the build, while
the single `no-undef` error did. The gate's line sits at error level, which is
set by `.eslintrc`: `eslint:recommended` rules are errors, whereas
`no-unused-vars` and the whole `security` plugin are configured or defaulted to
warnings. A security finding raised only as a warning would therefore not stop
CI. The dedicated severity-enforcing gates in the `Security` workflow exist for
that reason (see [security-fault-demos.md](security-fault-demos.md)).

**Lint runs first and hides the test result.** A job stops at its first failing
step, so the lint run shows nothing about whether the tests would have passed.
Each gate is demonstrated separately here for that reason.

**The test gate depends on test coverage of the behaviour.** The regression was
caught only because `/health` has an assertion. A change to a route without a
test would pass this gate.

## Cleanup

Pull requests #86 and #88 were closed without merging. Each fault was reverted
on its own branch before it was closed, so the final commit on each is a clean
tree.

## Reproducing the Fault Tests

```bash
# Test 1: failing test
git checkout -b fault/ci-failing-test-demo origin/dev
# in app.js change { status: 'ok' } to { status: 'degraded' } in /health
npx jest --coverage=false test/app.test.js     # expect 1 failed
git commit -am "test: inject /health regression" && git push -u origin HEAD
gh pr create --base dev --draft --title "demo: failing unit test" --body "DO NOT MERGE"

# Test 2: lint violation
git checkout -b fault/ci-lint-violation origin/dev
# append: const demoValue = notDefinedAnywhere + 1;
npx eslint app.js                              # expect 1 error (no-undef)
git commit -am "test: inject no-undef lint error" && git push -u origin HEAD
gh pr create --base dev --draft --title "demo: lint error" --body "DO NOT MERGE"
```

Recover each by restoring `app.js` (`git restore --source=origin/dev app.js`),
committing, and pushing to the same branch. Close the pull request without
merging.

## Evidence

- Pull requests: #86 (failing test), #88 (lint violation)

| Test | Failed run (job) | Recovered run (job) |
|---|---|---|
| Failing unit test | [45896151090 / 140170429834](https://github.com/jmuthuk_ncstate/csc519-devops-project/actions/runs/45896151090/job/140170429834), [log](evidence/ci-faults/test-failed.log) | [45896540069 / 140171715349](https://github.com/jmuthuk_ncstate/csc519-devops-project/actions/runs/45896540069/job/140171715349), [log](evidence/ci-faults/test-recovered.log) |
| Lint violation | [45897585750 / 140175205165](https://github.com/jmuthuk_ncstate/csc519-devops-project/actions/runs/45897585750/job/140175205165), [log](evidence/ci-faults/lint-failed.log) | [45898224977 / 140177321684](https://github.com/jmuthuk_ncstate/csc519-devops-project/actions/runs/45898224977/job/140177321684), [log](evidence/ci-faults/lint-recovered.log) |

The failed logs are `gh run view --log-failed` output (failing steps only). The
recovered logs are the full job log. Full logs remain available at the run URLs
above, subject to GitHub's retention period. No screenshots were taken; the run
and job IDs identify each result.

## Limitations

These tests exercise the `CI` workflow through draft pull requests. They show
that the gate fails, not that a merge was mechanically prevented. Whether a
failing check blocks the merge button depends on the `dev` branch protection
rules requiring the `Lint & Test` check, which is configured in repository
settings and is not demonstrated by these runs.

Both faults were small and single step. They show that each gate fires and
recovers, not how it behaves on large or mixed changes.
