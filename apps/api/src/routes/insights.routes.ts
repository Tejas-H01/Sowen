import { Router, type RequestHandler } from 'express';
import { InsightsQuerySchema } from '@sowen/contracts';
import { AppError } from '../errors/AppError.js';
import { getProductivityInsightsForUser } from '../services/insights.service.js';
import { sendSuccess } from '../utils/http.js';

export interface InsightsRouterDeps {
  requireAuth: RequestHandler;
}

export function createInsightsRouter(deps: InsightsRouterDeps): Router {
  const router = Router();
  router.use(deps.requireAuth);

  router.get('/', async (req, res) => {
    if (!req.auth) {
      throw new AppError({ statusCode: 401, code: 'UNAUTHORIZED', message: 'Unauthorized' });
    }
    const query = InsightsQuerySchema.parse(req.query);
    const data = await getProductivityInsightsForUser(
      req.auth.userId,
      req.auth.timezone,
      query.days,
    );
    sendSuccess(res, 200, data);
  });

  return router;
}
