# CoffeeMaker DevOps: Roadmap and Future Milestones

_Last updated: 2026-11-26 (final submission due 2026-11-30)_

## Where we are

The end-to-end pipeline is complete and has been verified with a real release (v1.0.1).

- **CI:** ESLint (with security plugins) and Jest on self-hosted runners.
- **Security gates:** CodeQL (SAST), `npm audit` (SCA), and Trivy (image, Dockerfile and secret scan).
- **Build and publish:** SHA-tagged Docker images, pushed to Docker Hub only after Security passes (`workflow_run` gating). `latest` is only tagged from `main`.
- **Release automation:** the Cut Release workflow creates `release/X.Y.Z` from `dev` and bumps the version. The Release Tag workflow creates the annotated `vX.Y.Z` tag when a `release/*` PR merges into `main`. See [RELEASING.md](RELEASING.md).
- **Staging deploy:** Ansible on the staging VM, with health and API smoke tests.
- **Production:** manual Blue-Green release (`workflow_dispatch`, SHA and pipeline-result validation) with nginx switching and automatic rollback. `allow_rollback` permits a previously validated older `main` SHA.
- **Observability and performance:** Prometheus and Grafana for staging, and a k6 load test with thresholds. k6 is run separately and is not an enforcing step in the release workflow.

## Phase 2: Pipeline hardening (completed)

**Goal:** prove the existing pipeline is robust, without adding pipeline complexity or a database. The app stays in memory.

### Status by workstream

| Workstream | Status | Evidence |
|---|---|---|
| A. Grow the app minimally | **Not done, by choice.** The app was not extended (no `/version`, `/coffees/:id` or slow route). Fault demos use small, temporary changes to existing code instead. | n/a |
| B. Expand tests and add a coverage gate | **Partly done.** 10 tests pass with 100 % statement and line coverage (81.81 % branch). No `coverageThreshold` is set in `jest.config.js`, so a coverage drop does not fail CI. | [measurements.md](docs/testing/measurements.md) |
| C. Fault-injection demos | **Done** for every gate (see below). | docs/testing/ |
| D. Scalability demos | **Not done.** Second runner, Jest sharding, Docker layer caching and higher-VU k6 runs were not attempted. The measurements show long workflow durations that may be caused by contention on the shared runner, but the cause has not been confirmed. | [measurements.md](docs/testing/measurements.md) |
| E. Measure | **Done.** Workflow durations, coverage and k6 results are recorded. | [measurements.md](docs/testing/measurements.md) |

### Workstream C: fault-injection demos

| Demo | What it shows | Document |
|---|---|---|
| Failing unit test | CI blocks, then recovers | [ci-fault-demos.md](docs/testing/ci-fault-demos.md) |
| Lint violation | CI blocks at lint, tests skipped, then recovers | [ci-fault-demos.md](docs/testing/ci-fault-demos.md) |
| Vulnerable dependency, hardcoded secret, high-severity code pattern | Each Security gate blocks, then recovers | [security-fault-demos.md](docs/testing/security-fault-demos.md) |
| Unhealthy staging image | Ansible rejects it and staging stays healthy (direct Ansible test, not a GitHub Actions run) | [staging-abort-fault-demo.md](docs/testing/staging-abort-fault-demo.md) |
| Post-switch failure | Blue-Green automatic rollback restores the previous backend | [blue-green-rollback-demo.md](docs/testing/blue-green-rollback-demo.md) |
| Load past thresholds | k6 fails with exit code 99 | [k6-threshold-breach-demo.md](docs/testing/k6-threshold-breach-demo.md) |
| Release flow end to end (v1.0.1) | Cut Release, staging, tag, production deploy, rollback to an older SHA, restore | [release-flow-demo.md](docs/testing/release-flow-demo.md) |

### Guiding principles (kept)
- Features exist to exercise the pipeline, not to build an app.
- No new gates. Fault demos exercise the gates that already exist.
- Litmus test for any change: does it let us demonstrate something about the pipeline that we could not before? If not, do not add it.

---

## Remaining work before the November 30 submission

1. README links update: add the Cut Release row to the workflow table, and link the security and CI fault demos and the measurements doc.
2. Update `status_report.md` with the release flow, the fault demos and the measurements.
3. Release v1.0.2 (documentation-focused): Cut Release on `dev`, merge the release PR to `main`, verify the tag, and merge the sync PR back into `dev`. Production redeployment is optional.
4. Final video, recorded in separate clips (see below).
5. Final report.

### Final video plan (11 minutes)

| Time | Presenter | Section |
|---|---|---|
| 0:00-2:30 | Jagadeshwar | Introduction, pipeline diagram, code change, CI/CD release flow |
| 2:30-4:45 | Khaden | Security gates, security fault demos, Jest and ESLint fault injections |
| 4:45-6:00 | Tejas | Ansible staging deployment |
| 6:00-8:30 | Tejas | Blue-Green deployment and automatic rollback |
| 8:30-10:15 | Jagadeshwar | Prometheus, Grafana and k6 testing |
| 10:15-11:00 | Tejas | Conclusion and final verification |

Speaking time: Jagadeshwar 4:15, Khaden 2:15, Tejas 4:30.

---

## Known limitations (stated in the report)

- Orders are stored in memory, so the app is not a stateful production service.
- Prometheus and Grafana monitor staging, not the production Blue-Green deployment.
- Production deployment is manual, not an automatically enforced second-person approval.
- k6 is run separately and is not an enforcing release gate.
- Staging checks are health and API smoke tests, not browser-based end-to-end tests.
- All workflows use self-hosted runners. CI and Security share a runner, which can cause queueing during concurrent runs.

## Optional polish (only if time allows)

- Add a `/version` endpoint for deploy traceability.
- Bump `actions/checkout` and `actions/github-script` to clear the Node 20 deprecation warning.
- Fix stale `package.json` metadata (author and repository URL).
- Add retry logic to the Release Tag workflow's merged-PR lookup.
- Add a `coverageThreshold` in `jest.config.js`.

---

## Backlog: larger future objectives (not pursued)

Bigger directions set aside to avoid complicating the pipeline. Listed roughly by value and fit.

1. **Database and migrations.** Introduces state: migrations as a pipeline stage (expand and contract so Blue and Green can coexist), data-rollback asymmetry, Ansible Vault for DB credentials, `postgres_exporter` into Grafana, and backups and restore. Highest realism, highest cost.
2. **Progressive delivery with feature flags and canary.** A natural next step from Blue-Green: weighted nginx canary (5 % to 25 % to 100 %) driven by the metrics already collected, and flags to decouple deploy from release.
3. **Infrastructure as Code (Terraform).** Reproducible, disposable infrastructure, which addresses the fragility of a single hand-built VM.
4. **Observability depth.** Alertmanager (alert on target-down or SLO breach), distributed tracing (OpenTelemetry and Jaeger), log aggregation (Loki), and defined SLOs and error budgets.
5. **Supply-chain security.** SBOM (syft), image signing and provenance (cosign, sigstore, SLSA), and Dependabot or Renovate for automated dependency PRs.
6. **Second self-hosted runner.** Could reduce contention and queueing during concurrent CI and Security runs.

**Heavier, not near-term:** full Kubernetes (a big jump from a single VM) and GitOps with ArgoCD (which presupposes orchestration).
