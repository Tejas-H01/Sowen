import { Router, type RequestHandler } from 'express';
import { AppError } from '../errors/AppError.js';
import { getUserWorldState } from '../services/gamification.service.js';
import { sendSuccess } from '../utils/http.js';

export interface WorldRouterDeps {
  requireAuth: RequestHandler;
}

export function createWorldRouter(deps: WorldRouterDeps): Router {
  const router = Router();
  router.use(deps.requireAuth);

  router.get('/', async (req, res) => {
    if (!req.auth) {
      throw new AppError({ statusCode: 401, code: 'UNAUTHORIZED', message: 'Unauthorized' });
    }
    const world = await getUserWorldState(req.auth.userId);
    sendSuccess(res, 200, world);
  });

  return router;
}
