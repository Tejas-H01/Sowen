import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { createLogger } from '../src/config/logger.js';
import { AuthSessionModel } from '../src/models/AuthSession.model.js';
import { TaskModel } from '../src/models/Task.model.js';
import { UserModel } from '../src/models/User.model.js';
import { WorkSessionModel } from '../src/models/WorkSession.model.js';

describe('Sowen isolated MongoDB integration: Adaptive Estimation Engine', () => {
  let mongoServer: MongoMemoryServer;
  const silentLogger = createLogger('silent');
  const app = createApp({
    corsOrigin: 'http://localhost:5173',
    logger: silentLogger,
    enableRateLimit: false,
    jwtAccessSecret: 'estimation-integration-secret-32-chars!',
  });

  beforeAll(async () => {
    mongoServer = await MongoMemoryServer.create();
    await mongoose.connect(mongoServer.getUri());
  }, 120_000);

  afterAll(async () => {
    await mongoose.disconnect();
    if (mongoServer) {
      await mongoServer.stop();
    }
  });

  beforeEach(async () => {
    await Promise.all([
      UserModel.deleteMany({}),
      AuthSessionModel.deleteMany({}),
      TaskModel.deleteMany({}),
      WorkSessionModel.deleteMany({}),
    ]);
  });

  async function registerUser(email: string) {
    const res = await request(app).post('/api/v1/auth/register').send({
      email,
      password: 'Password123!',
      displayName: email.split('@')[0] ?? 'User',
      timezone: 'UTC',
    });
    return {
      accessToken: res.body.data.accessToken as string,
      userId: res.body.data.user.id as string,
    };
  }

  async function createCompletedTaskWithEffort(
    accessToken: string,
    category: string,
    originalEstimateMinutes: number,
    actualMinutes: number,
  ) {
    const created = await request(app)
      .post('/api/v1/tasks')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        title: `Completed ${category} task`,
        category,
        originalEstimateMinutes,
      });
    const taskId = created.body.data.task.id as string;

    await request(app)
      .post('/api/v1/focus-sessions/manual')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        taskId,
        durationMinutes: actualMinutes,
        workedAt: new Date(Date.now() - 60_000).toISOString(),
      });

    await request(app)
      .post(`/api/v1/tasks/${taskId}/complete`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ version: 1 });
  }

  it('learns category calibration, falls back cleanly, supports accept/dismiss/revise, and isolates users', async () => {
    const userA = await registerUser('est-a@example.com');
    const userB = await registerUser('est-b@example.com');

    // User A completes 3 Study tasks taking 1.5x original estimate
    await createCompletedTaskWithEffort(userA.accessToken, 'Study', 40, 60);
    await createCompletedTaskWithEffort(userA.accessToken, 'Study', 20, 30);
    await createCompletedTaskWithEffort(userA.accessToken, 'Study', 60, 90);

    // User A creates a new pending Study task with 60m original estimate -> suggests 90m
    const newStudy = await request(app)
      .post('/api/v1/tasks')
      .set('Authorization', `Bearer ${userA.accessToken}`)
      .send({
        title: 'Study Graph Algorithms',
        category: 'Study',
        originalEstimateMinutes: 60,
      });
    expect(newStudy.status).toBe(201);
    const task = newStudy.body.data.task;
    expect(task.estimation).toMatchObject({
      originalEstimateMinutes: 60,
      suggestedAdjustedMinutes: 90,
      effectiveEstimateMinutes: 90,
      confidence: 'low',
      basis: 'category',
      sampleCount: 3,
      feedbackStatus: 'none',
    });

    // Accept suggested estimate -> originalEstimateMinutes stays 60
    const accepted = await request(app)
      .post(`/api/v1/tasks/${task.id}/estimation/accept`)
      .set('Authorization', `Bearer ${userA.accessToken}`)
      .send({ version: task.version });
    expect(accepted.status).toBe(200);
    expect(accepted.body.data.task.originalEstimateMinutes).toBe(60);
    expect(accepted.body.data.task.estimation.effectiveEstimateMinutes).toBe(90);
    expect(accepted.body.data.task.estimation.feedbackStatus).toBe('accepted');

    // Dismiss suggestion -> effectiveEstimateMinutes reverts to original 60
    const dismissed = await request(app)
      .post(`/api/v1/tasks/${task.id}/estimation/dismiss`)
      .set('Authorization', `Bearer ${userA.accessToken}`)
      .send({ version: accepted.body.data.task.version });
    expect(dismissed.status).toBe(200);
    expect(dismissed.body.data.task.estimation.effectiveEstimateMinutes).toBe(60);
    expect(dismissed.body.data.task.estimation.feedbackStatus).toBe('dismissed');

    // Log 75m actual effort -> triggers overEstimate, then revise remaining effort to 25m
    await request(app)
      .post('/api/v1/focus-sessions/manual')
      .set('Authorization', `Bearer ${userA.accessToken}`)
      .send({
        taskId: task.id,
        durationMinutes: 75,
        workedAt: new Date(Date.now() - 30_000).toISOString(),
      });

    const overCheck = await request(app)
      .get(`/api/v1/tasks/${task.id}`)
      .set('Authorization', `Bearer ${userA.accessToken}`);
    expect(overCheck.body.data.task.estimation.isOverEstimate).toBe(true);
    expect(overCheck.body.data.task.estimation.remainingEffortMinutes).toBe(0);

    const revised = await request(app)
      .patch(`/api/v1/tasks/${task.id}/remaining-effort`)
      .set('Authorization', `Bearer ${userA.accessToken}`)
      .send({ version: overCheck.body.data.task.version, remainingEffortMinutes: 25 });
    expect(revised.status).toBe(200);
    expect(revised.body.data.task.estimation.remainingEffortMinutes).toBe(25);

    // User B remains cold-start (cannot learn from User A) and cannot accept/revise User A's task
    const bTask = await request(app)
      .post('/api/v1/tasks')
      .set('Authorization', `Bearer ${userB.accessToken}`)
      .send({
        title: 'User B Study task',
        category: 'Study',
        originalEstimateMinutes: 60,
      });
    expect(bTask.body.data.task.estimation.confidence).toBe('cold_start');

    const crossAccept = await request(app)
      .post(`/api/v1/tasks/${task.id}/estimation/accept`)
      .set('Authorization', `Bearer ${userB.accessToken}`)
      .send({ version: 1 });
    expect(crossAccept.status).toBe(404);
  });
});
