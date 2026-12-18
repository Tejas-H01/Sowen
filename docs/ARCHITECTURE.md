# System Architecture

## Implemented (Phase 1.1)
- **Monorepo (`npm workspaces`):** `apps/api`, `apps/web`, `packages/contracts`, `packages/domain`.
- **Backend (`apps/api`):** Express 5 + TypeScript ESM, `app.ts` / `server.ts` separation, Zod env validation, Mongoose connection manager, graceful shutdown, Helmet, strict CORS, 100 KB body limits, `$`/`.` body sanitization, Pino redacted logging, `GET /api/v1/health` (liveness), and `GET /api/v1/ready` (MongoDB ping readiness).
- **Frontend (`apps/web`):** React 19 + Vite + Tailwind CSS v4 + React Router + TanStack Query, `/api` dev proxy, accessible `AppShell` with all 8 primary routes (`/today` default).
- **Shared Packages:** `@sowen/contracts` (Zod envelopes, categories, UUID/timezone validators) and `@sowen/domain` (pure time/timezone & timestamp focus math helpers).

## Approved Architectural Rules
- **Modular Monolith Layering (Future Feature Modules):** HTTP Controllers -> Application Services -> Persistence Repositories (Mongoose) + Pure Domain (`@sowen/domain`).
- **Domain Independence:** ESLint `no-restricted-imports` enforces zero imports from React, Express, Mongoose, MongoDB, or Zod inside `packages/domain`.
- **Timestamps & Timezones:** Persist timestamps in UTC; evaluate calendar boundaries (`Today`, `Upcoming`, availability) in the user's explicit IANA timezone.
- **Same-Origin Production / Vite Proxy Dev:** Frontend calls `/api/v1/*` uniformly.
