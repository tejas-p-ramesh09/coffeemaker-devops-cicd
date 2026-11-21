# Staging Deployment Abort — Fault-Injection Test

**GitHub Issue:** #58
**Test environment:** NC State CSC519 VM
**Test date:** November 17, 2026

## Objective

Verify that the Ansible staging deployment rejects an unhealthy Docker image instead of reporting a successful deployment.

The test uses an isolated container, port, and Docker network to avoid disrupting the existing staging environment.

## Test Configuration

| Setting | Normal staging | Isolated test |
|---|---|---|
| Container | `coffeemaker-staging` | `coffeemaker-staging-fault-test` |
| Host port | `3000` | `3100` |
| Docker network | `coffeemaker-staging-monitoring` | `coffeemaker-staging-fault-test` |
| Healthy image | `jmuthuk/coffee-delivery-service:ac08e8f09aed05091f17e5d4992b415f5661f29e` | Same image |
| Fault image | Not applicable | `coffeemaker-fault-test:unhealthy` |

Both tests used the existing `ansible/playbooks/staging.yml` implementation with isolated configuration overrides.

## Test 1 — Healthy-Image Baseline

The approved staging image was deployed into the isolated test environment.

Ansible successfully completed the image pull, network creation, container deployment, health validation, and functional API checks.

**Observed result:**

```text
ok=12 changed=2 unreachable=0 failed=0
```

The isolated application returned HTTP 200 with:

```json
{"status":"ok"}
```

**Result:** Passed.

## Test 2 — Unhealthy-Image Deployment

A local Docker image was built with a Node.js HTTP server deliberately returning HTTP 503 from `/health`.

The image was deployed using the same staging playbook and isolated container configuration.

Ansible successfully started the candidate container but failed during `Wait for CoffeeMaker health endpoint`.

**Observed results:**

- HTTP response: `503 Service Unavailable`
- Response body: `{"status":"unhealthy"}`
- Health-check attempts: 10
- Ansible recap: `ok=5 changed=1 unreachable=0 failed=1`
- Ansible exit status: `2`

**Result:** Expected failure detected. Ansible stopped before executing the remaining functional tests.

## Existing Staging Verification

After the failed deployment, the original `coffeemaker-staging` container remained running and healthy.

Its `/health` endpoint continued returning HTTP 200 with:

```json
{"status":"ok"}
```

The isolated fault-test container was confirmed unhealthy, with `/health` returning HTTP 503.

## Cleanup

After collecting evidence, the temporary `coffeemaker-staging-fault-test` container and Docker network were removed.

The original staging container was checked again and remained healthy.

## Reproducing the Fault Test

The unhealthy Docker image can be built using the included test fixtures:

```bash
docker build \
  -t coffeemaker-fault-test:unhealthy \
  docs/testing/fixtures/issue-58/
```

The test used the existing Ansible staging playbook with these isolated variable overrides:

| Variable | Test value |
|---|---|
| `coffeemaker_container_name` | `coffeemaker-staging-fault-test` |
| `coffeemaker_host_port` | `3100` |
| `coffeemaker_container_port` | `3000` |
| `coffeemaker_staging_network` | `coffeemaker-staging-fault-test` |
| `coffeemaker_image_repository` | `coffeemaker-fault-test` |
| `coffeemaker_image_tag` | `unhealthy` |

These values were provided through a temporary `fault-test-vars.yml` file.

The test was executed on the NC State VM using:

```bash
ansible-playbook \
  -i ansible/inventory/staging-local.ini \
  ansible/playbooks/staging.yml \
  -e @fault-test-vars.yml
```

The command assumes the inventory, playbook, and extra-vars file are available at the specified paths. The actual test used copies under `~/coffeemaker-fault-demo/`.

The isolated test must not use the normal staging container, port, or Docker network.

## Evidence

- [Issue #58](https://github.com/jmuthuk_ncstate/csc519-devops-project/issues/58)
- [Implementation PR #59](https://github.com/jmuthuk_ncstate/csc519-devops-project/pull/59)
- [Promotion PR #60](https://github.com/jmuthuk_ncstate/csc519-devops-project/pull/60)

- [Healthy deployment log](evidence/issue-58/healthy-baseline.log)
- [Unhealthy deployment log](evidence/issue-58/unhealthy-deployment.log)

## Limitations

This test was executed directly using Ansible on the NC State VM, not through a GitHub Actions workflow run.

It demonstrates that the existing staging playbook detects an unhealthy image and reports deployment failure.

It does not demonstrate an enforcing GitHub Actions staging gate or automatic rollback to a previous staging image.

The recorded runtime test used the original Dockerfile fixture. The fixture was
subsequently updated in commit `e45181f` to run as the non-root `node` user.
The updated fixture passed the required CI and security checks, but the
isolated runtime test was not repeated after this change.
