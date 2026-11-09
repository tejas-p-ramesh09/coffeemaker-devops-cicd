# CoffeeMaker Monitoring - Staging

Prometheus + Grafana running on the staging VM, observing the **live deployed**
CoffeeMaker container (the SHA-tagged image deployed by the pipeline). This stack
does not build or run its own app - Prometheus scrapes the already-running
`coffeemaker-staging` container, and Grafana visualizes it.

## How it reaches the app
The Ansible deploy publishes the container on the VM host at port 3000. Prometheus
scrapes the app through the host via `host.docker.internal` (mapped to the host
gateway). No change to the app deploy is required.

If `host.docker.internal` is unavailable (older Docker), replace it in
`prometheus.yml` with the docker bridge gateway IP (usually `172.17.0.1`).

## Run (on the staging VM)
```
cd monitoring/staging
docker compose up -d
```

## Access
- Prometheus: http://<vm-host>:9090  (Status -> Targets: `coffeemaker-staging` = UP)
- Grafana:    http://<vm-host>:3001  (login `admin` / `admin`)
  - The **CoffeeMaker Overview** dashboard is auto-provisioned (service up,
    request rate, error rate, p95 latency, per-route rate, p50/p95 latency).
  - The Prometheus datasource is wired automatically.

## Stop
```
docker compose down       # keep data
docker compose down -v    # also wipe the volumes
```

k6 load tests are added in the following commit.
