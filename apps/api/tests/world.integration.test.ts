import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { createLogger } from '../src/config/logger.js';
import { AuthSessionModel } from '../src/models/AuthSession.model.js';
import { RewardEventModel } from '../src/models/RewardEvent.model.js';
import { TaskModel } from '../src/models/Task.model.js';
import { UserAchievementModel } from '../src/models/UserAchievement.model.js';
import { UserModel } from '../src/models/User.model.js';
import { UserWorldModel } from '../src/models/UserWorld.model.js';
import { WorkSessionModel } from '../src/models/WorkSession.model.js';
import { finishFocusSession, startFocusSession } from '../src/services/focus.service.js';

describe('Sowen isolated MongoDB integration: Personal World & Idempotent Rewards', () => {
  let mongoServer: MongoMemoryServer;
  const silentLogger = createLogger('silent');
  const app = createApp({
    corsOrigin: 'http://localhost:5173',
    logger: silentLogger,
    enableRateLimit: false,
    jwtAccessSecret: 'world-integration-secret-32-chars!',
  });

  beforeAll(async () => {
    mongoServer = await MongoMemoryServer.create();
    await mongoose.connect(mongoServer.getUri());
    await Promise.all([
      RewardEventModel.syncIndexes(),
      UserAchievementModel.syncIndexes(),
      UserWorldModel.syncIndexes(),
    ]);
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
      RewardEventModel.deleteMany({}),
      UserAchievementModel.deleteMany({}),
      UserWorldModel.deleteMany({}),
    ]);
  });

  it('grants idempotent rewards on task/focus completion, blocks farming on reopen, and isolates users', async () => {
    const regA = await request(app).post('/api/v1/auth/register').send({
      email: 'world-a@example.com',
      password: 'Password123!',
      displayName: 'World A',
      timezone: 'UTC',
    });
    const tokenA = regA.body.data.accessToken as string;
    const userAId = regA.body.data.user.id as string;

    const regB = await request(app).post('/api/v1/auth/register').send({
      email: 'world-b@example.com',
      password: 'Password123!',
      displayName: 'World B',
      timezone: 'UTC',
    });
    const tokenB = regB.body.data.accessToken as string;

    // Create task and complete it -> +25 XP + 25 XP First Root achievement = 50 XP
    const taskRes = await request(app)
      .post('/api/v1/tasks')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ title: 'Plant first seed' });
    const taskId = taskRes.body.data.task.id as string;

    await request(app)
      .post(`/api/v1/tasks/${taskId}/complete`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({})
      .expect(200);

    const world1 = await request(app)
      .get('/api/v1/world')
      .set('Authorization', `Bearer ${tokenA}`);
    expect(world1.status).toBe(200);
    expect(world1.body.data.totalXp).toBe(50);

    // Reopen and re-complete the SAME task -> XP MUST NOT increase!
    await request(app)
      .post(`/api/v1/tasks/${taskId}/reopen`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({})
      .expect(200);

    await request(app)
      .post(`/api/v1/tasks/${taskId}/complete`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({})
      .expect(200);

    const worldAfterRecomplete = await request(app)
      .get('/api/v1/world')
      .set('Authorization', `Bearer ${tokenA}`);
    expect(worldAfterRecomplete.body.data.totalXp).toBe(50);

    // Manual effort grants 0 XP
    await request(app)
      .post('/api/v1/focus-sessions/manual')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        durationMinutes: 60,
        workedAt: new Date(Date.now() - 60_000).toISOString(),
      })
      .expect(201);

    const worldAfterManual = await request(app)
      .get('/api/v1/world')
      .set('Authorization', `Bearer ${tokenA}`);
    expect(worldAfterManual.body.data.totalXp).toBe(50);

    // Timed 45m Deep Work session grants XP + deep_work_milestone + achievements, and stays idempotent on duplicate finish
    const session = await startFocusSession(
      userAId,
      { mode: 'deep_work', plannedDurationMinutes: 45, notes: '' },
      new Date('2026-12-18T10:00:00.000Z'),
    );
    const finished = await finishFocusSession(
      userAId,
      session.id,
      { version: session.version },
      new Date('2026-12-18T10:45:00.000Z'),
    );
    expect(finished.actualEffortSeconds).toBe(45 * 60);

    const worldAfterFocus = await request(app)
      .get('/api/v1/world')
      .set('Authorization', `Bearer ${tokenA}`);
    expect(worldAfterFocus.body.data.totalXp).toBeGreaterThan(50);
    expect(worldAfterFocus.body.data.level).toBeGreaterThanOrEqual(2);

    // Duplicate finish HTTP retry does not mint extra XP
    await request(app)
      .post(`/api/v1/focus-sessions/${session.id}/finish`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ version: finished.version })
      .expect(200);

    const worldAfterRetry = await request(app)
      .get('/api/v1/world')
      .set('Authorization', `Bearer ${tokenA}`);
    expect(worldAfterRetry.body.data.totalXp).toBe(worldAfterFocus.body.data.totalXp);

    // User B stays at 0 XP (strict isolation)
    const worldB = await request(app)
      .get('/api/v1/world')
      .set('Authorization', `Bearer ${tokenB}`);
    expect(worldB.body.data.totalXp).toBe(0);
    expect(worldB.body.data.level).toBe(1);
  });
});
