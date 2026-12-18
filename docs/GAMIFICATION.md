# Gamification & Growth Design

## Status
- **Implemented (Phase 1.1):** Route placeholder (`/world`) only.
- **Planned (Phase 3):** Lightweight SVG personal environment, `reward_events`, `user_worlds`, and `user_achievements`.

## Architectural Rules
- **Server-Authoritative & Idempotent:** The `reward_events` ledger is the authoritative source of progression. Unique idempotency keys (`{ userId, idempotencyKey }`) guarantee that reopening and repeatedly completing a task cannot generate duplicate rewards.
- **Non-Punitive & Private:** Optional progression with no public leaderboards, no destructive streak resets, and no penalties for breaks.
- **Visual Strategy:** Lightweight procedural or staged SVG landscape (saplings, pathways, trees, landmarks)—no 3D engine.
