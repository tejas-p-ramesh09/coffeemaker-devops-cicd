import http from 'k6/http';
import { check, sleep } from 'k6';

// Target the live app under test. Override with -e BASE_URL=...
// Staging app is published on the VM host at port 3000.
const BASE_URL = __ENV.BASE_URL || 'http://localhost:3000';

// Optional overrides so the pass/fail gate can be demonstrated without editing
// this file. Defaults reproduce the original test exactly.
//   -e VUS=10      virtual users to ramp to
//   -e HOLD=1m     how long to hold at VUS
//   -e P95_MS=500  p(95) latency limit in milliseconds
const VUS = parseInt(__ENV.VUS || '10', 10);
const HOLD = __ENV.HOLD || '1m';
const P95_MS = parseInt(__ENV.P95_MS || '500', 10);

export const options = {
  stages: [
    { duration: '30s', target: VUS }, // ramp up to VUS virtual users
    { duration: HOLD, target: VUS },  // hold
    { duration: '30s', target: 0 },   // ramp down
  ],
  // Thresholds ARE the pass/fail gate: breach any and k6 exits non-zero.
  thresholds: {
    http_req_failed: ['rate<0.01'],     // under 1% failed requests
    http_req_duration: [`p(95)<${P95_MS}`], // 95th percentile under P95_MS (default 500ms)
    checks: ['rate>0.99'],              // over 99% of checks pass
  },
};

export default function () {
  // 1. Fetch the coffee menu
  const coffeesRes = http.get(`${BASE_URL}/coffees`);
  check(coffeesRes, {
    'GET /coffees is 200': (r) => r.status === 200,
    'GET /coffees returns a non-empty list': (r) => {
      try {
        const body = r.json();
        return Array.isArray(body) && body.length > 0;
      } catch (e) {
        return false;
      }
    },
  });

  // 2. Place an order using a real coffee id from the menu
  let coffeeId = 1;
  try {
    const coffees = coffeesRes.json();
    if (Array.isArray(coffees) && coffees.length > 0) {
      coffeeId = coffees[0].id;
    }
  } catch (e) {
    // fall back to id 1
  }

  const orderRes = http.post(
    `${BASE_URL}/order`,
    JSON.stringify({ coffeeId, quantity: 1 }),
    { headers: { 'Content-Type': 'application/json' } }
  );
  check(orderRes, {
    'POST /order is 201': (r) => r.status === 201,
    'POST /order returns an orderId': (r) => {
      try {
        return r.json('orderId') !== undefined && r.json('orderId') !== null;
      } catch (e) {
        return false;
      }
    },
  });

  sleep(1);
}
