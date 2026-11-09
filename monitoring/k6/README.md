# CoffeeMaker Load Testing (k6)

Load tests the **live** CoffeeMaker app with pass/fail thresholds. k6 exits
non-zero when a threshold is breached, so it doubles as a performance gate.

## What it does
- Ramps to 10 virtual users, holds for 1 minute, ramps down (~2 min total).
- Each iteration: `GET /coffees`, then `POST /order` with a real coffee id.
- Validates responses with checks.

## Thresholds (the gate)
- `http_req_failed: rate<0.01`    -> under 1% failed requests
- `http_req_duration: p(95)<500`  -> 95th percentile latency under 500ms
- `checks: rate>0.99`             -> over 99% of checks pass

Breach any one and the run fails with a non-zero exit code.

## Run
Point `BASE_URL` at the deployment under test (staging app = host port 3000).
From the repository root:
```
docker run --rm -i -e BASE_URL=http://host.docker.internal:3000 \
  -v "$PWD/monitoring/k6:/scripts" grafana/k6:0.52.0 run /scripts/load-test.js
```
Or target the VM by hostname:
```
docker run --rm -i -e BASE_URL=http://<vm-host>:3000 \
  -v "$PWD/monitoring/k6:/scripts" grafana/k6:0.52.0 run /scripts/load-test.js
```

## Watch it live
Bring up the monitoring stack (`../staging`) alongside and watch request rate and
latency move in Grafana (`http://<vm-host>:3001`) while the test runs - that's the
load test and the dashboards demonstrating each other.
