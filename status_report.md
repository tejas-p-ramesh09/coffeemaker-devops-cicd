# CSC519 DevOps Project Status Report
**Project:** CoffeeMaker — Automated CI/CD Pipeline with Blue-Green Deployment, Monitoring, and Security Checks  

**Team:** Tejas Pavular Ramesh (`tpavula`), Jagadeshwar Muthukumaran (`jmuthuk`), Khaden Watson (`kawatso4`)  

## 1. Statement on Progress
Our goal is to build a working CI/CD pipeline for the CoffeeMaker application. We have focused on automating the process from code changes and testing through security checks, Docker image publishing, staging, and production deployment. Our three areas of depth are Blue-Green deployment with rollback, runtime monitoring and performance testing, and automated security checks.

The main pipeline is now working. We develop on feature branches, merge reviewed changes into `dev`, and promote approved changes to `main`. GitHub Actions runs security checks, publishes a Docker image tagged with the commit SHA, and deploys that image to staging. Production deployment is started manually and uses the same validated SHA. The originally proposed `release/*` branch trigger is not yet implemented.

### Work completed
**Continuous integration and security.** We added a `/health` endpoint and automated API tests using Jest and Supertest. GitHub Actions runs ESLint and tests on pull requests into `dev` and `main`, and on pushes to `dev`. We also integrated CodeQL, `npm audit`, and Trivy checks. A separate checker evaluates CodeQL SARIF results against our severity policy, so a blocking finding can fail the workflow even without GitHub's code-scanning upload feature. Our [CI run](https://github.com/jmuthuk_ncstate/csc519-devops-project/actions/runs/42950842310) and [Security run](https://github.com/jmuthuk_ncstate/csc519-devops-project/actions/runs/42952920185) show successful checks. The security policy is documented in [`docs/security-gates.md`](docs/security-gates.md).

