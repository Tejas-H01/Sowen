import { Router, type RequestHandler } from 'express';
import { AppError } from '../errors/AppError.js';
import {
  exportUserCsvArchive,
  exportUserJsonArchive,
} from '../services/insights.service.js';

export interface ExportsRouterDeps {
  requireAuth: RequestHandler;
}

export function createExportsRouter(deps: ExportsRouterDeps): Router {
  const router = Router();
  router.use(deps.requireAuth);

  router.get('/json', async (req, res) => {
    if (!req.auth) {
      throw new AppError({ statusCode: 401, code: 'UNAUTHORIZED', message: 'Unauthorized' });
    }
    const archive = await exportUserJsonArchive(req.auth.userId);
    const dateStamp = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="sowen-export-${dateStamp}.json"`,
    );
    res.status(200).send(JSON.stringify(archive, null, 2));
  });

  router.get('/csv', async (req, res) => {
    if (!req.auth) {
      throw new AppError({ statusCode: 401, code: 'UNAUTHORIZED', message: 'Unauthorized' });
    }
    const csv = await exportUserCsvArchive(req.auth.userId);
    const dateStamp = new Date().toISOString().slice(0, 10);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="sowen-export-${dateStamp}.csv"`,
    );
    res.status(200).send(csv);
  });

  return router;
}
