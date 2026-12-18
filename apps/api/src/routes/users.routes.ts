import { Router, type RequestHandler } from 'express';
import { ChangePasswordRequestSchema, UpdateProfileRequestSchema } from '@sowen/contracts';
import { AppError } from '../errors/AppError.js';
import {
  changeCurrentUserPassword,
  getCurrentUserProfile,
  updateCurrentUserProfile,
} from '../services/user.service.js';
import { clearAuthCookies } from '../utils/cookies.js';
import { sendSuccess } from '../utils/http.js';

export interface UsersRouterDeps {
  requireAuth: RequestHandler;
  cookieSecure: boolean;
}

export function createUsersRouter(deps: UsersRouterDeps): Router {
  const router = Router();
  router.use(deps.requireAuth);

  router.get('/me', async (req, res) => {
    if (!req.auth) {
      throw new AppError({ statusCode: 401, code: 'UNAUTHORIZED', message: 'Unauthorized' });
    }
    const profile = await getCurrentUserProfile(req.auth.userId);
    sendSuccess(res, 200, { user: profile });
  });

  router.patch('/me', async (req, res) => {
    if (!req.auth) {
      throw new AppError({ statusCode: 401, code: 'UNAUTHORIZED', message: 'Unauthorized' });
    }
    const input = UpdateProfileRequestSchema.parse(req.body);
    const user = await updateCurrentUserProfile(req.auth.userId, input);
    sendSuccess(res, 200, { user });
  });

  router.post('/me/password', async (req, res) => {
    if (!req.auth) {
      throw new AppError({ statusCode: 401, code: 'UNAUTHORIZED', message: 'Unauthorized' });
    }
    const input = ChangePasswordRequestSchema.parse(req.body);
    const result = await changeCurrentUserPassword(req.auth.userId, input);
    clearAuthCookies(res, deps.cookieSecure);
    sendSuccess(res, 200, {
      passwordChanged: true,
      revokedSessions: result.revokedSessions,
    });
  });

  return router;
}
