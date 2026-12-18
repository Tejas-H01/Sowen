import { randomUUID } from 'node:crypto';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { createLogger } from '../src/config/logger.js';
import { AuthSessionModel } from '../src/models/AuthSession.model.js';
import { SyncOperationModel } from '../src/models/SyncOperation.model.js';
import { TaskModel } from '../src/models/Task.model.js';
import { UserModel } from '../src/models/User.model.js';

describe('Sowen isolated MongoDB integration: Offline Task Sync & Conflict Handling', () => {
  let mongoServer: MongoMemoryServer;
  const silentLogger = createLogger('silent');
  const app = createApp({
    corsOrigin: 'http://localhost:5173',
    logger: silentLogger,
    enableRateLimit: false,
    jwtAccessSecret: 'sync-integration-secret-32-chars!!',
  });

  beforeAll(async () => {
    mongoServer = await MongoMemoryServer.create();
    await mongoose.connect(mongoServer.getUri());
    await Promise.all([
      TaskModel.syncIndexes(),
      SyncOperationModel.syncIndexes(),
      UserModel.syncIndexes(),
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
      SyncOperationModel.deleteMany({}),
    ]);
  });

  it('supports idempotent batch replay, version conflicts, tombstones, and cross-user isolation', async () => {
    const regA = await request(app).post('/api/v1/auth/register').send({
      email: 'sync-a@example.com',
      password: 'Password123!',
      displayName: 'Sync User A',
      timezone: 'UTC',
    });
    const tokenA = regA.body.data.accessToken as string;

    const regB = await request(app).post('/api/v1/auth/register').send({
      email: 'sync-b@example.com',
      password: 'Password123!',
      displayName: 'Sync User B',
      timezone: 'UTC',
    });
    const tokenB = regB.body.data.accessToken as string;

    // 1. Offline create + update + complete in one ordered batch
    const clientUuid = randomUUID();
    const createOpId = randomUUID();
    const updateOpId = randomUUID();
    const completeOpId = randomUUID();

    const batchRes = await request(app)
      .post('/api/v1/sync/tasks')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        operations: [
          {
            operationId: createOpId,
            clientUuid,
            type: 'create',
            payload: {
              title: 'Draft offline specification',
              description: 'Initial offline draft',
              priority: 'high',
              category: 'Work',
              originalEstimateMinutes: 45,
            },
          },
          {
            operationId: updateOpId,
            clientUuid,
            type: 'update',
            baseVersion: 1,
            payload: {
              title: 'Finalize offline specification',
            },
          },
          {
            operationId: completeOpId,
            clientUuid,
            type: 'complete',
            baseVersion: 2,
          },
        ],
      });

    expect(batchRes.status).toBe(200);
    expect(batchRes.body.data.results).toHaveLength(3);
    expect(batchRes.body.data.results[0].status).toBe('applied');
    expect(batchRes.body.data.results[1].status).toBe('applied');
    expect(batchRes.body.data.results[2].status).toBe('applied');
    expect(batchRes.body.data.results[2].task.title).toBe('Finalize offline specification');
    expect(batchRes.body.data.results[2].task.status).toBe('completed');
    expect(batchRes.body.data.results[2].task.version).toBe(3);

    const afterBatchAt = batchRes.body.data.serverNow as string;

    // 2. Duplicate replay with same operationId must be idempotent
    const replayRes = await request(app)
      .post('/api/v1/sync/tasks')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        operations: [
          {
            operationId: createOpId,
            clientUuid,
            type: 'create',
            payload: {
              title: 'Draft offline specification',
              priority: 'high',
              category: 'Work',
            },
          },
        ],
      });

    expect(replayRes.status).toBe(200);
    expect(replayRes.body.data.results[0].idempotentReplay).toBe(true);
    expect(replayRes.body.data.results[0].status).toBe('applied');

    // 3. Stale version update returns conflict without overwriting server task
    const staleUpdateRes = await request(app)
      .post('/api/v1/sync/tasks')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        operations: [
          {
            operationId: randomUUID(),
            clientUuid,
            type: 'update',
            baseVersion: 1,
            payload: { title: 'Stale overwrite attempt' },
          },
        ],
      });

    expect(staleUpdateRes.status).toBe(200);
    expect(staleUpdateRes.body.data.results[0].status).toBe('conflict');
    expect(staleUpdateRes.body.data.results[0].task.title).toBe('Finalize offline specification');
    expect(staleUpdateRes.body.data.results[0].task.version).toBe(3);

    // 4. Cross-user isolation: User B cannot mutate User A's clientUuid
    const crossUserRes = await request(app)
      .post('/api/v1/sync/tasks')
      .set('Authorization', `Bearer ${tokenB}`)
      .send({
        operations: [
          {
            operationId: randomUUID(),
            clientUuid,
            type: 'update',
            baseVersion: 3,
            payload: { title: 'Tamper from User B' },
          },
        ],
      });

    expect(crossUserRes.status).toBe(200);
    expect(crossUserRes.body.data.results[0].status).not.toBe('applied');

    // 5. Reopen then soft-delete and verify delta pull returns tombstone
    const deleteRes = await request(app)
      .post('/api/v1/sync/tasks')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        operations: [
          {
            operationId: randomUUID(),
            clientUuid,
            type: 'reopen',
            baseVersion: 3,
          },
          {
            operationId: randomUUID(),
            clientUuid,
            type: 'delete',
            baseVersion: 4,
          },
        ],
      });

    expect(deleteRes.status).toBe(200);
    expect(deleteRes.body.data.results[0].status).toBe('applied');
    expect(deleteRes.body.data.results[1].status).toBe('applied');

    const pullRes = await request(app)
      .get(`/api/v1/sync/tasks/pull?since=${encodeURIComponent(afterBatchAt)}`)
      .set('Authorization', `Bearer ${tokenA}`);

    expect(pullRes.status).toBe(200);
    expect(pullRes.body.data.deletedClientUuids).toContain(clientUuid);
  });
});
