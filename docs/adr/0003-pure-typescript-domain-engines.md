# ADR 0003: Pure Framework-Independent TypeScript Domain Package

- **Status:** Accepted
- **Date:** 2026-12-18

## Context
Sowen's intelligence engines (estimation, dependencies, feasibility, recommendations, recovery) and timer math must be deterministically testable and reusable.

## Decision
Isolate domain logic in `packages/domain` with zero runtime dependencies (no React, Express, Mongoose, MongoDB, Zod, or browser globals), enforced by ESLint `no-restricted-imports`. Time-sensitive functions accept explicit `now: Date` and `timeZone: string` inputs.

## Consequences
- Deterministic Vitest unit tests without DB or DOM mocks.
- Clean separation between pure calculations and persistence/concurrency control in `apps/api`.
