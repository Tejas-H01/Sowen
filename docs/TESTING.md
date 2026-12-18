# Testing Strategy

## Automated Test Coverage
All suites run deterministically via `npm test` (`vitest run` with sequential file execution configured for local disk constraints):

- **Pure Domain Unit Tests (`packages/domain/tests/`):**
  - `domain.test.ts`: Timezone calendar boundaries and timestamp-based timer math.
  - `estimation.test.ts`, `dependencies.test.ts`, `availability.test.ts`, `recommendations.test.ts`, `recovery.test.ts`, `progression.test.ts`, `insights.test.ts`: Fixed `now: Date` deterministic engine tests.
- **Shared Contracts (`packages/contracts/tests/contracts.test.ts`):** Strict Zod schema validation across auth, tasks, categories, UUIDs, and timezones.
- **API Liveness, Readiness & HTTP Hardening (`apps/api/tests/system.test.ts`):** Supertest health/readiness (`200`/`503`), CORS, headers, and config validation.
- **Isolated Real MongoDB (`MongoMemoryServer`) Integration Tests (`apps/api/tests/`):**
  - `auth-and-tasks.integration.test.ts`: Full auth lifecycle, token rotation/revocation, CSRF, task CRUD, dashboard/timezone calculations, and cross-user rejection.
  - `focus.integration.test.ts`: Single active/paused session enforcement, pause/resume/finish idempotency, Pomodoro break exclusion, manual effort validation, and cross-user rejection.
  - `estimation.integration.test.ts`, `availability.integration.test.ts`, `world.integration.test.ts`, `insights-and-exports.integration.test.ts`, `sync.integration.test.ts`: Real DB verification of calibration, capacity feasibility, idempotent rewards, CSV formula escaping, offline replay/conflicts, and ownership boundaries.
- **Replica-Set Transactional (`MongoMemoryReplSet`) Tests (`apps/api/tests/`):**
  - `dependencies.integration.test.ts`: Concurrent opposite dependency edge race prevention, deleted prerequisites, and cross-user rejection.
  - `planner.integration.test.ts`: Recommendation filtering, atomic schedule approval, overlap prevention (`409`), and cross-user rejection.
  - `recovery.integration.test.ts`: Approval-gated overdue reschedule and atomic task splits.
  - `cross-module.integration.test.ts`: End-to-end connected pipeline verification across all modules plus User B isolation.
- **Frontend Offline IndexedDB Tests (`apps/web/tests/offlineDb.test.ts`):** `fake-indexeddb/auto` verification of Dexie CRUD, optimistic version chaining, search/filtering, outbox counting, multi-user DB separation, and logout deletion.

## Live & Browser Verification Notes
- Isolated integration tests run against in-memory MongoDB (`MongoMemoryServer` / `MongoMemoryReplSet`), never mutating development Atlas data.
- Interactive headless Chrome DevTools browser automation was blocked by environment permissions; manual UI walkthrough steps are documented in the completion report.
