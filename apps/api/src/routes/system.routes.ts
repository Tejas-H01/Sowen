import { Router } from 'express';
import type { HealthData, ReadyData } from '@sowen/contracts';
import { sendError, sendSuccess } from '../utils/http.js';

export interface SystemRouterDeps {
  checkDbReady: () => Promise<boolean>;
}

export function createSystemRouter(deps: SystemRouterDeps): Router {
  const router = Router();

  router.get('/health', (_req, res) => {
    const data: HealthData = {
      status: 'ok',
      service: 'sowen-api',
      uptimeSeconds: Math.round(process.uptime() * 100) / 100,
      timestamp: new Date().toISOString(),
    };
    sendSuccess(res, 200, data);
  });

  router.get('/ready', async (_req, res) => {
    const isMongoReady = await deps.checkDbReady();
    if (!isMongoReady) {
      sendError(res, 503, 'SERVICE_UNAVAILABLE', 'Database dependency is not ready');
      return;
    }

    const data: ReadyData = {
      status: 'ready',
      checks: {
        mongodb: 'connected',
      },
      timestamp: new Date().toISOString(),
    };
    sendSuccess(res, 200, data);
  });

  return router;
}
