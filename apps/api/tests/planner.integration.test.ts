import { MongoMemoryReplSet } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { createLogger } from '../src/config/logger.js';
import { AuthSessionModel } from '../src/models/AuthSession.model.js';
import { AvailabilityRuleModel } from '../src/models/AvailabilityRule.model.js';
import { PlannedBlockModel } from '../src/models/PlannedBlock.model.js';
import { TaskModel } from '../src/models/Task.model.js';
import { UserModel } from '../src/models/User.model.js';

describe('Sowen replica-set MongoDB integration: Recommendations & Planned Blocks', () => {
  let replSet: MongoMemoryReplSet;
  const silentLogger = createLogger('silent');
  const app = createApp({
    corsOrigin: 'http://localhost:5173',
    logger: silentLogger,
    enableRateLimit: false,
    jwtAccessSecret: 'planner-integration-secret-32-chars!',
  });

  beforeAll(async () => {
    replSet = await MongoMemoryReplSet.create({ replSet: { count: 1 } });
    await mongoose.connect(replSet.getUri());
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
      AvailabilityRuleModel.deleteMany({}),
      PlannedBlockModel.deleteMany({}),
    ]);
  });

  it('generates recommendations, approves schedule atomically, prevents overlaps, and enforces ownership', async () => {
    const regA = await request(app).post('/api/v1/auth/register').send({
      email: 'plan-a@example.com',
      password: 'Password123!',
      displayName: 'Plan A',
      timezone: 'UTC',
    });
    const tokenA = regA.body.data.accessToken as string;

    const regB = await request(app).post('/api/v1/auth/register').send({
      email: 'plan-b@example.com',
      password: 'Password123!',
      displayName: 'Plan B',
      timezone: 'UTC',
    });
    const tokenB = regB.body.data.accessToken as string;

    // Make every day available 08:00-18:00 UTC for User A
    await request(app)
      .put('/api/v1/availability/policy')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        weeklySchedule: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({
          weekday,
          windows: [{ startTime: '08:00', endTime: '18:00' }],
        })),
        bufferMinutesPerHour: 0,
        defaultBreakMinutes: 5,
      })
      .expect(200);

    const t1Res = await request(app)
      .post('/api/v1/tasks')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        title: 'Urgent API task',
        priority: 'high',
        originalEstimateMinutes: 45,
        dueAt: new Date(Date.now() + 6 * 60 * 60_000).toISOString(),
      });
    const t1Id = t1Res.body.data.task.id as string;

    // Recommendations include t1
    const recRes = await request(app)
      .get('/api/v1/planner/recommendations')
      .set('Authorization', `Bearer ${tokenA}`);
    expect(recRes.status).toBe(200);
    expect(recRes.body.data.recommendations[0].taskId).toBe(t1Id);

    // Suggest schedule and approve batch
    const schedRes = await request(app)
      .get('/api/v1/planner/schedule/suggest?horizonDays=3')
      .set('Authorization', `Bearer ${tokenA}`);
    expect(schedRes.status).toBe(200);
    const suggestedBlocks = schedRes.body.data.suggestedBlocks;
    expect(suggestedBlocks.length).toBeGreaterThanOrEqual(1);

    const batchRes = await request(app)
      .post('/api/v1/planner/blocks/batch')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        blocks: suggestedBlocks.map((b: { taskId: string; startAt: string; endAt: string; reason: string }) => ({
          taskId: b.taskId,
          startAt: b.startAt,
          endAt: b.endAt,
          source: 'suggested',
          notes: b.reason,
        })),
      });
    expect(batchRes.status).toBe(201);
    const approvedBlock = batchRes.body.data.blocks[0];

    // Overlapping block rejected with 409 CONFLICT
    const overlapRes = await request(app)
      .post('/api/v1/planner/blocks')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        taskId: t1Id,
        startAt: approvedBlock.startAt,
        endAt: approvedBlock.endAt,
        source: 'manual',
      });
    expect(overlapRes.status).toBe(409);

    // User B cannot approve a block on User A's task or delete User A's block
    const crossCreate = await request(app)
      .post('/api/v1/planner/blocks')
      .set('Authorization', `Bearer ${tokenB}`)
      .send({
        taskId: t1Id,
        startAt: new Date(Date.now() + 24 * 60 * 60_000).toISOString(),
        endAt: new Date(Date.now() + 25 * 60 * 60_000).toISOString(),
      });
    expect(crossCreate.status).toBe(404);

    const crossDelete = await request(app)
      .delete(`/api/v1/planner/blocks/${approvedBlock.id}`)
      .set('Authorization', `Bearer ${tokenB}`);
    expect(crossDelete.status).toBe(404);
  });
});
