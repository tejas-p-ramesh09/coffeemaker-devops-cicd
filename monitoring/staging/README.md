# CoffeeMaker Monitoring - Staging

Prometheus running on the staging VM, scraping the **live deployed** CoffeeMaker
container (the SHA-tagged image deployed by the pipeline). Unlike the local stack,
this does not build or run its own app - it observes the already-running
`coffeemaker-staging` container.

## How it reaches the app
The Ansible deploy publishes the container on the VM host at port 3000. Prometheus
runs in its own container and scrapes the app through the host via
`host.docker.internal` (mapped to the host gateway). No change to the app deploy
is required, and the app's Docker network stays untouched.

If `host.docker.internal` is unavailable (older Docker), replace it in
`prometheus.yml` with the docker bridge gateway IP (usually `172.17.0.1`).

## Run (on the staging VM)
```
cd monitoring/staging
docker compose up -d
```

## Verify
- Prometheus: http://<vm-host>:9090
  - **Status -> Targets**: `coffeemaker-staging` should be **UP**.
  - Query `up{job="coffeemaker-staging"}` -> returns 1.

## Stop
```
docker compose down       # keep data
docker compose down -v    # also wipe the volume
```

Grafana dashboards (Component 3) and k6 load tests (Component 4) follow.
