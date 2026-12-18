import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { createLogger } from '../src/config/logger.js';
import { AuthSessionModel } from '../src/models/AuthSession.model.js';
import { TaskModel } from '../src/models/Task.model.js';
import { UserModel } from '../src/models/User.model.js';
import { getDashboardForUser } from '../src/services/task.service.js';
import { signAccessToken } from '../src/utils/crypto.js';

function extractCookieValue(setCookieHeaders: string[] | string | undefined, name: string): string {
  const list = Array.isArray(setCookieHeaders)
    ? setCookieHeaders
    : setCookieHeaders
      ? [setCookieHeaders]
      : [];
  for (const raw of list) {
    const firstPart = raw.split(';')[0] ?? '';
    const eqIndex = firstPart.indexOf('=');
    if (eqIndex > 0) {
      const k = firstPart.slice(0, eqIndex).trim();
      const v = firstPart.slice(eqIndex + 1).trim();
      if (k === name) {
        return decodeURIComponent(v);
      }
    }
  }
  return '';
}

describe('Sowen isolated MongoDB integration: Auth, Profile, Tasks & Ownership', () => {
  let mongoServer: MongoMemoryServer;
  const silentLogger = createLogger('silent');
  const jwtSecret = 'integration-test-access-secret-32-chars!';
  const app = createApp({
    corsOrigin: 'http://localhost:5173',
    logger: silentLogger,
    enableRateLimit: false,
    jwtAccessSecret: jwtSecret,
    jwtAccessTtlMinutes: 15,
    jwtRefreshTtlDays: 14,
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
    ]);
  });

  async function registerTestUser(overrides: {
    email?: string;
    password?: string;
    displayName?: string;
    timezone?: string;
  } = {}) {
    const agent = request.agent(app);
    const res = await agent.post('/api/v1/auth/register').send({
      email: overrides.email ?? 'alice@example.com',
      password: overrides.password ?? 'Password123!',
      displayName: overrides.displayName ?? 'Alice',
      timezone: overrides.timezone ?? 'UTC',
    });

    const csrfToken = extractCookieValue(res.headers['set-cookie'], 'sowen_csrf');
    const accessToken = res.body?.data?.accessToken as string;
    const user = res.body?.data?.user as { id: string; email: string; timezone: string };
    return { agent, res, csrfToken, accessToken, user };
  }

  describe('Authentication & Session Management', () => {
    it('registers a user, rejects duplicate normalized emails, and never leaks passwordHash', async () => {
      const first = await registerTestUser({ email: 'Alice@Example.com' });
      expect(first.res.status).toBe(201);
      expect(first.accessToken).toBeTruthy();
      expect(first.csrfToken).toBeTruthy();
      expect(first.res.body.data.user.passwordHash).toBeUndefined();

      const dup = await request(app).post('/api/v1/auth/register').send({
        email: '  alice@example.com ',
        password: 'Password123!',
        displayName: 'Alice Clone',
      });
      expect(dup.status).toBe(409);
      expect(dup.body.error.code).toBe('CONFLICT');
    });

    it('authenticates valid credentials and rejects wrong password or unknown email generically', async () => {
      await registerTestUser({ email: 'bob@example.com', password: 'SecretPassword1!' });

      const good = await request(app).post('/api/v1/auth/login').send({
        email: 'BOB@example.com',
        password: 'SecretPassword1!',
      });
      expect(good.status).toBe(200);
      expect(good.body.data.accessToken).toBeTruthy();

      const wrongPass = await request(app).post('/api/v1/auth/login').send({
        email: 'bob@example.com',
        password: 'WrongPassword!',
      });
      expect(wrongPass.status).toBe(401);
      expect(wrongPass.body.error.message).toBe('Invalid email or password');

      const unknownEmail = await request(app).post('/api/v1/auth/login').send({
        email: 'nobody@example.com',
        password: 'WrongPassword!',
      });
      expect(unknownEmail.status).toBe(401);
      expect(unknownEmail.body.error.message).toBe('Invalid email or password');
    });

    it('rejects missing, invalid, and expired access tokens', async () => {
      const { user } = await registerTestUser({ email: 'carol@example.com' });

      const missing = await request(app).get('/api/v1/tasks');
      expect(missing.status).toBe(401);

      const tampered = await request(app)
        .get('/api/v1/tasks')
        .set('Authorization', 'Bearer not.a.valid.jwt');
      expect(tampered.status).toBe(401);

      const expiredToken = signAccessToken(user.id, jwtSecret, -1);
      const expired = await request(app)
        .get('/api/v1/tasks')
        .set('Authorization', `Bearer ${expiredToken}`);
      expect(expired.status).toBe(401);
    });

    it('rotates refresh tokens, enforces CSRF/Origin checks, and revokes family on reuse', async () => {
      const reg = await registerTestUser({ email: 'dana@example.com' });
      const initialRefreshCookie = extractCookieValue(reg.res.headers['set-cookie'], 'sowen_refresh');

      // Missing CSRF header -> 403
      const noCsrf = await reg.agent
        .post('/api/v1/auth/refresh')
        .set('Origin', 'http://localhost:5173');
      expect(noCsrf.status).toBe(403);

      // Disallowed Origin -> 403
      const badOrigin = await reg.agent
        .post('/api/v1/auth/refresh')
        .set('Origin', 'https://attacker.example')
        .set('X-CSRF-Token', reg.csrfToken);
      expect(badOrigin.status).toBe(403);

      // Valid refresh rotation
      const rotated = await reg.agent
        .post('/api/v1/auth/refresh')
        .set('Origin', 'http://localhost:5173')
        .set('X-CSRF-Token', reg.csrfToken);
      expect(rotated.status).toBe(200);
      const newCsrf = extractCookieValue(rotated.headers['set-cookie'], 'sowen_csrf');
      const newRefresh = extractCookieValue(rotated.headers['set-cookie'], 'sowen_refresh');
      expect(newRefresh).toBeTruthy();
      expect(newRefresh).not.toBe(initialRefreshCookie);

      // Reuse detection: replay initialRefreshCookie -> 401 and revokes entire family
      const reuse = await request(app)
        .post('/api/v1/auth/refresh')
        .set('Origin', 'http://localhost:5173')
        .set('Cookie', [`sowen_refresh=${initialRefreshCookie}`, `sowen_csrf=${reg.csrfToken}`])
        .set('X-CSRF-Token', reg.csrfToken);
      expect(reuse.status).toBe(401);

      // Even the newly rotated token from the same family is now revoked
      const afterReuse = await request(app)
        .post('/api/v1/auth/refresh')
        .set('Origin', 'http://localhost:5173')
        .set('Cookie', [`sowen_refresh=${newRefresh}`, `sowen_csrf=${newCsrf}`])
        .set('X-CSRF-Token', newCsrf);
      expect(afterReuse.status).toBe(401);
    });

    it('revokes session on logout and revokes all sessions on password change', async () => {
      const reg = await registerTestUser({
        email: 'eve@example.com',
        password: 'OldPassword123!',
      });
      const capturedRefresh = extractCookieValue(reg.res.headers['set-cookie'], 'sowen_refresh');

      const logoutRes = await reg.agent
        .post('/api/v1/auth/logout')
        .set('Origin', 'http://localhost:5173')
        .set('X-CSRF-Token', reg.csrfToken);
      expect(logoutRes.status).toBe(200);

      // Replaying the captured cookies proves server-side session revocation
      const refreshAfterLogout = await request(app)
        .post('/api/v1/auth/refresh')
        .set('Origin', 'http://localhost:5173')
        .set('Cookie', [`sowen_refresh=${capturedRefresh}`, `sowen_csrf=${reg.csrfToken}`])
        .set('X-CSRF-Token', reg.csrfToken);
      expect(refreshAfterLogout.status).toBe(401);

      // Log in again, change password, verify old sessions revoked and new password works
      const session2 = request.agent(app);
      const login2 = await session2.post('/api/v1/auth/login').send({
        email: 'eve@example.com',
        password: 'OldPassword123!',
      });
      const token2 = login2.body.data.accessToken as string;
      const csrf2 = extractCookieValue(login2.headers['set-cookie'], 'sowen_csrf');

      const changeRes = await session2
        .post('/api/v1/users/me/password')
        .set('Authorization', `Bearer ${token2}`)
        .send({
          currentPassword: 'OldPassword123!',
          newPassword: 'NewPassword456!',
        });
      expect(changeRes.status).toBe(200);
      expect(changeRes.body.data.revokedSessions).toBeGreaterThanOrEqual(1);

      const refreshAfterPw = await request(app)
        .post('/api/v1/auth/refresh')
        .set('Origin', 'http://localhost:5173')
        .set('Cookie', login2.headers['set-cookie'] ?? [])
        .set('X-CSRF-Token', csrf2);
      expect(refreshAfterPw.status).toBe(401);

      const loginOldPw = await request(app).post('/api/v1/auth/login').send({
        email: 'eve@example.com',
        password: 'OldPassword123!',
      });
      expect(loginOldPw.status).toBe(401);

      const loginNewPw = await request(app).post('/api/v1/auth/login').send({
        email: 'eve@example.com',
        password: 'NewPassword456!',
      });
      expect(loginNewPw.status).toBe(200);
    });

    it('supports viewing and updating profile displayName, timezone, and email', async () => {
      const { accessToken } = await registerTestUser({
        email: 'frank@example.com',
        password: 'FrankPassword1!',
        displayName: 'Frank',
        timezone: 'UTC',
      });

      const meRes = await request(app)
        .get('/api/v1/users/me')
        .set('Authorization', `Bearer ${accessToken}`);
      expect(meRes.status).toBe(200);
      expect(meRes.body.data.user.displayName).toBe('Frank');

      const patchRes = await request(app)
        .patch('/api/v1/users/me')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          displayName: 'Franklin',
          timezone: 'Asia/Kolkata',
          email: 'franklin@example.com',
          currentPassword: 'FrankPassword1!',
        });
      expect(patchRes.status).toBe(200);
      expect(patchRes.body.data.user).toMatchObject({
        displayName: 'Franklin',
        timezone: 'Asia/Kolkata',
        email: 'franklin@example.com',
      });
    });

    it('completes full lifecycle: Register -> Logout -> Login -> Update profile -> Logout -> Login -> Change password -> Login with new password', async () => {
      const agent = request.agent(app);

      // 1. Register with mixed-case email and special characters in password
      const regRes = await agent.post('/api/v1/auth/register').send({
        email: 'Lifecycle.User@Example.COM',
        password: 'Initial$Pass.123!',
        displayName: 'Lifecycle User',
        timezone: 'Asia/Kolkata',
      });
      expect(regRes.status).toBe(201);
      let csrf = extractCookieValue(regRes.headers['set-cookie'], 'sowen_csrf');
      let accessToken = regRes.body.data.accessToken as string;

      const me0 = await agent
        .get('/api/v1/users/me')
        .set('Authorization', `Bearer ${accessToken}`);
      expect(me0.status).toBe(200);

      // 2. Logout
      const logout1 = await agent
        .post('/api/v1/auth/logout')
        .set('Origin', 'http://localhost:5173')
        .set('X-CSRF-Token', csrf);
      expect(logout1.status).toBe(200);

      // 3. Login with normalized or mixed-case email
      const login1 = await agent.post('/api/v1/auth/login').send({
        email: 'lifecycle.user@example.com',
        password: 'Initial$Pass.123!',
      });
      expect(login1.status).toBe(200);
      csrf = extractCookieValue(login1.headers['set-cookie'], 'sowen_csrf');
      accessToken = login1.body.data.accessToken as string;

      // 4. Update profile (displayName and timezone only — must not corrupt passwordHash or email)
      const profileUpdate = await agent
        .patch('/api/v1/users/me')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          displayName: 'Lifecycle Updated',
          timezone: 'UTC',
        });
      expect(profileUpdate.status).toBe(200);
      expect(profileUpdate.body.data.user.email).toBe('lifecycle.user@example.com');

      // 5. Logout again
      const logout2 = await agent
        .post('/api/v1/auth/logout')
        .set('Origin', 'http://localhost:5173')
        .set('X-CSRF-Token', csrf);
      expect(logout2.status).toBe(200);

      // 6. Login again with original password
      const login2 = await agent.post('/api/v1/auth/login').send({
        email: '  LIFECYCLE.USER@example.com ',
        password: 'Initial$Pass.123!',
      });
      expect(login2.status).toBe(200);
      accessToken = login2.body.data.accessToken as string;

      // 7. Change password
      const pwChange = await agent
        .post('/api/v1/users/me/password')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          currentPassword: 'Initial$Pass.123!',
          newPassword: 'Updated$Pass.456!',
        });
      expect(pwChange.status).toBe(200);

      // 8. Login with new password succeeds, old password fails
      const loginOld = await agent.post('/api/v1/auth/login').send({
        email: 'lifecycle.user@example.com',
        password: 'Initial$Pass.123!',
      });
      expect(loginOld.status).toBe(401);

      const loginNew = await agent.post('/api/v1/auth/login').send({
        email: 'lifecycle.user@example.com',
        password: 'Updated$Pass.456!',
      });
      expect(loginNew.status).toBe(200);
    });
  });

  describe('Task CRUD, Search, Concurrency & Timezone Dashboard', () => {
    it('performs full task lifecycle, search, filters, invalid payload check, and version conflicts', async () => {
      const { accessToken } = await registerTestUser({ email: 'grace@example.com' });

      // Invalid payload rejected
      const badCreate = await request(app)
        .post('/api/v1/tasks')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ title: '' });
      expect(badCreate.status).toBe(400);

      // Create tasks
      const create1 = await request(app)
        .post('/api/v1/tasks')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          title: 'Study Operating Systems',
          description: 'Read chapter on virtual memory',
          priority: 'high',
          category: 'Study',
          dueAt: '2026-12-20T10:00:00.000Z',
          originalEstimateMinutes: 60,
        });
      expect(create1.status).toBe(201);
      const task1 = create1.body.data.task;
      expect(task1.version).toBe(1);

      const create2 = await request(app)
        .post('/api/v1/tasks')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({
          title: 'Morning run',
          priority: 'low',
          category: 'Health',
        });
      expect(create2.status).toBe(201);

      // Retrieve single task
      const getRes = await request(app)
        .get(`/api/v1/tasks/${task1.id}`)
        .set('Authorization', `Bearer ${accessToken}`);
      expect(getRes.status).toBe(200);
      expect(getRes.body.data.task.title).toBe('Study Operating Systems');

      // Update task with current version -> increments version to 2
      const updateRes = await request(app)
        .patch(`/api/v1/tasks/${task1.id}`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ version: 1, title: 'Study OS & Paging' });
      expect(updateRes.status).toBe(200);
      expect(updateRes.body.data.task.version).toBe(2);

      // Stale version update -> 409 CONFLICT
      const staleUpdate = await request(app)
        .patch(`/api/v1/tasks/${task1.id}`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ version: 1, title: 'Stale write' });
      expect(staleUpdate.status).toBe(409);

      // Complete and reopen
      const completeRes = await request(app)
        .post(`/api/v1/tasks/${task1.id}/complete`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ version: 2 });
      expect(completeRes.status).toBe(200);
      expect(completeRes.body.data.task.status).toBe('completed');
      expect(completeRes.body.data.task.completedAt).toBeTruthy();

      const reopenRes = await request(app)
        .post(`/api/v1/tasks/${task1.id}/reopen`)
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ version: 3 });
      expect(reopenRes.status).toBe(200);
      expect(reopenRes.body.data.task.status).toBe('pending');
      expect(reopenRes.body.data.task.completedAt).toBeNull();

      // Search & filter
      const searchRes = await request(app)
        .get('/api/v1/tasks?search=virtual&category=Study&priority=high')
        .set('Authorization', `Bearer ${accessToken}`);
      expect(searchRes.status).toBe(200);
      expect(searchRes.body.data.items).toHaveLength(1);

      // Soft delete
      const delRes = await request(app)
        .delete(`/api/v1/tasks/${task1.id}`)
        .set('Authorization', `Bearer ${accessToken}`);
      expect(delRes.status).toBe(200);

      const afterDelGet = await request(app)
        .get(`/api/v1/tasks/${task1.id}`)
        .set('Authorization', `Bearer ${accessToken}`);
      expect(afterDelGet.status).toBe(404);
    });

    it('derives timezone-aware dashboard counts accurately from user-owned tasks', async () => {
      const { accessToken, user } = await registerTestUser({
        email: 'tz@example.com',
        timezone: 'Asia/Kolkata',
      });

      // Fixed evaluation instant: 2026-12-18T18:00:00.000Z (2026-12-18 23:30 in Asia/Kolkata)
      const now = new Date('2026-12-18T18:00:00.000Z');

      // Overdue
      await request(app)
        .post('/api/v1/tasks')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ title: 'Overdue task', dueAt: '2026-12-18T17:00:00.000Z' });

      // Due today in Asia/Kolkata (23:50 IST on Dec 18) AND upcoming in UTC (if UTC were used? Both Dec 18 in UTC, wait: 18:20Z is Dec 18 in both)
      // Better boundary test: 2026-12-18T19:00:00Z is Dec 18 in UTC, but Dec 19 00:30 in Asia/Kolkata -> upcoming in IST!
      await request(app)
        .post('/api/v1/tasks')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ title: 'Today in IST', dueAt: '2026-12-18T18:20:00.000Z' });

      await request(app)
        .post('/api/v1/tasks')
        .set('Authorization', `Bearer ${accessToken}`)
        .send({ title: 'Upcoming in IST (Dec 19 00:30)', dueAt: '2026-12-18T19:00:00.000Z' });

      const istDashboard = await getDashboardForUser(user.id, 'Asia/Kolkata', now);
      expect(istDashboard.counts).toEqual({
        pending: 3,
        completed: 0,
        overdue: 1,
        dueToday: 1,
        upcoming: 1,
      });

      // Same tasks evaluated in UTC at 2026-12-18T18:00Z classify 19:00Z as dueToday!
      const utcDashboard = await getDashboardForUser(user.id, 'UTC', now);
      expect(utcDashboard.counts).toEqual({
        pending: 3,
        completed: 0,
        overdue: 1,
        dueToday: 2,
        upcoming: 0,
      });
    });
  });

  describe('Strict Ownership & Cross-User Isolation', () => {
    it('prevents User A from reading, modifying, completing, reopening, or deleting User B tasks, and rejects client-supplied owner IDs', async () => {
      const userA = await registerTestUser({ email: 'usera@example.com' });
      const userB = await registerTestUser({ email: 'userb@example.com' });

      // Client-supplied owner ID rejected
      const spoofedOwner = await request(app)
        .post('/api/v1/tasks')
        .set('Authorization', `Bearer ${userA.accessToken}`)
        .send({
          title: 'Spoof attempt',
          userId: userB.user.id,
        });
      expect(spoofedOwner.status).toBe(400);

      // User B creates a private task
      const bCreate = await request(app)
        .post('/api/v1/tasks')
        .set('Authorization', `Bearer ${userB.accessToken}`)
        .send({ title: 'User B private secret task' });
      expect(bCreate.status).toBe(201);
      const bTaskId = bCreate.body.data.task.id as string;

      // User A list must not include User B's task
      const aList = await request(app)
        .get('/api/v1/tasks')
        .set('Authorization', `Bearer ${userA.accessToken}`);
      expect(aList.status).toBe(200);
      expect(aList.body.data.items).toHaveLength(0);

      // User A cannot get, patch, complete, reopen, or delete User B's task (consistent 404)
      const aGet = await request(app)
        .get(`/api/v1/tasks/${bTaskId}`)
        .set('Authorization', `Bearer ${userA.accessToken}`);
      expect(aGet.status).toBe(404);

      const aPatch = await request(app)
        .patch(`/api/v1/tasks/${bTaskId}`)
        .set('Authorization', `Bearer ${userA.accessToken}`)
        .send({ version: 1, title: 'Hijacked' });
      expect(aPatch.status).toBe(404);

      const aComplete = await request(app)
        .post(`/api/v1/tasks/${bTaskId}/complete`)
        .set('Authorization', `Bearer ${userA.accessToken}`);
      expect(aComplete.status).toBe(404);

      const aReopen = await request(app)
        .post(`/api/v1/tasks/${bTaskId}/reopen`)
        .set('Authorization', `Bearer ${userA.accessToken}`);
      expect(aReopen.status).toBe(404);

      const aDelete = await request(app)
        .delete(`/api/v1/tasks/${bTaskId}`)
        .set('Authorization', `Bearer ${userA.accessToken}`);
      expect(aDelete.status).toBe(404);

      // User B's task remains intact
      const bCheck = await request(app)
        .get(`/api/v1/tasks/${bTaskId}`)
        .set('Authorization', `Bearer ${userB.accessToken}`);
      expect(bCheck.status).toBe(200);
      expect(bCheck.body.data.task.title).toBe('User B private secret task');
    });
  });
});
