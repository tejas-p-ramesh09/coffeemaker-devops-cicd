# CoffeeMaker — CI/CD Pipeline with Blue-Green Deployment

CoffeeMaker is a small Node.js/Express coffee-ordering API used to demonstrate an end-to-end DevOps delivery workflow for CSC 519. The project focuses on reviewed Git changes, automated CI and security checks, immutable Docker images, staging verification, controlled production deployments, rollback, monitoring, and performance testing.

**Team:** Tejas Pavular Ramesh (`tpavula`), Jagadeshwar Muthukumaran (`jmuthuk`), and Khaden Antoine Watson (`kawatso4`).

## Technology stack

| Area | Tools |
| --- | --- |
| Application and tests | Node.js, Express, Jest, Supertest, ESLint |
| CI/CD and source control | GitHub Actions, GitHub pull requests, self-hosted runners |
| Security | CodeQL, `npm audit`, Trivy |
| Images and deployment | Docker, Docker Hub, Ansible, Nginx |
| Observability and performance | Prometheus, Grafana, k6 |

## Delivery pipeline

1. **Develop and review.** Changes are made on feature branches, submitted through pull requests, and integrated into `dev`. CI and Security check relevant pull requests and branch pushes.
2. **Prepare a release candidate.** The **Cut Release** workflow creates a `release/X.Y.Z` branch from `dev` and updates its version in `package.json` (the branch can also be created manually, see [RELEASING.md](RELEASING.md)). Pushing the branch runs CI and Security. A successful **Security push run** triggers Docker Publish, which builds an image tagged with the exact commit SHA and deploys it to staging. Release-branch images are **not** tagged `latest`.
3. **Validate staging.** Ansible deploys the SHA-tagged image and checks application health and API behavior. A failed validation fails the staging job.
4. **Merge the release.** After review, the release branch is merged into `main`. A successful Security push run on `main` triggers Docker Publish and staging again. Images from `main` receive both the SHA tag and `latest`. The Release Tag workflow creates an annotated `vX.Y.Z` tag for a `main` commit associated with a merged `release/*` pull request. This process was successfully verified with `v1.0.1`.
5. **Deploy production deliberately.** An authorized team member manually runs **Deploy to Production** from `main` with a full 40-character commit SHA. The workflow verifies successful Security, image-publishing, and staging results for that SHA before Ansible deploys to the inactive Blue/Green container and switches Nginx traffic.
6. **Recover if necessary.** If traffic switching or post-switch validation fails, Ansible restores the previous Nginx backend and reports the deployment as failed. The workflow also supports an explicitly requested deployment of an older, previously validated `main` SHA using `allow_rollback`.

Production deployment is **manual**, not an automatically enforced second-person approval. The two production application containers sit behind Nginx; only the currently selected backend receives production traffic.

For branch commands, versioning, tagging, and rollback rules, see [RELEASING.md](RELEASING.md).

