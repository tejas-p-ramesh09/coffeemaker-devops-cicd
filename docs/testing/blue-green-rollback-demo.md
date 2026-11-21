# Blue-Green Deployment and Automatic Rollback — Test Report

**GitHub Issue:** #56
**Documentation Issue:** #61
**Test environment:** NC State CSC519 production VM
**Test date:** November 20, 2026 (EST)
**Release SHA:** `deaf77588ffe01bbf597786e45b5e38386d13554`

## Objective

Verify that the production Blue-Green deployment can recover from an intentionally injected failure after switching traffic, and that a normal deployment can successfully promote the new application version.

The deployment uses Docker containers, Nginx as a reverse proxy, and Ansible for deployment and rollback.

## Production Configuration

Before testing, production was running with Green as the active backend.

| Component | Initial state |
|---|---|
| Nginx upstream | `coffeemaker-green:3000` |
| Production endpoint | `http://127.0.0.1:8080/health` |
| Green image | `51898423e7104f945483f38a98f5591e077bc9f5` |
| Blue image | `b45eaeee9ebca2ff4a01c1bc0914868424ec0f2a` |
| Production health | HTTP 200 |
| Active backend header | `192.168.12.66:3000` |

Both containers were healthy before the test.

## Test 1 — Automatic Rollback After an Injected Failure

**GitHub Actions:** [Deploy to Production #5](https://github.com/jmuthuk_ncstate/csc519-devops-project/actions/runs/44846623945)

The workflow was manually triggered from `main` with:

- `image_sha`: `deaf77588ffe01bbf597786e45b5e38386d13554`
- `test_rollback`: `true`

### Execution

The deployment started the new Blue container and switched production traffic to Blue.

The test then deliberately triggered a failure after the traffic switch.

Ansible executed its rescue block, which restored the previous Nginx upstream configuration, validated the configuration, reloaded Nginx, and verified production recovery.

### Observed Results

The Ansible recap was:

```text
ok=32 changed=6 unreachable=0 failed=1 rescued=1
```

The workflow exited with code `2` and was marked failed, as expected for the intentionally failed release.

The deployment logs confirmed that automatic rollback succeeded.

Independent verification on the production VM showed:

| Check | Result |
|---|---|
| Restored Nginx upstream | `coffeemaker-green:3000` |
| Production health | HTTP 200 |
| Response body | `{"status":"ok"}` |
| Active backend header | `192.168.12.66:3000` |
| Green container | Healthy |
| Blue container | Healthy |

The Green container continued running the previous image, while the Blue container was running the new `deaf775` image.

**Result:** Passed. The injected post-switch failure triggered automatic rollback, and production traffic returned to Green.

## Test 2 — Normal Blue-Green Deployment

**GitHub Actions:** [Deploy to Production #6](https://github.com/jmuthuk_ncstate/csc519-devops-project/actions/runs/44847841932)

The workflow was manually triggered from `main` with:

- `image_sha`: `deaf77588ffe01bbf597786e45b5e38386d13554`
- `test_rollback`: `false`

### Execution

The production workflow completed successfully without fault injection.

Nginx switched production traffic from the previous Green backend to the new Blue backend.

### Observed Results

Independent verification on the production VM showed:

| Check | Result |
|---|---|
| Nginx upstream | `coffeemaker-blue:3000` |
| Production health | HTTP 200 |
| Response body | `{"status":"ok"}` |
| Active backend header | `192.168.12.67:3000` |
| Blue container | Healthy, active |
| Green container | Healthy, standby |
| Blue image | `deaf77588ffe01bbf597786e45b5e38386d13554` |
| Green image | `51898423e7104f945483f38a98f5591e077bc9f5` |

**Result:** Passed. Production successfully switched to Blue using the new release image, while the previous Green container remained available.

## Release Prerequisites

Before the production tests, the following completed successfully for release `deaf775`:

- Security workflow: [Run 44845435100](https://github.com/jmuthuk_ncstate/csc519-devops-project/actions/runs/44845435100)
- Docker Publish: [Run 44845715622](https://github.com/jmuthuk_ncstate/csc519-devops-project/actions/runs/44845715622)
- Staging deployment and verification: Successful within the Docker Publish workflow

## Evidence

- [Issue #56](https://github.com/jmuthuk_ncstate/csc519-devops-project/issues/56)
- [PR #57 — Rollback fault-injection workflow](https://github.com/jmuthuk_ncstate/csc519-devops-project/pull/57)
- [PR #60 — Promotion to main](https://github.com/jmuthuk_ncstate/csc519-devops-project/pull/60)
- [Rollback test — GitHub Actions #5](https://github.com/jmuthuk_ncstate/csc519-devops-project/actions/runs/44846623945)
- [Successful deployment — GitHub Actions #6](https://github.com/jmuthuk_ncstate/csc519-devops-project/actions/runs/44847841932)

The GitHub issue also contains the recorded test results and screenshots. Additional screenshots and VM output are retained in the team's project evidence collection.

## Limitations

The rollback test used a deliberate failure after switching production traffic. It demonstrates recovery for that specific fault-injection scenario, not every possible runtime or infrastructure failure.

The independent checks verified production health and backend routing after each test. They do not establish continuous availability throughout the traffic switch.

## Conclusion

Both production demonstrations passed their intended verification criteria.

The fault-injection test confirmed that Ansible restores the previous healthy backend following the injected post-switch failure.

The normal deployment test confirmed that the approved release image can be deployed successfully and receive production traffic through Nginx, while the previous container remains healthy.
