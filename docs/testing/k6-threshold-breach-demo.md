# k6 Load Test — Threshold Breach Demonstration

**Test environment:** NC State CSC519 VM (staging app, port 3000)
**Test date:** November 25, 2026
**Result:** The baseline run met all three thresholds. The breach run crossed the `http_req_duration` threshold, as intended, and k6 reported it.

## Objective

Show that the k6 load test acts as a pass/fail performance gate: a run that meets its thresholds exits `0`, and a run that breaches one exits non-zero (k6 uses exit code `99` for failed thresholds).

The test lives in [monitoring/k6/load-test.js](../../monitoring/k6/load-test.js). Its thresholds are:

| Threshold | Limit |
|---|---|
| `http_req_failed` | rate below 1% |
| `http_req_duration` | p(95) below `P95_MS` (default 500 ms) |
| `checks` | rate above 99% |

## How the breach is induced

`load-test.js` accepts three optional environment overrides (`VUS`, `HOLD`, `P95_MS`). The defaults reproduce the original test, so normal runs are unchanged.

The breach run sets `P95_MS=1`, a latency limit no network request can meet. The application is not modified and no fault is injected into staging. The point of the demo is the gate behavior, not a real performance regression.

## Procedure

The staging VM host name only resolves on the VM's own network, so a teammate with VM access ran both tests **on the VM** (bash), against the staging app at `localhost:3000`, using `--network host`. The runs did not use the repository checkout. They used a local copy, `~/k6-demo/load-test.js`, created on the VM with the same contents as `monitoring/k6/load-test.js` in this PR (with the `VUS`, `HOLD` and `P95_MS` overrides).

**1. Baseline run (default thresholds, expected to pass):**

```bash
docker run --rm -i --network host -e BASE_URL=http://localhost:3000 -v "$PWD:/scripts" grafana/k6:0.52.0 run /scripts/load-test.js 2>&1 | tee evidence/baseline.log; echo "exit code: ${PIPESTATUS[0]}"
```

**2. Breach run (1 ms p(95) limit, expected to fail):**

```bash
docker run --rm -i --network host -e BASE_URL=http://localhost:3000 -e P95_MS=1 -e HOLD=15s -v "$PWD:/scripts" grafana/k6:0.52.0 run /scripts/load-test.js 2>&1 | tee evidence/breach.log; echo "exit code: ${PIPESTATUS[0]}"
```

## Expected Observations

- Baseline: all three thresholds show a green check, and the exit code is `0`.
- Breach: `http_req_duration` shows a red cross, k6 prints `thresholds on metrics 'http_req_duration' have been crossed`, and the exit code is `99`.

Both exit codes were confirmed by the tester from the `exit code:` line printed after each run. They are not in the log files, because that line is printed after the output is piped to `tee`.

## Results

| Run | Settings | Thresholds | Exit code | Evidence |
|---|---|---|---|---|
| Baseline | defaults (10 VUs, 1 m hold, p95 < 500 ms) | All passed: `checks` 100%, `http_req_duration` p(95) 2.78 ms, `http_req_failed` 0.00% | `0` | [baseline.log](evidence/k6/baseline.log) |
| Breach | `P95_MS=1`, `HOLD=15s` | `http_req_duration` **crossed** (p(95) 2.56 ms against a 1 ms limit). `checks` and `http_req_failed` still passed | `99` | [breach.log](evidence/k6/breach.log) |

In the breach run only the latency threshold failed. All requests succeeded and every check passed, so the gate failed for the one threshold that was made unachievable and not for any other reason. The end of `breach.log` records the failure:

```text
time="2026-11-25T21:12:51Z" level=error msg="thresholds on metrics 'http_req_duration' have been crossed"
```

## Measurements (baseline run)

| Metric | Value |
|---|---|
| Duration | 2 m (30 s ramp up, 1 m hold at 10 VUs, 30 s ramp down) |
| Iterations | 915 |
| Total requests | 1,830 (about 15.2 requests per second) |
| `http_req_duration` average | 2.13 ms |
| `http_req_duration` median | 2.06 ms |
| `http_req_duration` p(90) / p(95) | 2.55 ms / 2.78 ms |
| `http_req_duration` maximum | 8.06 ms |
| Failed requests | 0 of 1,830 (0.00%) |
| Checks passed | 3,660 of 3,660 (100%) |

Breach run for comparison (shorter, 15 s hold): 468 iterations, 936 requests (about 12.4 per second), average 1.97 ms, p(95) 2.56 ms, 0 failed requests, 1,872 of 1,872 checks passed.

## Limitations

- The k6 test is a standalone check run by hand. It is **not** an enforcing step in the GitHub Actions pipeline, so a breach does not block a merge or a deployment.
- The breach is induced by an unachievable latency limit, not by overloading the service. It demonstrates how the gate behaves, not the capacity of the application.
- k6 ran on the VM itself, against `localhost`, so the latencies (a few milliseconds) exclude any network path. The real limit of 500 ms is far above what 10 virtual users produce, so this run does not establish the application's capacity.
- Each iteration sleeps for one second, so throughput is bounded by the number of virtual users, at about 7.6 iterations per second for 10 VUs.
- The application stores data in memory, so the test creates orders that are lost when the container restarts.
