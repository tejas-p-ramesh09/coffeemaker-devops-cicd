# Security Gates

This document describes the automated security checks in our pipeline and, most
importantly, the exact severity thresholds that block a merge. The goal is that
nobody is surprised by a red build: if a check fails, the policy below explains
why and what the options are.

The checks live in [`.github/workflows/security.yml`](../.github/workflows/security.yml)
and run as a workflow named **Security**.

## What runs, and when

| Gate | Tool | Layer it protects |
| --- | --- | --- |
| CodeQL (SAST) | `github/codeql-action` | Our own JavaScript source |
| Dependency Audit (SCA) | `npm audit` | Packages we pull from the npm registry |
| Container & Secret Scan | Trivy | The image we publish and deploy, plus the repo itself |

All three jobs are triggered by:

- pull requests targeting `dev` or `main`
- pushes to `dev` or `main`
- a weekly schedule, Mondays at 06:00 UTC
- manual dispatch from the Actions tab

The weekly run matters as much as the PR run. Most of what these tools find is
newly disclosed CVEs in code we have not touched, and without a schedule we
would only discover them the next time somebody happened to open a PR.

## Severity thresholds

"Blocking" means the job exits non-zero and, once branch protection requires the
Security workflow, the PR cannot be merged. "Advisory" means the finding is
printed in the logs and kept as an artifact, but does not fail the build.

### CodeQL

| Condition | Result |
| --- | --- |
| Finding with `security-severity` >= 7.0 (high or critical) | **Blocking** |
| Finding with `security-severity` < 7.0 (medium or low) | Advisory |
| Finding with no severity rating (code quality queries) | Advisory |

We run the `security-extended` query suite, which is broader than the default
set, and then gate only on high and critical. Running extended queries while
gating narrowly gives us visibility into the medium findings without those
findings blocking day-to-day work.

GitHub Advanced Security is not enabled on this private repository, so CodeQL
results cannot be uploaded to the Security tab and GitHub cannot enforce the
gate for us. The workflow writes SARIF to disk and
[`.github/scripts/check-codeql-sarif.js`](../.github/scripts/check-codeql-sarif.js)
applies the threshold. The threshold is overridable with the
`CODEQL_FAIL_THRESHOLD` environment variable if we ever need to tighten it.

Two things about this job are easy to break, so they are worth knowing:

- The workflow must grant `actions: read`. `github/codeql-action` reads its own
  workflow run, and narrowing `permissions` to just `contents: read` makes the
  analyze step fail with `Resource not accessible by integration`.
- The threshold step runs with `if: always()`. If analysis fails for an
  infrastructure reason, the gate must still run and find no SARIF, which fails
  the job. The alternative is worse: the step gets skipped and the job reports
  a green security check that never actually evaluated anything.

### Dependency audit

| Condition | Result |
| --- | --- |
| High or critical in production dependencies (`npm audit --omit=dev`) | **Blocking** |
| Critical in any dependency, including dev | **Blocking** |
| High or below in dev-only dependencies | Advisory |

The split exists because dev dependencies do not ship. Our runtime image is
built with `npm ci --omit=dev`, so a vulnerability in ESLint or Jest is not
reachable by an attacker hitting the deployed service, and holding merges for it
would mean a permanently red pipeline. It is still a real risk to the build
machine, which is why anything critical blocks regardless of where it lives.

As of this writing production dependencies report zero vulnerabilities at any
severity, and the dev tree reports 25 moderate and 4 low.

### Container and secret scan

| Condition | Result |
| --- | --- |
| Hardcoded secret detected anywhere in the repository | **Blocking** |
| Hardcoded secret detected in an image layer | **Blocking** |
| High or critical Dockerfile misconfiguration | **Blocking** |
| High or critical image vulnerability **with a fix available** | **Blocking** |
| High or critical image vulnerability with no fix available | Advisory |
| Medium or below, any category | Advisory |

Trivy runs with `--ignore-unfixed` for the vulnerability scan. An unfixed CVE in
a Debian base package is not something we can act on in a PR, so blocking on it
would just teach everyone to ignore the gate. Fixable CVEs are actionable: they
mean rebuilding on a newer base image or bumping a package.

Secrets block at any severity. There is no acceptable amount of credentials in
a Git repository or a container layer.

Trivy is pinned to `aquasec/trivy:0.76.1` so a new upstream release cannot
change gate behaviour without a reviewed PR. It runs against an image exported
with `docker save` rather than against the live daemon, so the Docker socket is
never mounted into the scanner.

## Dockerfile change that came with this gate

Enabling the fixable-high threshold initially failed with 10 high-severity
findings. All 10 were in `/usr/local/lib/node_modules/npm` — the copy of npm
bundled into the `node:22-bookworm-slim` base image — and none were in our
application's `node_modules`.

Rather than suppress them, the `Dockerfile` now deletes npm, npx, and npm's
`node_modules` after `npm ci` has run. The container starts with
`node server.js` and never needs a package manager at runtime, so this both
clears the findings and removes an attack tool from the running container. The
image was re-verified afterwards: health check passing, `/coffees`, `/order`,
and `/orders` all responding, still running as the non-root `node` user.

## Reproducing the gates locally

Before opening a PR you can run everything the pipeline runs:

