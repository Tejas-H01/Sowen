import { Router, type RequestHandler } from 'express';
import { SyncTasksBatchRequestSchema } from '@sowen/contracts';
import { AppError } from '../errors/AppError.js';
import { processTaskSyncBatch, pullTaskSyncDelta } from '../services/sync.service.js';
import { sendSuccess } from '../utils/http.js';

export interface SyncRouterDeps {
  requireAuth: RequestHandler;
}

export function createSyncRouter(deps: SyncRouterDeps): Router {
  const router = Router();
  router.use(deps.requireAuth);

  router.post('/tasks', async (req, res) => {
    if (!req.auth) {
      throw new AppError({ statusCode: 401, code: 'UNAUTHORIZED', message: 'Unauthorized' });
    }
    const input = SyncTasksBatchRequestSchema.parse(req.body);
    const result = await processTaskSyncBatch(
      req.auth.userId,
      req.auth.timezone,
      input.operations,
    );
    sendSuccess(res, 200, result);
  });

  router.get('/tasks/pull', async (req, res) => {
    if (!req.auth) {
      throw new AppError({ statusCode: 401, code: 'UNAUTHORIZED', message: 'Unauthorized' });
    }
    const since = typeof req.query['since'] === 'string' ? req.query['since'] : undefined;
    const data = await pullTaskSyncDelta(req.auth.userId, req.auth.timezone, since);
    sendSuccess(res, 200, data);
  });

  return router;
}
