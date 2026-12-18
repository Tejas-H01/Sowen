# Security Architecture

## Implemented Controls
- **Password Storage:** Node.js `crypto.scrypt` (`N=16384, r=8, p=1`, 16-byte random salt, 64-byte derived key, `crypto.timingSafeEqual`). Missing-email login performs dummy scrypt work and returns generic `401 Invalid email or password`.
- **Token & Session Design (Option A):**
  - Short-lived `HS256` access JWT stored strictly in Zustand memory.
  - Rotating opaque refresh token in `HttpOnly`, `SameSite=Lax`, `path=/api/v1/auth` cookie (`sowen_refresh`), persisted as `SHA-256` hash in `auth_sessions` with `familyId` reuse detection.
  - Password changes and `logout-all` revoke all active sessions for the user.
- **CSRF & Origin Protection:** Cookie-authenticated endpoints (`/auth/refresh`, `/auth/logout`) validate `Origin`/`Referer` against `CORS_ORIGIN` and compare `sowen_csrf` cookie against `X-CSRF-Token` via `timingSafeEqual`.
- **Ownership & Prohibition Enforcement:** Every private collection (`tasks`, `work_sessions`, `availability_rules`, `availability_exceptions`, `planned_blocks`, `reward_events`, `user_worlds`, `user_achievements`, `sync_operations`) scopes queries exclusively by `req.auth.userId`. Client-supplied `userId`/`ownerId` properties are rejected by `.strict()` Zod schemas. No admin roles, task sharing, or multi-user visibility exist.
- **Concurrency, Idempotency & Data Hygiene:** Optimistic `version` checks on mutable documents, per-user transactional `graphRevision` on dependency edges, overlap-checked planned block transactions, unique idempotency keys on `reward_events` and `sync_operations`, RFC 4180 + formula-prefix neutralization on CSV exports, Express-5-safe `$`/`.` sanitization, rate limiting, and Pino secret redaction.
