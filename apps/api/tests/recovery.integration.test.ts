import { MongoMemoryReplSet } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { createLogger } from '../src/config/logger.js';
import { AuthSessionModel } from '../src/models/AuthSession.model.js';
import { PlannedBlockModel } from '../src/models/PlannedBlock.model.js';
import { TaskModel } from '../src/models/Task.model.js';
import { UserModel } from '../src/models/User.model.js';

describe('Sowen replica-set MongoDB integration: Overdue Recovery Engine', () => {
  let replSet: MongoMemoryReplSet;
  const silentLogger = createLogger('silent');
  const app = createApp({
    corsOrigin: 'http://localhost:5173',
    logger: silentLogger,
    enableRateLimit: false,
    jwtAccessSecret: 'recovery-integration-secret-32-chars!',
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
      PlannedBlockModel.deleteMany({}),
    ]);
  });

  it('reports overdue tasks without auto-mutating them and applies approved reschedule/split actions safely', async () => {
    const regA = await request(app).post('/api/v1/auth/register').send({
      email: 'rec-a@example.com',
      password: 'Password123!',
      displayName: 'Rec A',
      timezone: 'UTC',
    });
    const tokenA = regA.body.data.accessToken as string;

    const regB = await request(app).post('/api/v1/auth/register').send({
      email: 'rec-b@example.com',
      password: 'Password123!',
      displayName: 'Rec B',
      timezone: 'UTC',
    });
    const tokenB = regB.body.data.accessToken as string;

    const pastDue = new Date(Date.now() - 12 * 60 * 60_000).toISOString();
    const tRes = await request(app)
      .post('/api/v1/tasks')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        title: 'Overdue paper',
        originalEstimateMinutes: 120,
        dueAt: pastDue,
      });
    const task = tRes.body.data.task;

    // Generating recovery report never modifies the task
    const reportRes = await request(app)
      .get('/api/v1/planner/recovery')
      .set('Authorization', `Bearer ${tokenA}`);
    expect(reportRes.status).toBe(200);
    expect(reportRes.body.data.overdueCount).toBe(1);

    const checkUnmodified = await request(app)
      .get(`/api/v1/tasks/${task.id}`)
      .set('Authorization', `Bearer ${tokenA}`);
    expect(checkUnmodified.body.data.task.dueAt).toBe(pastDue);

    // Cross-user apply rejected
    const crossApply = await request(app)
      .post('/api/v1/planner/recovery/apply')
      .set('Authorization', `Bearer ${tokenB}`)
      .send({
        action: 'reschedule',
        taskId: task.id,
        version: task.version,
        dueAt: new Date(Date.now() + 24 * 60 * 60_000).toISOString(),
      });
    expect(crossApply.status).toBe(404);

    // Approve split into 2 subtasks atomically
    const splitRes = await request(app)
      .post('/api/v1/planner/recovery/apply')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        action: 'split',
        taskId: task.id,
        version: task.version,
        subtasks: [
          { title: 'Overdue paper — Draft', estimateMinutes: 60 },
          { title: 'Overdue paper — Polish', estimateMinutes: 60 },
        ],
      });
    expect(splitRes.status).toBe(200);

    const listAfterSplit = await request(app)
      .get('/api/v1/tasks')
      .set('Authorization', `Bearer ${tokenA}`);
    expect(listAfterSplit.body.data.items).toHaveLength(2);
  });
});
