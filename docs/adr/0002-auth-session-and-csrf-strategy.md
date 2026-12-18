# ADR 0002: Authentication Option A, scrypt Hashing, and CSRF/Origin Controls

- **Status:** Accepted (To be implemented in Phase 1.2)
- **Date:** 2026-12-18

## Context
We need secure multi-user session management on Windows/Node 24 without native C++ build fragility and with minimal CSRF surface.

## Decision
- Hash passwords using Node.js built-in `crypto.scrypt` with per-user salts and timing-safe comparison.
- Store short-lived access JWTs in memory (`Authorization: Bearer`) and issue rotating `HttpOnly`, `SameSite=Lax` refresh cookies whose `SHA-256` hashes are stored in `auth_sessions`.
- Protect cookie-authenticated endpoints (`/auth/refresh`, `/auth/logout`) with strict `Origin` validation and CSRF header verification.

## Consequences
- Eliminates native `bcrypt`/`argon2` build issues on Node 24.
- Supports immediate session revocation and logout-all via `auth_sessions`.
- Refresh cookie rotation requires an online `/auth/refresh` round-trip after page reload.
