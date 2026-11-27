# Pipeline Measurements

**Data collected:** November 26, 2026
**Source:** the 300 most recent GitHub Actions runs (November 3 to November 26, 2026), exported with `gh run list --json`, plus the Jest output and k6 logs committed under `docs/testing/evidence/`.

## Method and caveats

- **Duration** is `updatedAt` minus `startedAt` for each run, taken from the run record. It is the wall-clock time of the whole workflow run, including time a job waited for a self-hosted runner. It is not the sum of step times.
- Only runs with conclusion `success` are included, so failed and cancelled runs (including the deliberate fault-injection runs) do not distort the figures.
- **14 successful runs longer than 30 minutes were excluded as outliers** (the longest was about 14.6 hours). They are `CI`, `Security` and one `Docker Publish` run, mostly on pull requests and pushes to `dev` and `main`. The record does not say why they took so long. The pattern fits a self-hosted runner that was offline or busy while the run waited, not a slow job, but that cause has not been confirmed.
- The **median** is the typical figure. The 90th percentile (p90) shows how often a run is held up.
- **To reproduce:** run `gh run list --limit 300 --json databaseId,workflowName,conclusion,event,headBranch,headSha,createdAt,startedAt,updatedAt,url`, keep runs with conclusion `success`, compute `updatedAt - startedAt` per run, drop runs over 30 minutes, and take the median and 90th percentile per workflow. Results will differ as new runs are added, because the export covers only the most recent 300 runs.
- Figures describe a small Node.js application on a single self-hosted runner. They are not a benchmark of the tools.

## Workflow durations (successful runs)

| Workflow | Runs | Median | p90 | Min | Max |
|---|---|---|---|---|---|
| CI (lint and test) | 101 | 24 s | 283 s | 11 s | 1,722 s |
| Security (CodeQL, audit, Trivy) | 124 | 161 s | 312 s | 34 s | 1,536 s |
| Docker Publish (build, push, deploy to staging) | 22 | 49 s | 112 s | 27 s | 188 s |
| Deploy to Production (manual, Blue-Green) | 6 | 45 s | 82 s | 27 s | 154 s |
| Release Tag | 5 | 127 s | 152 s | 7 s | 155 s |
| Cut Release | 1 | 13 s | 13 s | 13 s | 13 s |

By trigger:

| Workflow | Trigger | Runs | Median |
|---|---|---|---|
| CI | pull request | 70 | 28 s |
| CI | push | 31 | 23 s |
| Security | pull request | 67 | 163 s |
| Security | push | 50 | 161 s |
| Security | manual dispatch | 5 | 151 s |
| Security | weekly schedule | 2 | 162 s |
| Docker Publish | after Security (`workflow_run`) | 17 | 46 s |
| Docker Publish | push | 5 | 56 s |

## What the numbers show

- **CI is fast and Security dominates.** A typical CI run takes about 24 s, and a typical Security run takes about 2 min 41 s. Security is the slowest required check, so it sets how long a pull request waits for green checks.
- **The p90 values are far above the medians** (CI 283 s against 24 s). A possible explanation is queueing on one shared self-hosted runner, with several runs for the same push competing for it, rather than slower jobs. This was not confirmed (see the method notes above). A second runner is the obvious scalability change and is listed as a possible improvement, not something this project implemented.
- **Shipping a release image to staging takes under a minute** in a normal case (Docker Publish, median 49 s). A production deployment takes about 45 s.
- **Release Tag has a wide range** (7 s to 155 s). The sample is only five runs and the per-step timings were not checked, so the cause of the spread is not established.
- **Cut Release took 13 s** on its one successful run (the two failures were fixed before the final verification).

## Test suite and coverage

From the `Run tests with coverage` step of the recovered CI run ([45896540069](https://github.com/jmuthuk_ncstate/csc519-devops-project/actions/runs/45896540069/job/140171715349), see [log](evidence/ci-faults/test-recovered.log)):

| Measure | Result |
|---|---|
| Tests | 10 passed, 10 total (2 suites) |
| Jest run time | 0.711 s |
| Statements | 100 % |
| Branches | 81.81 % |
| Functions | 100 % |
| Lines | 100 % |

Coverage is collected on every run (`collectCoverage: true`), but there is no `coverageThreshold` in `jest.config.js`, so a drop in coverage would not fail CI. High line coverage also does not show the tests are good, only that the lines execute.

## Load test (k6)

From the two runs documented in [k6-threshold-breach-demo.md](k6-threshold-breach-demo.md), run on the VM against staging at `localhost:3000` with 10 virtual users:

| Measure | Baseline (1 min hold) | Breach run (15 s hold, p95 limit 1 ms) |
|---|---|---|
| Requests | 1,830 (15.2 per second) | 936 (12.4 per second) |
| Average response time | 2.13 ms | 1.97 ms |
| p(90) response time | 2.55 ms | 2.32 ms |
| p(95) response time | 2.78 ms | 2.56 ms |
| Failed requests | 0.00 % | 0.00 % |
| Checks passed | 3,660 of 3,660 | 1,872 of 1,872 |
| k6 exit code | 0 | 99 (threshold crossed) |

Response times of a few milliseconds reflect an in-memory app on the same host as the load generator, without external network latency (the traffic still uses the local network stack). They are not representative of real traffic. The breach run used a deliberately impossible 1 ms limit to demonstrate the gate, so its p(95) of 2.56 ms is not a regression.

## Limitations

- Durations include runner wait time and were not measured per step.
- The sample covers three weeks of development activity, in which the workflows themselves changed, so earlier runs may not match the current configuration.
- The excluded long runs mean the tables describe typical behaviour and understate worst case delays.
- The production deployment and Release Tag sample sizes are small (6 and 5 runs).
