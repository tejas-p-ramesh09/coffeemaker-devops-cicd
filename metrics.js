// metrics.js
// Prometheus instrumentation for the CoffeeMaker app.
// Exposes a /metrics endpoint that Prometheus scrapes.

const client = require('prom-client');

// A registry holds all the metrics we collect. Prometheus reads from it.
const register = new client.Registry();

// Add a label that tags every metric with the app name (handy in dashboards).
register.setDefaultLabels({ app: 'coffeemaker' });

// 1) Default Node.js metrics: CPU, memory, event-loop lag, etc.
//    One call wires up a whole standard set.
client.collectDefaultMetrics({ register });

// 2) Custom HTTP metrics -------------------------------------------------

// A Counter only ever goes up. This counts total HTTP requests,
// broken down (labeled) by method, route, and status code.
const httpRequestsTotal = new client.Counter({
  name: 'http_requests_total',
  help: 'Total number of HTTP requests',
  labelNames: ['method', 'route', 'status_code'],
  registers: [register],
});

// A Histogram records how long each request took, bucketed by duration.
// Buckets let Prometheus compute percentiles (p50, p95, p99) later.
const httpRequestDuration = new client.Histogram({
  name: 'http_request_duration_seconds',
  help: 'Duration of HTTP requests in seconds',
  labelNames: ['method', 'route', 'status_code'],
  buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5],
  registers: [register],
});

// 3) Middleware: measure every request as it flows through the app -------
function metricsMiddleware(req, res, next) {
  // Start a timer the moment the request arrives.
  const endTimer = httpRequestDuration.startTimer();

  // When the response finishes, record the measurements.
  res.on('finish', () => {
    // Use the matched Express route pattern (e.g. "/order") to keep the
    // number of label values small. Fall back to the raw path if unmatched.
    const route = (req.route && req.route.path) || req.path || 'unknown';
    const labels = {
      method: req.method,
      route,
      status_code: res.statusCode,
    };

    httpRequestsTotal.inc(labels);
    endTimer(labels); // stops the timer and records the duration
  });

  next();
}

// 4) Handler for the /metrics endpoint -----------------------------------
async function metricsHandler(req, res) {
  res.set('Content-Type', register.contentType);
  res.end(await register.metrics());
}

module.exports = { register, metricsMiddleware, metricsHandler };
