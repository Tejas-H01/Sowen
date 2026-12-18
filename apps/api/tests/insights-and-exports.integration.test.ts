import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { createLogger } from '../src/config/logger.js';
import { AuthSessionModel } from '../src/models/AuthSession.model.js';
import { PlannedBlockModel } from '../src/models/PlannedBlock.model.js';
import { RewardEventModel } from '../src/models/RewardEvent.model.js';
import { TaskModel } from '../src/models/Task.model.js';
import { UserAchievementModel } from '../src/models/UserAchievement.model.js';
import { UserModel } from '../src/models/User.model.js';
import { UserWorldModel } from '../src/models/UserWorld.model.js';
import { WorkSessionModel } from '../src/models/WorkSession.model.js';

describe('Sowen isolated MongoDB integration: Insights & Private Exports', () => {
  let mongoServer: MongoMemoryServer;
  const silentLogger = createLogger('silent');
  const app = createApp({
    corsOrigin: 'http://localhost:5173',
    logger: silentLogger,
    enableRateLimit: false,
    jwtAccessSecret: 'insights-integration-secret-32-chars!',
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
      PlannedBlockModel.deleteMany({}),
      RewardEventModel.deleteMany({}),
      UserAchievementModel.deleteMany({}),
      UserWorldModel.deleteMany({}),
    ]);
  });

  it('computes private insights, escapes CSV formula injection, excludes secrets, and isolates users', async () => {
    const regA = await request(app).post('/api/v1/auth/register').send({
      email: 'exp-a@example.com',
      password: 'Password123!',
      displayName: 'Exporter A',
      timezone: 'UTC',
    });
    const tokenA = regA.body.data.accessToken as string;

    const regB = await request(app).post('/api/v1/auth/register').send({
      email: 'exp-b@example.com',
      password: 'Password123!',
      displayName: 'Exporter B',
      timezone: 'UTC',
    });
    const tokenB = regB.body.data.accessToken as string;

    // User A creates task with potential CSV formula payload
    const tA = await request(app)
      .post('/api/v1/tasks')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        title: '=HYPERLINK("http://evil","click")',
        category: 'Work',
        originalEstimateMinutes: 30,
      });
    const taskIdA = tA.body.data.task.id as string;

    await request(app)
      .post('/api/v1/focus-sessions/manual')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        taskId: taskIdA,
        durationMinutes: 25,
        workedAt: new Date(Date.now() - 60_000).toISOString(),
        notes: '+cmd|calc',
      });

    // User B creates separate private task
    await request(app)
      .post('/api/v1/tasks')
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ title: 'User B secret project' });

    const insightsA = await request(app)
      .get('/api/v1/insights?days=7')
      .set('Authorization', `Bearer ${tokenA}`);
    expect(insightsA.status).toBe(200);
    expect(insightsA.body.data.totalManualSeconds).toBe(25 * 60);

    const jsonExportA = await request(app)
      .get('/api/v1/exports/json')
      .set('Authorization', `Bearer ${tokenA}`);
    expect(jsonExportA.status).toBe(200);
    const parsedJson = JSON.parse(jsonExportA.text);
    expect(parsedJson.profile.email).toBe('exp-a@example.com');
    expect(parsedJson.profile.passwordHash).toBeUndefined();
    expect(parsedJson.tasks).toHaveLength(1);
    expect(jsonExportA.text).not.toContain('User B secret project');
    expect(jsonExportA.text).not.toContain('scrypt$');

    const csvExportA = await request(app)
      .get('/api/v1/exports/csv')
      .set('Authorization', `Bearer ${tokenA}`);
    expect(csvExportA.status).toBe(200);
    expect(csvExportA.text).toContain('"\'=HYPERLINK(');
    expect(csvExportA.text).toContain('"\'+cmd|calc"');
    expect(csvExportA.text).not.toContain('User B secret project');

    // Unauthenticated export rejected
    const unauthExport = await request(app).get('/api/v1/exports/json');
    expect(unauthExport.status).toBe(401);
  });
});
