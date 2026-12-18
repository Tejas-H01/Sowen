import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { createLogger } from '../src/config/logger.js';
import { AuthSessionModel } from '../src/models/AuthSession.model.js';
import { AvailabilityExceptionModel } from '../src/models/AvailabilityException.model.js';
import { AvailabilityRuleModel } from '../src/models/AvailabilityRule.model.js';
import { TaskModel } from '../src/models/Task.model.js';
import { UserModel } from '../src/models/User.model.js';

describe('Sowen isolated MongoDB integration: Availability & Feasibility', () => {
  let mongoServer: MongoMemoryServer;
  const silentLogger = createLogger('silent');
  const app = createApp({
    corsOrigin: 'http://localhost:5173',
    logger: silentLogger,
    enableRateLimit: false,
    jwtAccessSecret: 'avail-integration-secret-32-chars!',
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
      AvailabilityRuleModel.deleteMany({}),
      AvailabilityExceptionModel.deleteMany({}),
    ]);
  });

  it('validates availability policies/exceptions, computes feasibility, and enforces ownership', async () => {
    const regA = await request(app).post('/api/v1/auth/register').send({
      email: 'avail-a@example.com',
      password: 'Password123!',
      displayName: 'Avail A',
      timezone: 'UTC',
    });
    const tokenA = regA.body.data.accessToken as string;

    const regB = await request(app).post('/api/v1/auth/register').send({
      email: 'avail-b@example.com',
      password: 'Password123!',
      displayName: 'Avail B',
      timezone: 'UTC',
    });
    const tokenB = regB.body.data.accessToken as string;

    // Overlapping windows rejected
    const badPolicy = await request(app)
      .put('/api/v1/availability/policy')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        weeklySchedule: [
          {
            weekday: 1,
            windows: [
              { startTime: '09:00', endTime: '12:00' },
              { startTime: '11:00', endTime: '14:00' },
            ],
          },
        ],
        bufferMinutesPerHour: 10,
        defaultBreakMinutes: 5,
      });
    expect(badPolicy.status).toBe(400);

    // Valid policy: 2h per day every weekday
    const goodPolicy = await request(app)
      .put('/api/v1/availability/policy')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        weeklySchedule: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({
          weekday,
          windows: [{ startTime: '09:00', endTime: '11:00' }],
        })),
        bufferMinutesPerHour: 0,
        defaultBreakMinutes: 5,
      });
    expect(goodPolicy.status).toBe(200);

    // Create a dated exception for User A
    const exRes = await request(app)
      .post('/api/v1/availability/exceptions')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        dateKey: '2026-12-25',
        isUnavailable: true,
        reason: 'Holiday',
      });
    expect(exRes.status).toBe(201);
    const exceptionId = exRes.body.data.exception.id as string;

    // User B cannot delete User A's exception
    const crossDelete = await request(app)
      .delete(`/api/v1/availability/exceptions/${exceptionId}`)
      .set('Authorization', `Bearer ${tokenB}`);
    expect(crossDelete.status).toBe(404);

    // Create estimated + unestimated tasks for User A
    await request(app)
      .post('/api/v1/tasks')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        title: 'Big project',
        originalEstimateMinutes: 120,
        dueAt: new Date(Date.now() + 3 * 24 * 60 * 60_000).toISOString(),
      });
    await request(app)
      .post('/api/v1/tasks')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ title: 'Unestimated errand' });

    const feasRes = await request(app)
      .get('/api/v1/availability/feasibility?horizonDays=7')
      .set('Authorization', `Bearer ${tokenA}`);
    expect(feasRes.status).toBe(200);
    expect(feasRes.body.data.unestimatedTaskCount).toBe(1);
    expect(feasRes.body.data.totalRequiredMinutes).toBe(120);
  });
});
