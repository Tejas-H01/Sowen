import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { HealthResponseSchema, ReadyResponseSchema } from '@sowen/contracts';
import { createApp } from '../src/app.js';
import { loadEnv } from '../src/config/env.js';
import { createLogger } from '../src/config/logger.js';

describe('@sowen/api system endpoints', () => {
  const silentLogger = createLogger('silent');

  it('GET /api/v1/health returns 200 liveness payload and security headers', async () => {
    const app = createApp({
      logger: silentLogger,
      checkDbReady: async () => false,
      enableRateLimit: false,
    });

    const res = await request(app).get('/api/v1/health');

    expect(res.status).toBe(200);
    expect(res.headers['x-request-id']).toBeTruthy();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
    expect(res.headers['x-powered-by']).toBeUndefined();

    const parsed = HealthResponseSchema.safeParse(res.body);
    expect(parsed.success).toBe(true);
  });

  it('GET /api/v1/ready returns 200 when MongoDB readiness succeeds', async () => {
    const app = createApp({
      logger: silentLogger,
      checkDbReady: async () => true,
      enableRateLimit: false,
    });

    const res = await request(app).get('/api/v1/ready');

    expect(res.status).toBe(200);
    const parsed = ReadyResponseSchema.safeParse(res.body);
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.data.checks.mongodb).toBe('connected');
    }
  });

  it('GET /api/v1/ready returns 503 when MongoDB is unavailable', async () => {
    const app = createApp({
      logger: silentLogger,
      checkDbReady: async () => false,
      enableRateLimit: false,
    });

    const res = await request(app).get('/api/v1/ready');

    expect(res.status).toBe(503);
    expect(res.body).toMatchObject({
      ok: false,
      error: {
        code: 'SERVICE_UNAVAILABLE',
      },
    });
  });

  it('returns structured 404 for unknown routes and 403 for disallowed CORS origins', async () => {
    const app = createApp({
      corsOrigin: 'http://localhost:5173',
      logger: silentLogger,
      checkDbReady: async () => true,
      enableRateLimit: false,
    });

    const notFoundRes = await request(app).get('/api/v1/does-not-exist');
    expect(notFoundRes.status).toBe(404);
    expect(notFoundRes.body).toMatchObject({
      ok: false,
      error: { code: 'NOT_FOUND' },
    });

    const corsRes = await request(app)
      .get('/api/v1/health')
      .set('Origin', 'https://evil.example.com');
    expect(corsRes.status).toBe(403);
    expect(corsRes.body).toMatchObject({
      ok: false,
      error: { code: 'FORBIDDEN' },
    });
  });

  it('validates backend environment variables and rejects unreplaced <PASSWORD> placeholder', () => {
    expect(() =>
      loadEnv({
        NODE_ENV: 'test',
        MONGODB_URI:
          'mongodb+srv://sowen_app:<PASSWORD>@sowen-cluster.q2cnnxo.mongodb.net/sowen?retryWrites=true&w=majority',
      }),
    ).toThrow(/<PASSWORD>/);

    const valid = loadEnv({
      NODE_ENV: 'test',
      PORT: '4000',
      MONGODB_URI: 'mongodb://localhost:27017/sowen_test',
    });
    expect(valid.PORT).toBe(4000);
    expect(valid.NODE_ENV).toBe('test');
  });
});
