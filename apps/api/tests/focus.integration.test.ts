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
import {
  advancePomodoroSession,
  finishFocusSession,
  pauseFocusSession,
  resumeFocusSession,
  startFocusSession,
} from '../src/services/focus.service.js';

describe('Sowen isolated MongoDB integration: Focus Workspace & Effort Tracking', () => {
  let mongoServer: MongoMemoryServer;
  const silentLogger = createLogger('silent');
  const app = createApp({
    corsOrigin: 'http://localhost:5173',
    logger: silentLogger,
    enableRateLimit: false,
    jwtAccessSecret: 'focus-integration-test-secret-32-chars!',
  });

  beforeAll(async () => {
    mongoServer = await MongoMemoryServer.create();
    await mongoose.connect(mongoServer.getUri());
    await WorkSessionModel.syncIndexes();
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

  async function registerUserAndTask(email: string, timezone: string = 'UTC') {
    const regRes = await request(app).post('/api/v1/auth/register').send({
      email,
      password: 'FocusPassword123!',
      displayName: email.split('@')[0] ?? 'User',
      timezone,
    });
    const accessToken = regRes.body.data.accessToken as string;
    const userId = regRes.body.data.user.id as string;

    const taskRes = await request(app)
      .post('/api/v1/tasks')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        title: 'Write compiler parser',
        category: 'Study',
        priority: 'high',
        originalEstimateMinutes: 90,
      });
    const taskId = taskRes.body.data.task.id as string;

    return { accessToken, userId, taskId };
  }

  it('supports Pomodoro lifecycle, pause/resume, active restoration, break exclusion, and leaves task pending', async () => {
    const { userId, taskId, accessToken } = await registerUserAndTask('pomo@example.com');

    const t0 = new Date('2026-12-18T10:00:00.000Z');
    const started = await startFocusSession(
      userId,
      {
        mode: 'pomodoro',
        taskId,
        notes: 'Parser grammar rules',
      },
      t0,
    );
    expect(started.status).toBe('active');
    expect(started.pomodoroPhase).toBe('work');
    expect(started.plannedDurationSeconds).toBe(25 * 60);

    // Pause after 10 minutes
    const paused = await pauseFocusSession(
      userId,
      started.id,
      started.version,
      new Date('2026-12-18T10:10:00.000Z'),
    );
    expect(paused.status).toBe('paused');
    expect(paused.version).toBe(2);

    // Active-session restoration across refresh
    const activeRes = await request(app)
      .get('/api/v1/focus-sessions/active')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(activeRes.status).toBe(200);
    expect(activeRes.body.data.session.id).toBe(started.id);
    expect(activeRes.body.data.session.status).toBe('paused');

    // Resume after 5-minute pause
    const resumed = await resumeFocusSession(
      userId,
      paused.id,
      paused.version,
      new Date('2026-12-18T10:15:00.000Z'),
    );
    expect(resumed.status).toBe('active');
    expect(resumed.accumulatedPausedMs).toBe(5 * 60 * 1000);

    // Advance after another 20 active minutes (total 30m elapsed, capped at 25m planned) -> short_break
    const onBreak = await advancePomodoroSession(
      userId,
      resumed.id,
      resumed.version,
      new Date('2026-12-18T10:35:00.000Z'),
    );
    expect(onBreak.pomodoroPhase).toBe('short_break');
    expect(onBreak.completedWorkIntervals).toBe(1);
    expect(onBreak.accumulatedActiveSeconds).toBe(25 * 60);

    // Finish after 4 minutes of break: break time MUST NOT be counted
    const finished = await finishFocusSession(
      userId,
      onBreak.id,
      { version: onBreak.version, notes: 'Completed first Pomodoro' },
      new Date('2026-12-18T10:39:00.000Z'),
    );
    expect(finished.status).toBe('completed');
    expect(finished.actualEffortSeconds).toBe(25 * 60);
    expect(finished.actualEffortMinutes).toBe(25);

    // Active session is now null
    const activeAfterFinish = await request(app)
      .get('/api/v1/focus-sessions/active')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(activeAfterFinish.body.data.session).toBeNull();

    // Associated task must still be pending and expose authoritative actual effort
    const taskCheck = await request(app)
      .get(`/api/v1/tasks/${taskId}`)
      .set('Authorization', `Bearer ${accessToken}`);
    expect(taskCheck.status).toBe(200);
    expect(taskCheck.body.data.task.status).toBe('pending');
    expect(taskCheck.body.data.task.originalEstimateMinutes).toBe(90);
    expect(taskCheck.body.data.task.actualEffortMinutes).toBe(25);
  });

  it('enforces single active/paused session under concurrent starts via DB partial unique index', async () => {
    const { accessToken, taskId } = await registerUserAndTask('concurrent@example.com');

    const [res1, res2] = await Promise.all([
      request(app)
        .post('/api/v1/focus-sessions/start')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ mode: 'deep_work', taskId, plannedDurationMinutes: 45 }),
      request(app)
        .post('/api/v1/focus-sessions/start')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ mode: 'stopwatch', taskId }),
    ]);

    const statuses = [res1.status, res2.status].sort();
    expect(statuses).toEqual([201, 409]);
  });

  it('rejects invalid state transitions and handles duplicate finish requests idempotently', async () => {
    const { accessToken } = await registerUserAndTask('transitions@example.com');

    const startRes = await request(app)
      .post('/api/v1/focus-sessions/start')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ mode: 'deep_work', plannedDurationMinutes: 30 });
    expect(startRes.status).toBe(201);
    const session = startRes.body.data.session;

    // Cannot resume an already active session
    const resumeActive = await request(app)
      .post(`/api/v1/focus-sessions/${session.id}/resume`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ version: session.version });
    expect(resumeActive.status).toBe(409);

    // Cannot advance a deep_work session
    const advanceDeepWork = await request(app)
      .post(`/api/v1/focus-sessions/${session.id}/advance`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ version: session.version });
    expect(advanceDeepWork.status).toBe(409);

    // Finish twice (duplicate completion retry) -> both 200 and idempotent effort
    const finish1 = await request(app)
      .post(`/api/v1/focus-sessions/${session.id}/finish`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ version: session.version, notes: 'Done' });
    expect(finish1.status).toBe(200);

    const finish2 = await request(app)
      .post(`/api/v1/focus-sessions/${session.id}/finish`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ version: session.version, notes: 'Duplicate retry' });
    expect(finish2.status).toBe(200);
    expect(finish2.body.data.session.version).toBe(finish1.body.data.session.version);
    expect(finish2.body.data.session.actualEffortSeconds).toBe(
      finish1.body.data.session.actualEffortSeconds,
    );

    // Cannot cancel a completed session
    const cancelCompleted = await request(app)
      .post(`/api/v1/focus-sessions/${session.id}/cancel`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ version: finish1.body.data.session.version });
    expect(cancelCompleted.status).toBe(409);
  });

  it('rejects cross-user session actions and cross-user task associations', async () => {
    const userA = await registerUserAndTask('focus-a@example.com');
    const userB = await registerUserAndTask('focus-b@example.com');

    // User A cannot start a session on User B's task
    const crossTaskStart = await request(app)
      .post('/api/v1/focus-sessions/start')
      .set('Authorization', `Bearer ${userA.accessToken}`)
      .send({ mode: 'stopwatch', taskId: userB.taskId });
    expect(crossTaskStart.status).toBe(404);

    // User A cannot log manual effort on User B's task
    const crossManual = await request(app)
      .post('/api/v1/focus-sessions/manual')
      .set('Authorization', `Bearer ${userA.accessToken}`)
      .send({
        taskId: userB.taskId,
        durationMinutes: 20,
        workedAt: new Date(Date.now() - 60_000).toISOString(),
      });
    expect(crossManual.status).toBe(404);

    // User A cannot view User B's task effort summary
    const crossSummary = await request(app)
      .get(`/api/v1/focus-sessions/tasks/${userB.taskId}/summary`)
      .set('Authorization', `Bearer ${userA.accessToken}`);
    expect(crossSummary.status).toBe(404);

    // User B starts a session; User A cannot pause, finish, or cancel it
    const bStart = await request(app)
      .post('/api/v1/focus-sessions/start')
      .set('Authorization', `Bearer ${userB.accessToken}`)
      .send({ mode: 'stopwatch', taskId: userB.taskId });
    const bSessionId = bStart.body.data.session.id as string;

    const aPause = await request(app)
      .post(`/api/v1/focus-sessions/${bSessionId}/pause`)
      .set('Authorization', `Bearer ${userA.accessToken}`)
      .send({ version: 1 });
    expect(aPause.status).toBe(404);

    const aFinish = await request(app)
      .post(`/api/v1/focus-sessions/${bSessionId}/finish`)
      .set('Authorization', `Bearer ${userA.accessToken}`)
      .send({ version: 1 });
    expect(aFinish.status).toBe(404);

    const aCancel = await request(app)
      .post(`/api/v1/focus-sessions/${bSessionId}/cancel`)
      .set('Authorization', `Bearer ${userA.accessToken}`)
      .send({ version: 1 });
    expect(aCancel.status).toBe(404);
  });

  it('validates manual effort timestamps/durations, excludes cancelled sessions, and aggregates task effort', async () => {
    const { accessToken, taskId } = await registerUserAndTask('manual@example.com');

    // Reject future timestamp
    const futureRes = await request(app)
      .post('/api/v1/focus-sessions/manual')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        taskId,
        durationMinutes: 30,
        workedAt: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
      });
    expect(futureRes.status).toBe(400);

    // Reject invalid duration
    const badDur = await request(app)
      .post('/api/v1/focus-sessions/manual')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        taskId,
        durationMinutes: 0,
        workedAt: new Date(Date.now() - 60_000).toISOString(),
      });
    expect(badDur.status).toBe(400);

    // Log two manual sessions (20m and 15m)
    const past1 = new Date(Date.now() - 10 * 60_000).toISOString();
    const past2 = new Date(Date.now() - 5 * 60_000).toISOString();

    const m1 = await request(app)
      .post('/api/v1/focus-sessions/manual')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ taskId, durationMinutes: 20, workedAt: past1, notes: 'AST design' });
    expect(m1.status).toBe(201);

    const m2 = await request(app)
      .post('/api/v1/focus-sessions/manual')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ taskId, durationMinutes: 15, workedAt: past2, notes: 'Token stream' });
    expect(m2.status).toBe(201);

    // Cancelled session must NOT count toward effort
    const cancelledStart = await request(app)
      .post('/api/v1/focus-sessions/start')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ mode: 'stopwatch', taskId });
    await request(app)
      .post(`/api/v1/focus-sessions/${cancelledStart.body.data.session.id}/cancel`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ version: 1 });

    const summary = await request(app)
      .get(`/api/v1/focus-sessions/tasks/${taskId}/summary`)
      .set('Authorization', `Bearer ${accessToken}`);
    expect(summary.status).toBe(200);
    expect(summary.body.data).toMatchObject({
      taskId,
      originalEstimateMinutes: 90,
      actualEffortSeconds: 35 * 60,
      actualEffortMinutes: 35,
      completedSessionCount: 2,
    });

    const dailyStats = await request(app)
      .get('/api/v1/focus-sessions/stats/daily')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(dailyStats.status).toBe(200);
    expect(dailyStats.body.data.totalFocusMinutes).toBe(35);
    expect(dailyStats.body.data.completedSessionCount).toBe(2);

    const listTasks = await request(app)
      .get('/api/v1/tasks')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(listTasks.status).toBe(200);
    expect(listTasks.body.data.items[0].actualEffortMinutes).toBe(35);
  });
});
