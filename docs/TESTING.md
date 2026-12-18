# Testing Strategy

## Implemented (Phase 1.1)
- **Vitest** configured across `packages/*` and `apps/*`.
- **Unit Tests:** `@sowen/contracts` schema/category/UUID/timezone validation; `@sowen/domain` deterministic timezone classification and timestamp focus math.
- **API Integration Tests (Supertest):** Liveness (`/api/v1/health`), readiness (`/api/v1/ready` connected `200` and unavailable `503`), 404 envelope, CORS rejection (`403`), security headers, and env placeholder rejection.

## Planned Testing (Phase 1.2–3)
- **P0 Integration Tests:** Real MongoDB tests covering registration, login, token rotation/revocation, CSRF/Origin checks, task CRUD, search/filtering, and **cross-user ownership rejection (403/404)**.
- **P1 Domain Unit Tests:** Exhaustive deterministic tests for Estimation, Dependency DAG, Feasibility, and Recommendation engines with fixed `now: Date`.
- **P2 E2E Tests (Playwright):** Critical browser journeys in `tests/e2e/`.