**Docker publishing and staging.** After the required security checks succeed on `main`, GitHub Actions builds and publishes the Docker image to `jmuthuk/coffee-delivery-service` with a full commit-SHA tag. A self-hosted runner then uses Ansible to deploy the image to the staging container. The staging playbook checks the health endpoint, retrieves the coffee menu, creates an order, and verifies that the order can be retrieved. Both publishing and staging passed in [Docker Publish run #14](https://github.com/jmuthuk_ncstate/csc519-devops-project/actions/runs/42953220866).

**Blue-Green production deployment and rollback.** We use two application containers, Blue and Green, behind an Nginx reverse proxy. Our Ansible playbook deploys the selected image to the inactive container, checks that the application is healthy, and then switches Nginx to the new backend. It also checks the service after the switch. If post-switch validation fails, the playbook restores the previous backend. We tested traffic switching and an intentional post-switch rollback on November 7; the results are described in [`docs/blue-green-deployment.md`](docs/blue-green-deployment.md#testing-results). A later [production workflow run](https://github.com/jmuthuk_ncstate/csc519-devops-project/actions/runs/42954760818) completed successfully, including SHA validation, checks of previous workflow results, and production health verification.

**Monitoring and performance testing.** We added a `/metrics` endpoint and set up Prometheus and Grafana for the staging application. The dashboard shows availability, request rate, error rate, and latency. We also have a k6 scenario that exercises coffee retrieval and order creation. Its configured thresholds cover p95 latency, request failures, and successful checks. Monitoring and load-test validation are recorded in [Issue #46](https://github.com/jmuthuk_ncstate/csc519-devops-project/issues/46#issuecomment-6786292028). During integration, Prometheus lost connectivity when the staging container was recreated. We fixed this by putting Prometheus and staging on a shared Docker network and scraping the application by container name. [PR #52](https://github.com/jmuthuk_ncstate/csc519-devops-project/pull/52) documents the change; both Prometheus targets remained UP after staging was redeployed. The k6 scenario currently runs separately from the release pipeline.

The successful Security, Docker publishing/staging, and production runs above were performed for commit [`51898423e7104f945483f38a98f5591e077bc9f5`](https://github.com/jmuthuk_ncstate/csc519-devops-project/commit/51898423e7104f945483f38a98f5591e077bc9f5). Together, these runs show that a specific tested image can move through staging and into production.

### Remaining work before the final submission
Our next priority is to add and verify the course-required and originally proposed `release/*` branch trigger without bypassing the security and staging checks already in place. We also plan to test failure cases more systematically: a lint error, a failing test, and safe examples that should be rejected by the security checks. These tests will be performed on isolated branches, without introducing real credentials or intentionally broken code into production.

We also want to collect execution times for the main workflow stages and review the current Jest coverage. If time permits, we will add an appropriate coverage threshold and run additional k6 workloads, saving the k6 results and observing application metrics in Grafana. These are planned improvements and are not included in the completed-work claims above.

## 2. Links to Commits and Team Contributions
Each team member has worked on a separate area of depth. The following commits are representative implementation contributions; the linked PRs and workflow results above provide additional context.

| Team member | Main contribution | Commit |

| --- | --- | --- |

| ****Tejas Pavular Ramesh (`tpavula`)**** | Implemented production traffic switching and rollback in the Blue-Green Ansible release playbook. Also worked on staging deployment and the shared monitoring-network fix. | [`11bc141` — Blue-Green switching and rollback](https://github.com/jmuthuk_ncstate/csc519-devops-project/commit/11bc1413e8b64a9921751eed2da9b24dc1a8e94f) |

| ****Jagadeshwar Muthukumaran (`jmuthuk`)**** | Set up staging monitoring with Prometheus and Grafana, including a provisioned CoffeeMaker dashboard, and worked on k6 testing. | [`82dbe57` — Grafana dashboard](https://github.com/jmuthuk_ncstate/csc519-devops-project/commit/82dbe576c0851dd6b39ef332335e2012db38a726) |

| ****Khaden Antoine Watson (`kawatso4`)**** | Integrated CodeQL, dependency auditing, Trivy scanning, and security quality gates. | [`9b70386` — Security gates](https://github.com/jmuthuk_ncstate/csc519-devops-project/commit/9b7038637cc922e2c6c10be6413bd43dc2a2f326) |

We coordinated changes through GitHub Issues, feature branches, pull requests, and teammate reviews. Our work is integrated into the same pipeline rather than maintained as three independent features.

## 3. Blockers
We faced several issues during implementation. Most have been resolved or have a working alternative.

**Production environment approval.** We wanted to require a separate teammate approval before a production deployment, but we could not configure GitHub Environment required reviewers in our private repository. The exact permission or plan restriction needs clarification. As a workaround, we made production deployment a manual GitHub Actions workflow with a full-SHA check and validation of the successful security, publishing, and staging runs ([PR #41](https://github.com/jmuthuk_ncstate/csc519-devops-project/pull/41)). This gives us control over when production is deployed, but it is not the same as an enforced second-person approval.

**GitHub API error during production validation.** A temporary HTTP 500 response interrupted the workflow while checking earlier run results. We added retries ([PR #44](https://github.com/jmuthuk_ncstate/csc519-devops-project/pull/44)), and the later production run completed successfully.

**Private-repository security features.** GitHub's code-scanning integration was not available in our repository setup, so we could not rely on uploading CodeQL results to the Security tab. Instead, the workflow checks the generated SARIF report locally and applies the defined failure threshold. This allows the security gate to function, although the GitHub Security-tab integration remains unavailable.

**Artifact storage and monitoring connectivity.** Earlier scan-report uploads encountered artifact storage limitations, but the required scans were not blocked in the latest verified run. Prometheus also lost access to staging after container recreation. We resolved the monitoring issue with the shared Docker network and verified that scraping continued after redeployment.

At present, we do not have a known infrastructure blocker preventing further implementation. The release-branch trigger is still outstanding work, not a resolved requirement.

## 4. Project Modifications
We have kept the same three main pipeline stages and the three areas of depth from our original proposal, but some implementation details changed as we tested the system.

**Release process.** Our proposal described a `release/*` branch that would trigger the release pipeline. The current process promotes reviewed changes from feature branches to `dev` and then to `main`. A successful security workflow on `main` starts Docker publishing and staging deployment. We have not yet added the proposed release-branch trigger and plan to complete it before final submission.

**Production approval and deployment.** We initially planned for production to follow staging in the release flow. Because we could not configure the intended GitHub Environment reviewer approval, we separated production into a manually triggered workflow. It validates the full SHA and successful upstream checks before using the Blue-Green playbook. This is a deliberate release step, not a separate reviewer-approval gate.

**Monitoring environment.** The original diagram placed monitoring alongside production. Our current Prometheus, Grafana, and k6 setup targets staging. This lets us collect metrics during deployment and testing, but we are not claiming that production monitoring has been completed.

**Security tools and testing scope.** Our proposal mentioned exploring Gitleaks for secret detection, but we currently use Trivy for secret scanning along with our other security checks. The staging deployment has automated health and API smoke tests; we have not implemented a separate full end-to-end browser test suite. Our CI trigger configuration also differs from every push trigger shown in the original plan.

**Application scope.** We kept CoffeeMaker deliberately small and focused on the delivery pipeline. Orders remain in memory rather than in a database. This let us spend more time validating the deployment, rollback, security, and monitoring behavior instead of introducing stateful deployment changes.

### Original proposed pipeline
The figure below is from our original project proposal. It represents the ****planned pipeline****, not an exact diagram of the current release triggers or monitoring environment. The differences are explained above.

![Original proposed CoffeeMaker CI/CD pipeline](docs/images/original-pipeline-proposal.png)
