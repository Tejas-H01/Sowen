# Security Architecture

## Implemented Controls (Phase 1.2)
- **Password Storage:** Node.js `crypto.scrypt` (`N=16384, r=8, p=1`, 16-byte random salt, 64-byte derived key, `crypto.timingSafeEqual`). Login executes dummy scrypt verification on missing emails and returns generic `401 Invalid email or password`.
- **Token & Session Design (Option A):**
  - Short-lived `HS256` access JWT stored strictly in Zustand memory (never `localStorage`).
  - Rotating opaque refresh token in `HttpOnly`, `SameSite=Lax`, `path=/api/v1/auth` cookie (`sowen_refresh`), persisted as `SHA-256` hash in `auth_sessions` with `familyId` reuse detection.
  - Password changes and `logout-all` revoke all active sessions for the user.
- **CSRF & Origin Protection:** Cookie-authenticated endpoints (`/auth/refresh`, `/auth/logout`) validate `Origin`/`Referer` against `CORS_ORIGIN` and verify a double-submit CSRF cookie (`sowen_csrf`) against `X-CSRF-Token` via `timingSafeEqual`.
- **Ownership Enforcement:** `requireAuth` populates `req.auth.userId` exclusively from verified JWTs + live user lookup. All task queries scope by `{ userId: req.auth.userId, deletedAt: null }`. Strict `.strict()` Zod schemas reject client-supplied `userId`/`ownerId`, and cross-user/nonexistent IDs uniformly return `404 NOT_FOUND`.
- **HTTP & Input Hardening:** Helmet, restricted CORS (`http://localhost:5173` with `strictPort`), `100kb` JSON limits, Express-5-safe recursive `$`/`.` body sanitization, auth & API rate limiting, and Pino log redaction of headers/tokens/passwords/URIs.

## Planned Controls (Future Phases)
- Rate-limiting `/api/v1/sync/*` and concurrency-safe graph mutations when P1/P2 endpoints are introduced.
