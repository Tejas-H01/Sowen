export const REWARD_POLICY = {
  TASK_COMPLETED_XP: 25,
  FOCUS_BASE_XP: 15,
  FOCUS_STEP_SECONDS: 300, // +5 XP per 5m
  FOCUS_STEP_XP: 5,
  FOCUS_MAX_XP_PER_SESSION: 60,
  MIN_QUALIFYING_FOCUS_SECONDS: 60,
  DEEP_WORK_MILESTONE_SECONDS: 45 * 60,
  DEEP_WORK_MILESTONE_XP: 20,
  MANUAL_EFFORT_XP: 0, // Manual logs update insights/effort only to prevent XP farming
} as const;

export interface WorldElementDefinition {
  id: string;
  name: string;
  category: 'vegetation' | 'pathway' | 'water' | 'landmark';
  requiredXp: number;
  requiredLevel: number;
  description: string;
}

export const WORLD_ELEMENT_CATALOG: readonly WorldElementDefinition[] = [
  {
    id: 'seedling_patch',
    name: 'Garden Clearing & Sprout',
    category: 'vegetation',
    requiredXp: 0,
    requiredLevel: 1,
    description: 'Your quiet starting clearing where every completed effort takes root.',
  },
  {
    id: 'wildflowers',
    name: 'Meadow Wildflowers',
    category: 'vegetation',
    requiredXp: 40,
    requiredLevel: 1,
    description: 'Small clusters of blooms representing early focus momentum.',
  },
  {
    id: 'stepping_stones',
    name: 'Stone Pathway',
    category: 'pathway',
    requiredXp: 100,
    requiredLevel: 2,
    description: 'Stepping stones marking steady progress across commitments.',
  },
  {
    id: 'sapling_oak',
    name: 'Young Oak Tree',
    category: 'vegetation',
    requiredXp: 220,
    requiredLevel: 2,
    description: 'A sturdy oak sapling grown through sustained deep work.',
  },
  {
    id: 'creek_pond',
    name: 'Still Creek & Pond',
    category: 'water',
    requiredXp: 400,
    requiredLevel: 3,
    description: 'A calm reflection pool fed by consistent work sessions.',
  },
  {
    id: 'wooden_footbridge',
    name: 'Cedar Footbridge',
    category: 'pathway',
    requiredXp: 650,
    requiredLevel: 3,
    description: 'A handcrafted bridge connecting new areas of your clearing.',
  },
  {
    id: 'ancient_pine',
    name: 'Highland Pine',
    category: 'vegetation',
    requiredXp: 900,
    requiredLevel: 4,
    description: 'A tall evergreen representing enduring personal consistency.',
  },
  {
    id: 'lantern_pavilion',
    name: 'Study Pavilion',
    category: 'landmark',
    requiredXp: 1600,
    requiredLevel: 5,
    description: 'A quiet timber shelter overlooking the entire landscape.',
  },
] as const;

export interface AchievementDefinition {
  id: string;
  title: string;
  description: string;
  requirementText: string;
  xpBonus: number;
}

export const ACHIEVEMENT_CATALOG: readonly AchievementDefinition[] = [
  {
    id: 'first_task_completed',
    title: 'First Root',
    description: 'Completed your first personal task.',
    requirementText: 'Complete 1 task',
    xpBonus: 25,
  },
  {
    id: 'five_tasks_completed',
    title: 'Steady Momentum',
    description: 'Completed 5 personal tasks.',
    requirementText: 'Complete 5 tasks',
    xpBonus: 50,
  },
  {
    id: 'first_focus_session',
    title: 'Quiet Hour',
    description: 'Completed your first timed focus session (1+ minute).',
    requirementText: 'Finish 1 timed focus session',
    xpBonus: 25,
  },
  {
    id: 'deep_work_45',
    title: 'Deep Immersion',
    description: 'Completed a 45+ minute Deep Work session.',
    requirementText: 'Finish a Deep Work session of 45m+',
    xpBonus: 40,
  },
  {
    id: 'cumulative_focus_2h',
    title: 'Two Hours Cultivated',
    description: 'Accumulated 2 hours of timed focus effort.',
    requirementText: 'Reach 120 minutes of timed focus',
    xpBonus: 60,
  },
  {
    id: 'productive_days_3',
    title: 'Sustainable Rhythm',
    description: 'Recorded productive activity on 3 distinct days without streak penalties.',
    requirementText: 'Be productive on 3 distinct days',
    xpBonus: 50,
  },
  {
    id: 'dependency_chain_cleared',
    title: 'Pathfinder',
    description: 'Completed a task after resolving its prerequisite chain.',
    requirementText: 'Complete a task that had prerequisites',
    xpBonus: 40,
  },
] as const;

export interface ProgressionSummary {
  totalXp: number;
  level: number;
  currentLevelMinXp: number;
  nextLevelXp: number;
  progressRatio: number;
  unlockedElementIds: string[];
}

export function computeLevelFromXp(totalXp: number): number {
  const safeXp = Math.max(0, Math.floor(totalXp));
  return Math.floor(Math.sqrt(safeXp / 100)) + 1;
}

export function getXpThresholdForLevel(level: number): number {
  const l = Math.max(1, Math.floor(level));
  return (l - 1) * (l - 1) * 100;
}

export function computeProgressionSummary(totalXp: number): ProgressionSummary {
  const safeXp = Math.max(0, Math.floor(totalXp));
  const level = computeLevelFromXp(safeXp);
  const currentLevelMinXp = getXpThresholdForLevel(level);
  const nextLevelXp = getXpThresholdForLevel(level + 1);
  const span = Math.max(1, nextLevelXp - currentLevelMinXp);
  const progressRatio = Math.min(1, Math.max(0, (safeXp - currentLevelMinXp) / span));

  const unlockedElementIds = WORLD_ELEMENT_CATALOG.filter(
    (el) => safeXp >= el.requiredXp && level >= el.requiredLevel,
  ).map((el) => el.id);

  return {
    totalXp: safeXp,
    level,
    currentLevelMinXp,
    nextLevelXp,
    progressRatio: Math.round(progressRatio * 1000) / 1000,
    unlockedElementIds,
  };
}

export function computeFocusSessionXp(
  mode: 'pomodoro' | 'deep_work' | 'stopwatch' | 'manual',
  actualEffortSeconds: number,
): { baseXp: number; deepWorkMilestoneXp: number } {
  if (mode === 'manual') {
    return { baseXp: REWARD_POLICY.MANUAL_EFFORT_XP, deepWorkMilestoneXp: 0 };
  }
  if (actualEffortSeconds < REWARD_POLICY.MIN_QUALIFYING_FOCUS_SECONDS) {
    return { baseXp: 0, deepWorkMilestoneXp: 0 };
  }
  const steps = Math.floor(actualEffortSeconds / REWARD_POLICY.FOCUS_STEP_SECONDS);
  const baseXp = Math.min(
    REWARD_POLICY.FOCUS_MAX_XP_PER_SESSION,
    REWARD_POLICY.FOCUS_BASE_XP + steps * REWARD_POLICY.FOCUS_STEP_XP,
  );
  const deepWorkMilestoneXp =
    mode === 'deep_work' && actualEffortSeconds >= REWARD_POLICY.DEEP_WORK_MILESTONE_SECONDS
      ? REWARD_POLICY.DEEP_WORK_MILESTONE_XP
      : 0;

  return { baseXp, deepWorkMilestoneXp };
}