The complete release process was verified with version `v1.0.1`. The Cut Release workflow created `release/1.0.1`, which passed the required checks and staging deployment. After [PR #78](https://github.com/jmuthuk_ncstate/csc519-devops-project/pull/78) was merged into `main`, the Release Tag workflow created the annotated `v1.0.1` tag for the merge commit (`03fd238`). The main-branch image also passed publishing and staging validation before a successful manual Blue-Green production deployment.

Evidence: [Release Tag run](https://github.com/jmuthuk_ncstate/csc519-devops-project/actions/runs/45690961219), [main staging validation](https://github.com/jmuthuk_ncstate/csc519-devops-project/actions/runs/45691415217), and [production deployment](https://github.com/jmuthuk_ncstate/csc519-devops-project/actions/runs/45692269299).

### Workflow entry points

| Workflow | When it runs | Main purpose |
| --- | --- | --- |
| [CI](.github/workflows/ci.yml) | Pull requests targeting `dev`, `main`, or `release/*`; pushes to `dev` or `release/*` | ESLint and Jest tests |
| [Security](.github/workflows/security.yml) | Pull requests and pushes for `dev`, `main`, or `release/*`; weekly; manual dispatch | CodeQL, dependency audit, container and secret scanning |
| [Docker Publish](.github/workflows/docker-publish.yml) | After a successful Security workflow from a **push** to `main` or `release/*` | Publish the scanned SHA image and deploy it to staging |
| [Cut Release](.github/workflows/cut-release.yml) | Manual dispatch (choose a `patch`, `minor` or `major` bump) | Create `release/X.Y.Z` from `dev`, bump the version in `package.json`, and push using the `RELEASE_PAT` secret so CI and Security run on the new branch |
| [Release Tag](.github/workflows/release-tag.yml) | Pushes to `main` | Create a version tag only when the commit is associated with a `release/*` PR |
| [Deploy to Production](.github/workflows/deploy-production.yml) | Manual dispatch from `main` | Verify the release SHA, deploy Blue-Green, and check production health |
| [Staging Runner Check](.github/workflows/staging-runner-check.yml) | Manual | Check staging runner prerequisites |

CI, Security and image publishing use the `coffeemaker-ci` self-hosted runner label; staging and production deployments use the `coffeemaker-staging` runner label. The deployment jobs run on the configured Ubuntu VM.

## Run locally

**Prerequisites:** Node.js and npm. The GitHub Actions CI workflow uses Node.js 20.

```bash
npm ci
npm start
```

The application is served at `http://localhost:3000`.

In another terminal, verify the API:

```bash
curl -i http://localhost:3000/health
curl -i http://localhost:3000/coffees
curl -i -X POST http://localhost:3000/order \
  -H 'Content-Type: application/json' \
  -d '{"coffeeId":1,"quantity":2}'
curl -i http://localhost:3000/orders
```

Run local checks:

```bash
npm run lint
npm test
```

The app also exposes `/metrics` for Prometheus. **Orders are stored in memory** and do not survive a process or container restart.

## Run with Docker

```bash
docker build -t coffeemaker:local .
docker run -d --name coffeemaker-test -p 3000:3000 coffeemaker:local
curl -i http://localhost:3000/health
docker logs coffeemaker-test
```

When finished:

```bash
docker stop coffeemaker-test
docker rm coffeemaker-test
```

The production image uses Node.js 22, installs production dependencies, runs as the non-root `node` user, omits the runtime package manager, and includes a Docker health check. Published images are available under `jmuthuk/coffee-delivery-service`; deployments use full commit-SHA tags rather than relying on the mutable `latest` tag.

## Security and quality gates

The Security workflow performs:

- **CodeQL:** JavaScript static analysis, with high/critical security findings (score ≥ 7.0) blocking the job. Its local SARIF checker fails closed if expected results are missing.
- **`npm audit`:** High/critical findings in production dependencies and critical findings across all dependencies block the job; lower-priority findings are advisory under the documented policy.
- **Trivy:** Repository and image secret scans, Dockerfile configuration checks, and image vulnerability checks. Detected secrets and fixable high/critical image vulnerabilities block the relevant job.

See [Security Gates](docs/security-gates.md) for exact severity rules, commands, exception handling, and limitations. Because the private repository does not have GitHub Advanced Security enabled, CodeQL results are evaluated by the project's own SARIF checker rather than uploaded to the GitHub Security tab.

## Staging and production

**Staging:** The [Ansible staging playbook](ansible/playbooks/staging.yml) deploys a specific image SHA. It validates `GET /health`, `GET /coffees`, `POST /order`, and `GET /orders`. Staging serves the application on port `3000`. See [Staging Deployment Guide](ansible/README.md).

**Production:** The [Blue-Green release playbook](ansible/playbooks/blue-green-release.yml) deploys to the inactive application container, validates it, updates the Nginx upstream, and checks the active service after switching. Nginx serves production on port `8080`. On a detected switch/post-switch failure, the playbook restores the previous backend. See [Blue-Green Deployment Guide](docs/blue-green-deployment.md) and the more recent [verified rollback test report](docs/testing/blue-green-rollback-demo.md).

The production workflow includes separate controls for `allow_rollback` (deploying an older validated SHA) and `test_rollback` (deliberately injecting a post-switch failure). **Do not enable `test_rollback` for an ordinary release.**

## Monitoring and load testing

Prometheus scrapes the **staging** CoffeeMaker container's `/metrics` endpoint on a shared Docker network; Grafana provides a provisioned dashboard. The shared network and container-name target let scraping continue across staging container recreation. See [Monitoring Setup](monitoring/staging/README.md).

The [k6 load test](monitoring/k6/README.md) exercises coffee retrieval and order creation. Its defined thresholds include p95 response time, failed-request rate, and successful check rate. A k6 run fails if it breaches its thresholds, but **k6 is currently run separately and is not an enforcing step in the main release workflow**.

## Verification and evidence

- [Production rollback and normal Blue-Green deployment](docs/testing/blue-green-rollback-demo.md): controlled rollback and successful GitHub Actions production deployment using a newly published SHA, with VM-side health and backend checks.
- [Isolated staging failure test](docs/testing/staging-abort-fault-demo.md): Ansible rejected an intentionally unhealthy image returning HTTP 503 while the existing staging instance remained healthy. This was a **direct Ansible test**, not a GitHub Actions staging-gate fault run.
- [Security gate policy and tests](docs/security-gates.md): scan thresholds and local SARIF checker verification.
- [Release instructions](RELEASING.md): version bump, release branches, tags, and previously validated SHA rollback.
- [Historical status report](status_report.md): project progress at the time of that report; some pending items were completed afterward.
- [Original proposed pipeline diagram](docs/images/original-pipeline-proposal.png): **proposal only**, not a diagram of the final implementation.
- [Verified v1.0.1 release flow](docs/testing/release-flow-demo.md): release branch creation, security checks, Docker publishing, staging validation, version tagging, and production deployment.
- [k6 performance threshold demonstration](docs/testing/k6-threshold-breach-demo.md): baseline test and deliberately failed latency threshold, with recorded results and execution logs.
- [k6 baseline log](docs/testing/evidence/k6/baseline.log) and [threshold-breach log](docs/testing/evidence/k6/breach.log): recorded performance testing output.
- [Final implemented CI/CD pipeline](docs/images/final-cicd-pipeline.png): updated architecture showing the implemented release process, staging validation, Blue-Green deployment, rollback, monitoring, and performance testing.
- [Security gate fault demonstrations](docs/testing/security-fault-demos.md): a vulnerable dependency, a synthetic hardcoded secret, and a high-severity code pattern, each failing the Security workflow and then recovering.
- [CI fault demonstrations](docs/testing/ci-fault-demos.md): a failing unit test and a lint violation, each failing CI and then recovering.
- [Pipeline measurements](docs/testing/measurements.md): workflow durations, test coverage, and k6 results.
- [Roadmap and remaining work](ROADMAP.md): project status, limitations, and future objectives.

## Scope and limitations

- The application uses in-memory order storage; it is not a persistent, stateful production service.
- Prometheus/Grafana monitor staging, not the production Blue-Green deployment.
- Staging checks are automated health/API smoke tests, not a separate browser-based end-to-end test suite.
- A successful controlled rollback proves recovery for the injected post-switch failure scenario; it does not prove uninterrupted availability for every failure mode.

This README is a starting point. Detailed configuration, reproduction steps, and test evidence remain in the linked documents.
