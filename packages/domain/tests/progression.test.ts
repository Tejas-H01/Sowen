import { describe, expect, it } from 'vitest';
import {
  REWARD_POLICY,
  computeFocusSessionXp,
  computeLevelFromXp,
  computeProgressionSummary,
} from '../src/index.js';

describe('@sowen/domain progression & reward policy', () => {
  it('computes deterministic levels, progress ratios, and unlocked world elements', () => {
    const start = computeProgressionSummary(0);
    expect(start.level).toBe(1);
    expect(start.unlockedElementIds).toEqual(['seedling_patch']);

    const level2 = computeProgressionSummary(100);
    expect(level2.level).toBe(2);
    expect(level2.unlockedElementIds).toContain('stepping_stones');

    expect(computeLevelFromXp(400)).toBe(3);
    expect(computeLevelFromXp(900)).toBe(4);
    expect(computeLevelFromXp(1600)).toBe(5);
  });

  it('awards zero XP to manual effort and sub-minute sessions, and caps session XP', () => {
    expect(computeFocusSessionXp('manual', 60 * 60)).toEqual({
      baseXp: REWARD_POLICY.MANUAL_EFFORT_XP,
      deepWorkMilestoneXp: 0,
    });

    expect(computeFocusSessionXp('stopwatch', 45)).toEqual({
      baseXp: 0,
      deepWorkMilestoneXp: 0,
    });

    expect(computeFocusSessionXp('deep_work', 60 * 60)).toEqual({
      baseXp: REWARD_POLICY.FOCUS_MAX_XP_PER_SESSION,
      deepWorkMilestoneXp: REWARD_POLICY.DEEP_WORK_MILESTONE_XP,
    });
  });
});
