import { z } from 'zod';

export const WorldElementDtoSchema = z.object({
  id: z.string(),
  name: z.string(),
  category: z.enum(['vegetation', 'pathway', 'water', 'landmark']),
  requiredXp: z.number().int().min(0),
  requiredLevel: z.number().int().min(1),
  description: z.string(),
  unlocked: z.boolean(),
});

export type WorldElementDto = z.infer<typeof WorldElementDtoSchema>;

export const AchievementDtoSchema = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string(),
  requirementText: z.string(),
  xpBonus: z.number().int().min(0),
  unlocked: z.boolean(),
  unlockedAt: z.iso.datetime().nullable(),
});

export type AchievementDto = z.infer<typeof AchievementDtoSchema>;

export const RewardEventDtoSchema = z.object({
  id: z.string(),
  sourceType: z.enum(['task_completed', 'focus_completed', 'deep_work_milestone', 'achievement']),
  xpAmount: z.number().int().min(0),
  description: z.string(),
  createdAt: z.iso.datetime(),
});

export type RewardEventDto = z.infer<typeof RewardEventDtoSchema>;

export const UserWorldStateDataSchema = z.object({
  totalXp: z.number().int().min(0),
  level: z.number().int().min(1),
  currentLevelMinXp: z.number().int().min(0),
  nextLevelXp: z.number().int().min(1),
  progressRatio: z.number().min(0).max(1),
  productiveDaysCount: z.number().int().min(0),
  elements: z.array(WorldElementDtoSchema),
  achievements: z.array(AchievementDtoSchema),
  recentRewards: z.array(RewardEventDtoSchema),
});

export type UserWorldStateData = z.infer<typeof UserWorldStateDataSchema>;
