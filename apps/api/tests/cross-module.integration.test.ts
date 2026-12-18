import { MongoMemoryReplSet } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { createLogger } from '../src/config/logger.js';
import { AuthSessionModel } from '../src/models/AuthSession.model.js';
import { AvailabilityExceptionModel } from '../src/models/AvailabilityException.model.js';
import { AvailabilityRuleModel } from '../src/models/AvailabilityRule.model.js';
import { PlannedBlockModel } from '../src/models/PlannedBlock.model.js';
import { RewardEventModel } from '../src/models/RewardEvent.model.js';
import { SyncOperationModel } from '../src/models/SyncOperation.model.js';
import { TaskModel } from '../src/models/Task.model.js';
import { UserAchievementModel } from '../src/models/UserAchievement.model.js';
import { UserModel } from '../src/models/User.model.js';
import { UserWorldModel } from '../src/models/UserWorld.model.js';
import { WorkSessionModel } from '../src/models/WorkSession.model.js';
import { finishFocusSession, startFocusSession } from '../src/services/focus.service.js';

describe('Sowen cross-module replica-set integration: Complete Product Pipeline', () => {
  let replSet: MongoMemoryReplSet;
  const silentLogger = createLogger('silent');
  const app = createApp({
    corsOrigin: 'http://localhost:5173',
    logger: silentLogger,
    enableRateLimit: false,
    jwtAccessSecret: 'cross-module-secret-32-chars-ok!',
  });

  beforeAll(async () => {
    replSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
    await mongoose.connect(replSet.getUri());
    await Promise.all([
      UserModel.syncIndexes(),
      TaskModel.syncIndexes(),
      WorkSessionModel.syncIndexes(),
      PlannedBlockModel.syncIndexes(),
      RewardEventModel.syncIndexes(),
      UserAchievementModel.syncIndexes(),
      UserWorldModel.syncIndexes(),
      SyncOperationModel.syncIndexes(),
    ]);
  }, 120_000);

  afterAll(async () => {
    await mongoose.disconnect();
    if (replSet) {
      await replSet.stop();
    }
  });

  beforeEach(async () => {
    await Promise.all([
      UserModel.deleteMany({}),
      AuthSessionModel.deleteMany({}),
      TaskModel.deleteMany({}),
      WorkSessionModel.deleteMany({}),
      AvailabilityRuleModel.deleteMany({}),
      AvailabilityExceptionModel.deleteMany({}),
      PlannedBlockModel.deleteMany({}),
      RewardEventModel.deleteMany({}),
      UserAchievementModel.deleteMany({}),
      UserWorldModel.deleteMany({}),
      SyncOperationModel.deleteMany({}),
    ]);
  });

  it('connects Tasks -> Focus -> Estimation -> Dependencies -> Feasibility -> Schedule -> Recovery -> World -> Insights -> Sync -> Isolation', async () => {
    const regA = await request(app).post('/api/v1/auth/register').send({
      email: 'flow-a@example.com',
      password: 'Password123!',
      displayName: 'Flow User A',
      timezone: 'UTC',
    });
    const tokenA = regA.body.data.accessToken as string;
    const userAId = regA.body.data.user.id as string;

    const regB = await request(app).post('/api/v1/auth/register').send({
      email: 'flow-b@example.com',
      password: 'Password123!',
      displayName: 'Flow User B',
      timezone: 'UTC',
    });
    const tokenB = regB.body.data.accessToken as string;

    // 1. Seed 3 completed historical Work tasks averaging 1.5x original estimates
    for (let i = 0; i < 3; i++) {
      const hTask = await request(app)
        .post('/api/v1/tasks')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          title: `Historical Work ${i + 1}`,
          category: 'Work',
          priority: 'medium',
          originalEstimateMinutes: 30,
        });
      const hId = hTask.body.data.task.id as string;
      const hVer = hTask.body.data.task.version as number;
      await request(app)
        .post('/api/v1/focus-sessions/manual')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          taskId: hId,
          durationMinutes: 45,
          workedAt: new Date(Date.now() - 120_000).toISOString(),
        });
      await request(app)
        .post(`/api/v1/tasks/${hId}/complete`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({ version: hVer });
    }

    // 2. Create prerequisite & dependent tasks + one overdue task
    const prereqRes = await request(app)
      .post('/api/v1/tasks')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        title: 'Design core API schema',
        category: 'Work',
        priority: 'high',
        originalEstimateMinutes: 40,
        dueAt: new Date(Date.now() + 8 * 60 * 60_000).toISOString(),
      });
    const prereq = prereqRes.body.data.task;
    // Historical 1.5x ratio calibrates 40m -> 60m adjusted estimate without overwriting 40m original
    expect(prereq.originalEstimateMinutes).toBe(40);
    expect(prereq.estimation.suggestedAdjustedMinutes).toBe(60);

    const depRes = await request(app)
      .post('/api/v1/tasks')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        title: 'Implement REST endpoints',
        category: 'Work',
        priority: 'high',
        originalEstimateMinutes: 40,
        dueAt: new Date(Date.now() + 24 * 60 * 60_000).toISOString(),
      });
    const depTask = depRes.body.data.task;

    const overdueRes = await request(app)
      .post('/api/v1/tasks')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        title: 'Overdue cleanup backlog',
        category: 'Personal',
        priority: 'low',
        originalEstimateMinutes: 30,
        dueAt: new Date(Date.now() - 4 * 60 * 60_000).toISOString(),
      });
    expect(overdueRes.status).toBe(201);

    // 3. Link dependency: depTask depends on prereq
    const linkRes = await request(app)
      .post(`/api/v1/tasks/${depTask.id}/dependencies`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ prerequisiteTaskId: prereq.id });
    expect(linkRes.status).toBe(200);
    expect(linkRes.body.data.isBlocked).toBe(true);

    const depAfterLink = await request(app)
      .get(`/api/v1/tasks/${depTask.id}`)
      .set('Authorization', `Bearer ${tokenA}`);

    // Blocked dependent task cannot be completed before prerequisite
    const blockedComplete = await request(app)
      .post(`/api/v1/tasks/${depTask.id}/complete`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ version: depAfterLink.body.data.task.version });
    expect(blockedComplete.status).toBe(409);

    // 4. Configure daily availability (08:00-20:00 UTC) and inspect feasibility + recommendations
    await request(app)
      .put('/api/v1/availability/policy')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        weeklySchedule: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({
          weekday,
          windows: [{ startTime: '08:00', endTime: '20:00' }],
        })),
        bufferMinutesPerHour: 0,
        defaultBreakMinutes: 5,
      })
      .expect(200);

    const recRes = await request(app)
      .get('/api/v1/planner/recommendations')
      .set('Authorization', `Bearer ${tokenA}`);
    expect(recRes.status).toBe(200);
    const recTaskIds = (recRes.body.data.recommendations as Array<{ taskId: string }>).map(
      (r) => r.taskId,
    );
    expect(recTaskIds).toContain(prereq.id);
    expect(recTaskIds).not.toContain(depTask.id); // Blocked tasks must stay out of actionable recs

    // 5. Suggest & approve a planned work block (distinct from work sessions)
    const schedRes = await request(app)
      .get('/api/v1/planner/schedule/suggest?horizonDays=3')
      .set('Authorization', `Bearer ${tokenA}`);
    expect(schedRes.status).toBe(200);
    expect(schedRes.body.data.suggestedBlocks.length).toBeGreaterThanOrEqual(1);

    const firstBlock = schedRes.body.data.suggestedBlocks[0];
    await request(app)
      .post('/api/v1/planner/blocks/batch')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        blocks: [
          {
            taskId: firstBlock.taskId,
            startAt: firstBlock.startAt,
            endAt: firstBlock.endAt,
            source: 'suggested',
          },
        ],
      })
      .expect(201);

    // 6. Execute a real timer-based focus session on prereq (20 minutes ago -> now)
    const t0 = new Date(Date.now() - 20 * 60_000);
    const started = await startFocusSession(
      userAId,
      { mode: 'deep_work', taskId: prereq.id, plannedDurationMinutes: 30, notes: '' },
      t0,
    );
    const finished = await finishFocusSession(
      userAId,
      started.id,
      { version: started.version },
      new Date(t0.getTime() + 20 * 60_000),
    );
    expect(finished.actualEffortSeconds).toBe(20 * 60);

    // Planned block did NOT alter work session count; completing prereq unblocks depTask
    const prereqLatest = await request(app)
      .get(`/api/v1/tasks/${prereq.id}`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(prereqLatest.body.data.task.actualEffortMinutes).toBe(20);

    const compPrereq = await request(app)
      .post(`/api/v1/tasks/${prereq.id}/complete`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ version: prereqLatest.body.data.task.version });
    expect(compPrereq.status).toBe(200);

    // Dependent task is now unblocked and can be completed
    const depLatest = await request(app)
      .get(`/api/v1/tasks/${depTask.id}`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(depLatest.body.data.task.dependencies.isBlocked).toBe(false);

    const compDep = await request(app)
      .post(`/api/v1/tasks/${depTask.id}/complete`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ version: depLatest.body.data.task.version });
    expect(compDep.status).toBe(200);

    // 7. Recovery analysis detects the overdue backlog task without mutating it
    const recoveryRes = await request(app)
      .get('/api/v1/planner/recovery')
      .set('Authorization', `Bearer ${tokenA}`);
    expect(recoveryRes.status).toBe(200);
    expect(recoveryRes.body.data.overdueCount).toBe(1);

    // 8. World progression reflects verified completions, focus, and dependency chain
    const worldRes = await request(app)
      .get('/api/v1/world')
      .set('Authorization', `Bearer ${tokenA}`);
    expect(worldRes.status).toBe(200);
    expect(worldRes.body.data.totalXp).toBeGreaterThan(0);
    const unlockedIds = (
      worldRes.body.data.achievements as Array<{ id: string; unlocked: boolean }>
    )
      .filter((a) => a.unlocked)
      .map((a) => a.id);
    expect(unlockedIds).toContain('first_task_completed');
    expect(unlockedIds).toContain('five_tasks_completed');
    expect(unlockedIds).toContain('first_focus_session');
    expect(unlockedIds).toContain('dependency_chain_cleared');

    // 9. Insights & private export & sync pull reflect consistent persisted state
    const insightsRes = await request(app)
      .get('/api/v1/insights?days=7')
      .set('Authorization', `Bearer ${tokenA}`);
    expect(insightsRes.status).toBe(200);
    expect(insightsRes.body.data.completedTasksInRange).toBe(5);
    expect(insightsRes.body.data.totalTimerSeconds).toBe(20 * 60);
    expect(insightsRes.body.data.totalManualSeconds).toBe(3 * 45 * 60);

    const exportJsonRes = await request(app)
      .get('/api/v1/exports/json')
      .set('Authorization', `Bearer ${tokenA}`);
    expect(exportJsonRes.status).toBe(200);
    const parsedExport = JSON.parse(exportJsonRes.text);
    expect(parsedExport.plannedBlocks).toHaveLength(1);
    expect(parsedExport.workSessions).toHaveLength(4);

    const syncPullRes = await request(app)
      .get('/api/v1/sync/tasks/pull')
      .set('Authorization', `Bearer ${tokenA}`);
    expect(syncPullRes.status).toBe(200);
    expect(syncPullRes.body.data.tasks.length).toBeGreaterThanOrEqual(6);

    // 10. Strict cross-user isolation check across modules for User B
    await request(app)
      .get(`/api/v1/tasks/${prereq.id}`)
      .set('Authorization', `Bearer ${tokenB}`)
      .expect(404);
    await request(app)
      .post(`/api/v1/tasks/${depTask.id}/dependencies`)
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ prerequisiteTaskId: prereq.id })
      .expect(404);
    const worldB = await request(app)
      .get('/api/v1/world')
      .set('Authorization', `Bearer ${tokenB}`)
      .expect(200);
    expect(worldB.body.data.totalXp).toBe(0);
  });
});
