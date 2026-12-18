import { Router, type RequestHandler } from 'express';
import {
  CreateAvailabilityExceptionRequestSchema,
  UpdateAvailabilityPolicyRequestSchema,
} from '@sowen/contracts';
import { AppError } from '../errors/AppError.js';
import {
  computeUserFeasibilityReport,
  deleteAvailabilityException,
  getAvailabilityPolicy,
  listAvailabilityExceptions,
  upsertAvailabilityException,
  upsertAvailabilityPolicy,
} from '../services/availability.service.js';
import { listApprovedOccupiedIntervals } from '../services/planner.service.js';
import { sendSuccess } from '../utils/http.js';

export interface AvailabilityRouterDeps {
  requireAuth: RequestHandler;
}

function getParam(raw: string | string[] | undefined): string {
  return Array.isArray(raw) ? (raw[0] ?? '') : (raw ?? '');
}

export function createAvailabilityRouter(deps: AvailabilityRouterDeps): Router {
  const router = Router();
  router.use(deps.requireAuth);

  router.get('/policy', async (req, res) => {
    if (!req.auth) throw new AppError({ statusCode: 401, code: 'UNAUTHORIZED', message: 'Unauthorized' });
    const policy = await getAvailabilityPolicy(req.auth.userId);
    sendSuccess(res, 200, { policy });
  });

  router.put('/policy', async (req, res) => {
    if (!req.auth) throw new AppError({ statusCode: 401, code: 'UNAUTHORIZED', message: 'Unauthorized' });
    const input = UpdateAvailabilityPolicyRequestSchema.parse(req.body);
    const policy = await upsertAvailabilityPolicy(req.auth.userId, input);
    sendSuccess(res, 200, { policy });
  });

  router.get('/exceptions', async (req, res) => {
    if (!req.auth) throw new AppError({ statusCode: 401, code: 'UNAUTHORIZED', message: 'Unauthorized' });
    const exceptions = await listAvailabilityExceptions(req.auth.userId);
    sendSuccess(res, 200, { exceptions });
  });

  router.post('/exceptions', async (req, res) => {
    if (!req.auth) throw new AppError({ statusCode: 401, code: 'UNAUTHORIZED', message: 'Unauthorized' });
    const input = CreateAvailabilityExceptionRequestSchema.parse(req.body);
    const exception = await upsertAvailabilityException(req.auth.userId, input);
    sendSuccess(res, 201, { exception });
  });

  router.delete('/exceptions/:id', async (req, res) => {
    if (!req.auth) throw new AppError({ statusCode: 401, code: 'UNAUTHORIZED', message: 'Unauthorized' });
    const result = await deleteAvailabilityException(req.auth.userId, getParam(req.params['id']));
    sendSuccess(res, 200, result);
  });

  router.get('/feasibility', async (req, res) => {
    if (!req.auth) throw new AppError({ statusCode: 401, code: 'UNAUTHORIZED', message: 'Unauthorized' });
    const rawDays = Number(req.query['horizonDays'] ?? 14);
    const horizonDays =
      Number.isInteger(rawDays) && rawDays >= 1 && rawDays <= 30 ? rawDays : 14;
    const now = new Date();
    const occupied = await listApprovedOccupiedIntervals(req.auth.userId, now);
    const report = await computeUserFeasibilityReport(
      req.auth.userId,
      req.auth.timezone,
      horizonDays,
      now,
      occupied,
    );
    sendSuccess(res, 200, report);
  });

  return router;
}
