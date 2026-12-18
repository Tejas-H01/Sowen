# Gamification & Growth Design

## Status
- **Implemented (Milestone F):** Private SVG personal landscape (`My World`), deterministic level/element progression in `@sowen/domain/src/progression.ts`, and server-authoritative `reward_events`, `user_worlds`, and `user_achievements` persistence.

## Reward Policy (`REWARD_POLICY`)
- **Task Completion:** `+25 XP` idempotently per task (`task_completed:<taskId>`). Reopening and re-completing a task mints `0` additional XP.
- **Timed Focus Completion:** `>= 60s` earns `15 XP + 5 XP per 5m`, capped at `60 XP` per session (`focus_completed:<sessionId>`). Deep Work sessions `>= 45m` add a `+20 XP` milestone bonus (`deep_work_milestone:<sessionId>`).
- **Manual Effort Farming Prevention:** Manually logged effort updates insights and task effort totals but intentionally awards `0 XP`.
- **Achievements (`ACHIEVEMENT_CATALOG`):** Evaluated server-side (`first_task_completed`, `five_tasks_completed`, `first_focus_session`, `deep_work_45`, `cumulative_focus_2h`, `productive_days_3`, `dependency_chain_cleared`), each with unique `{ userId, achievementId }` constraints.
- **Level & World Unlocks:** `level = floor(sqrt(totalXp / 100)) + 1`. Unlocks staged SVG garden elements (`seedling_patch`, `wildflowers`, `stepping_stones`, `sapling_oak`, `creek_pond`, `wooden_footbridge`, `ancient_pine`, `lantern_pavilion`). No streak penalties, public rankings, or client XP mutations.
