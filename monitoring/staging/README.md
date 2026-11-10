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

## Set the Grafana password (required)
The Grafana admin password is NOT committed. Provide it via an env file:
```
cd monitoring/staging
cp .env.example .env     # then edit .env and set a strong GRAFANA_ADMIN_PASSWORD
```
`.env` is gitignored. `docker compose` reads it automatically, and the stack
refuses to start if `GRAFANA_ADMIN_PASSWORD` is unset.

## Run (on the staging VM)
```
cd monitoring/staging
docker compose up -d
```

## Access (localhost only)
The Prometheus and Grafana ports are bound to `127.0.0.1` on the VM, so they are
NOT exposed on the VM's network interfaces. Reach them with an SSH tunnel from
your machine:
```
ssh -L 9090:127.0.0.1:9090 -L 3001:127.0.0.1:3001 <user>@<vm-host>
```
Then open:
- Prometheus: http://localhost:9090  (Status -> Targets: `coffeemaker-staging` = UP)
- Grafana:    http://localhost:3001  (login `admin` / your GRAFANA_ADMIN_PASSWORD)
  - The **CoffeeMaker Overview** dashboard and the Prometheus datasource are
    auto-provisioned.

## Stop
```
docker compose down       # keep data
docker compose down -v    # also wipe the volumes
```

k6 load tests live in `../k6`.
