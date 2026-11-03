
# COFFEE PROJECT 

Assumes that you have `npm` / `node` installed.

## App

```
npm install express axios
```

```
node app.js
```

```
http://localhost:3000
```

## Tests

```
npm install mocha chai supertest --save-dev
```

```
npm test
```

## Running CoffeeMaker with Docker

### Build the image

```bash
docker build -t coffeemaker:local .
```

### Start the container

```bash
docker run -d --name coffeemaker-test -p 3000:3000 coffeemaker:local
```

The application is available at http://localhost:3000.

### Verify the deployment

Check the container status:

```bash
docker ps
```

Check application health:

```bash
curl -i http://localhost:3000/health
```

Check available coffees:

```bash
curl -i http://localhost:3000/coffees
```

Place a test order:

```bash
curl -i -X POST http://localhost:3000/order \
  -H "Content-Type: application/json" \
  -d '{"coffeeId":1,"quantity":2}'
```

Retrieve orders:

```bash
curl -i http://localhost:3000/orders
```

### View logs

```bash
docker logs coffeemaker-test
```

### Stop and remove the container

```bash
docker stop coffeemaker-test
docker rm coffeemaker-test
```

The image uses Node.js 22, installs production dependencies only, runs as a non-root user, ships without a package manager, and includes a Docker health check using `/health`.

Note: Orders are stored in memory and are lost when the container is recreated.

## Security scanning

Every pull request into `dev` or `main` runs CodeQL static analysis, an `npm audit`
dependency audit, and a Trivy scan of the container image and the repository.

See [docs/security-gates.md](docs/security-gates.md) for the severity thresholds
that block a merge, how to reproduce each check locally, and the process for
requesting an exception.


