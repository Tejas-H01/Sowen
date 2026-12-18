import { MongoMemoryReplSet } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { createLogger } from '../src/config/logger.js';
import { AuthSessionModel } from '../src/models/AuthSession.model.js';
import { TaskModel } from '../src/models/Task.model.js';
import { UserModel } from '../src/models/User.model.js';

describe('Sowen replica-set MongoDB integration: Concurrency-Safe Task Dependencies', () => {
  let replSet: MongoMemoryReplSet;
  const silentLogger = createLogger('silent');
  const app = createApp({
    corsOrigin: 'http://localhost:5173',
    logger: silentLogger,
    enableRateLimit: false,
    jwtAccessSecret: 'dep-integration-secret-32-chars-ok!',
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
    ]);
  });

  async function registerAndCreateTasks(email: string, titles: string[]) {
    const reg = await request(app).post('/api/v1/auth/register').send({
      email,
      password: 'Password123!',
      displayName: email.split('@')[0] ?? 'User',
      timezone: 'UTC',
    });
    const token = reg.body.data.accessToken as string;
    const tasks: Array<{ id: string; title: string; version: number }> = [];
    for (const title of titles) {
      const res = await request(app)
        .post('/api/v1/tasks')
        .set('Authorization', `Bearer ${token}`)
        .send({ title });
      tasks.push(res.body.data.task);
    }
    return { token, tasks };
  }

  it('prevents concurrent opposite dependency edges from introducing a cycle', async () => {
    const { token, tasks } = await registerAndCreateTasks('concurrent-dag@example.com', [
      'Task A',
      'Task B',
    ]);
    const taskA = tasks[0]!;
    const taskB = tasks[1]!;

    // Simultaneously request A depends on B AND B depends on A
    const [res1, res2] = await Promise.all([
      request(app)
        .post(`/api/v1/tasks/${taskA.id}/dependencies`)
        .set('Authorization', `Bearer ${token}`)
        .send({ prerequisiteTaskId: taskB.id }),
      request(app)
        .post(`/api/v1/tasks/${taskB.id}/dependencies`)
        .set('Authorization', `Bearer ${token}`)
        .send({ prerequisiteTaskId: taskA.id }),
    ]);

    const statuses = [res1.status, res2.status];
    expect(statuses.filter((s) => s === 200)).toHaveLength(1);
    expect(statuses.some((s) => s === 400 || s === 409)).toBe(true);

    const graphRes = await request(app)
      .get('/api/v1/tasks/dependency-graph')
      .set('Authorization', `Bearer ${token}`);
    expect(graphRes.status).toBe(200);
    expect(graphRes.body.data.hasCycle).toBe(false);
    expect(graphRes.body.data.edges).toHaveLength(1);
  });

  it('enforces finish-to-start lifecycle, deleted prerequisite handling, and cross-user isolation', async () => {
    const userA = await registerAndCreateTasks('dag-a@example.com', [
      'Design DB',
      'Build API',
      'Write UI',
    ]);
    const userB = await registerAndCreateTasks('dag-b@example.com', ['B Task']);

    const [t1, t2, t3] = userA.tasks;

    // Cross-user prerequisite rejected
    const crossAdd = await request(app)
      .post(`/api/v1/tasks/${t1!.id}/dependencies`)
      .set('Authorization', `Bearer ${userA.token}`)
      .send({ prerequisiteTaskId: userB.tasks[0]!.id });
    expect(crossAdd.status).toBe(404);

    // Build chain: Design DB -> Build API -> Write UI
    await request(app)
      .post(`/api/v1/tasks/${t2!.id}/dependencies`)
      .set('Authorization', `Bearer ${userA.token}`)
      .send({ prerequisiteTaskId: t1!.id })
      .expect(200);

    await request(app)
      .post(`/api/v1/tasks/${t3!.id}/dependencies`)
      .set('Authorization', `Bearer ${userA.token}`)
      .send({ prerequisiteTaskId: t2!.id })
      .expect(200);

    // Cannot complete blocked task t2 while t1 is pending
    const blockedComplete = await request(app)
      .post(`/api/v1/tasks/${t2!.id}/complete`)
      .set('Authorization', `Bearer ${userA.token}`)
      .send({});
    expect(blockedComplete.status).toBe(409);

    // Complete t1 -> unblocks t2
    await request(app)
      .post(`/api/v1/tasks/${t1!.id}/complete`)
      .set('Authorization', `Bearer ${userA.token}`)
      .send({})
      .expect(200);

    const t2After = await request(app)
      .get(`/api/v1/tasks/${t2!.id}`)
      .set('Authorization', `Bearer ${userA.token}`);
    expect(t2After.body.data.task.dependencies.isBlocked).toBe(false);
    expect(t2After.body.data.task.dependencies.downstreamCount).toBe(1);

    // Reopen t1 -> re-blocks t2
    await request(app)
      .post(`/api/v1/tasks/${t1!.id}/reopen`)
      .set('Authorization', `Bearer ${userA.token}`)
      .send({})
      .expect(200);

    const t2Reblocked = await request(app)
      .get(`/api/v1/tasks/${t2!.id}`)
      .set('Authorization', `Bearer ${userA.token}`);
    expect(t2Reblocked.body.data.task.dependencies.isBlocked).toBe(true);

    // Soft-delete t1 -> t2 stays blocked with deleted prerequisite reason until explicitly removed
    await request(app)
      .delete(`/api/v1/tasks/${t1!.id}`)
      .set('Authorization', `Bearer ${userA.token}`)
      .expect(200);

    const t2DeletedPrereq = await request(app)
      .get(`/api/v1/tasks/${t2!.id}`)
      .set('Authorization', `Bearer ${userA.token}`);
    expect(t2DeletedPrereq.body.data.task.dependencies.isBlocked).toBe(true);
    expect(t2DeletedPrereq.body.data.task.dependencies.blockingReasons[0]).toMatch(/was deleted/);

    // Explicit removal unblocks t2
    await request(app)
      .delete(`/api/v1/tasks/${t2!.id}/dependencies/${t1!.id}`)
      .set('Authorization', `Bearer ${userA.token}`)
      .expect(200);

    const t2Unblocked = await request(app)
      .get(`/api/v1/tasks/${t2!.id}`)
      .set('Authorization', `Bearer ${userA.token}`);
    expect(t2Unblocked.body.data.task.dependencies.isBlocked).toBe(false);
  });
});
