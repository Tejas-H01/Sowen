# ADR 0001: Modular Monolith in an npm Workspaces TypeScript Monorepo

- **Status:** Accepted
- **Date:** 2026-12-18

## Context
Sowen combines personal task management, deterministic planning engines, focus session tracking, and progression without needing distributed deployment overhead.

## Decision
Adopt an npm-workspaces TypeScript ESM modular monolith (`apps/api`, `apps/web`, `packages/contracts`, `packages/domain`). Express 5 serves `/api/v1/*` and Vite proxies `/api` in development for same-origin production parity.

## Consequences
- Shared Zod contracts and domain rules prevent client/server drift.
- No microservice network latency or deployment complexity.
- Strict workspace ESLint and TypeScript rules are required to preserve module boundaries.
