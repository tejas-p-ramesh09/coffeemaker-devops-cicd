
# CoffeeMaker Baseline Verification

## Environment
- Application: CoffeeMaker (Node.js/Express)
- Node.js: v25.8.2
- npm: 11.11.1
- Platform: macOS

## Dependency Installation
Initial `npm install` failed because
`eslint-plugin-no-unsanitized@4.1.5` requires ESLint 9
or 10, while the project uses ESLint 8.

Pinned `eslint-plugin-no-unsanitized` to version 4.1.4.
Dependency installation then completed successfully.

npm reported 31 dependency vulnerabilities:
- Low: 4
- Moderate: 26
- High: 1

Security remediation will be handled separately.

## Automated Tests
- Test framework: Jest/Supertest
- Test suites: 1 passed
- Tests: 4 passed
- Reported coverage: 100% for statements, branches,
  functions, and lines

Jest currently uses `--forceExit`. The application starts
an HTTP server during testing, which should be cleaned up
in a later test-configuration improvement.

## Local API Verification
| Endpoint | Result |
|---|---|
| GET /coffees | 200 OK |
| POST /order | 201 Created |
| GET /orders | 200 OK |
| POST /order with invalid coffee ID | 400 Bad Request |

A test order for two Lattes returned a total of $10.

## Known Limitations
- Orders are stored in memory and do not persist after
  server restarts.
- The starter application does not yet expose `/health`
  or `/metrics` endpoints.
- Deployment and CI/CD configurations are not yet implemented.