```bash
# SCA
npm audit --omit=dev --audit-level=high
npm audit --audit-level=critical

# Secret scan of the working tree
docker run --rm -v "$PWD:/work:ro" aquasec/trivy:0.76.1 \
  fs /work --scanners secret --exit-code 1

# Dockerfile misconfiguration
docker run --rm -v "$PWD:/work:ro" aquasec/trivy:0.76.1 \
  config /work --severity HIGH,CRITICAL --exit-code 1

# Image vulnerabilities
docker build -t coffeemaker:scan .
docker save -o /tmp/coffeemaker-scan.tar coffeemaker:scan
docker run --rm -v /tmp:/scan aquasec/trivy:0.76.1 \
  image --input /scan/coffeemaker-scan.tar \
  --scanners vuln --ignore-unfixed --severity HIGH,CRITICAL --exit-code 1
```

CodeQL is impractical to run locally because of the size of the query bundle;
rely on the PR run for that one.

## Verifying the CodeQL gate

Because GitHub is not enforcing the CodeQL threshold for us, the script that
does enforce it is itself covered by tests in
[`test/codeql-gate.test.js`](../test/codeql-gate.test.js). They run as part of
`npm test`, so the CI job already gates on them.

Each test writes a SARIF fixture shaped like real CodeQL output — rules on
`tool.driver.rules` carrying `security-severity`, results referencing them by
`ruleId` — then runs the gate as a subprocess and asserts on its exit code.

| Case | Expected | Why it matters |
| --- | --- | --- |
| `js/command-line-injection` at 9.8 | exit 1 | The gate must block a real high finding |
| `js/incomplete-sanitization` at 5.0 | exit 0 | Medium findings are advisory, not blocking |
| No SARIF file present | exit 1 | Fail closed when analysis produced nothing |
| `js/missing-rate-limiting` at exactly 7.0 | exit 1 | Policy is "at or above 7.0", so the boundary blocks |

Current result:

```
PASS test/codeql-gate.test.js
  ✓ fails on a high-severity finding
  ✓ passes when findings are below the threshold
  ✓ fails when no SARIF results are present
  ✓ fails on a finding exactly at the threshold
PASS test/app.test.js
Tests: 9 passed, 9 total
```

The third case is the one worth keeping. A gate that silently passes everything
produces output indistinguishable from a gate that works, and that is exactly
what happened once already: the threshold step was skipped because the analyze
step had failed, and the job still reported green. That is why the step now runs
with `if: always()` and why the missing-SARIF case is asserted.

All three gates have also been exercised end to end against deliberately bad
input. See
[docs/testing/security-fault-demos.md](testing/security-fault-demos.md) for the
injected faults, the runs they blocked, and the runs that passed once the faults
were removed.

## Exceptions

Suppressing a finding is allowed, but it has to be visible and temporary.

1. Fix it first if a fix exists. For dependencies that usually means
   `npm audit fix` or a direct version bump; for the image it usually means
   rebuilding on a newer base tag.
2. If it genuinely cannot be fixed, add the suppression in the appropriate
   place: a `.trivyignore` entry for Trivy, or a `// codeql[rule-id]` comment
   for CodeQL.
3. Every suppression needs a comment with the CVE or rule ID, who approved it,
   why it is not exploitable in our deployment, and a review date no more than
   30 days out.
4. Suppressions are reviewed in the PR like any other change. Never suppress a
   finding in the same commit that introduces the code causing it.

There are no suppressions in the repository today, and `.trivyignore` does not
exist yet — the first person who needs one creates it.

## Known limitations

- **No GitHub Advanced Security.** Findings are not centralised in the Security
  tab, there is no alert history, and no automatic dismissal tracking. Reports
  are kept as workflow artifacts for 7 days instead. If the repository is ever
  made public, code scanning becomes free and we should switch CodeQL back to
  uploading SARIF and let GitHub own the gate.
- **Artifact storage quota is exhausted.** The account is over its Actions
  artifact storage limit, so report uploads currently fail with
  `Failed to CreateArtifact: Artifact storage quota has been hit`. Every upload
  step is marked `continue-on-error`, so this does not fail a security job — but
  it does mean the reports are only visible in the job logs until somebody
  clears old artifacts. The scan results themselves are printed to the log in
  full, so nothing is lost, only less convenient.
- **Runner targeting is too broad.** All three jobs target plain `self-hosted`,
  and a second self-hosted runner now exists on the staging Ubuntu VM. Because
  `self-hosted` matches any registered runner, a CI or security job can be
  scheduled onto the staging VM and a staging deployment can land on the build
  machine. The fix is distinct labels — something like `ci` for the build and
  scan jobs and `staging` for deployments — so each workflow pins the runner it
  actually needs. The workflow changes are tracked in #24; until then, treat the
  runner a job lands on as non-deterministic.

  GitHub-hosted runners are disabled on this repository, so `ubuntu-latest` is
  not an option for spreading the load.
- **The CodeQL job needs its own `actions/setup-node`.** The runner has no
  system Node on `PATH`, and `codeql-action` keeps its bundled Node internal
  rather than exposing it to `run:` steps, so the threshold script fails with
  exit 127 without it.
- **The gate is only advisory until branch protection requires it.** Until
  `Security / CodeQL (SAST)`, `Security / Dependency Audit (SCA)`, and
  `Security / Container & Secret Scan` are added to the required status checks
  on `dev` and `main`, a red run can still be merged past.
