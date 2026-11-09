# CoffeeMaker Monitoring Stack

A local Prometheus stack that scrapes the app's `/metrics` endpoint.

## Run
```
cd monitoring
docker compose up -d --build
```

## Verify
- App metrics:  http://localhost:3000/metrics
- Prometheus:   http://localhost:9090
  - **Status -> Targets**: the `coffeemaker` target should be **UP**.
  - Try a query in the Graph tab: `up{job="coffeemaker"}` or `http_requests_total`.

## Generate some traffic (so the counters move)
```
curl http://localhost:3000/coffees
curl -X POST http://localhost:3000/order -H "Content-Type: application/json" -d "{\"coffeeId\":1,\"quantity\":2}"
```

## Stop
```
docker compose down       # keep collected data
docker compose down -v    # also wipe the Prometheus volume
```

## What's here
- `docker-compose.yml` - app + Prometheus on one network.
- `prometheus/prometheus.yml` - scrape config (15s interval; targets the app at `coffeemaker:3000`).

Grafana dashboards (Component 3) and k6 load tests (Component 4) are added in follow-up issues.
