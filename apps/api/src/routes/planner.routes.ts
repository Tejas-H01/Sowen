import { Router, type RequestHandler } from 'express';
import {
  ApplyRecoveryActionRequestSchema,
  BatchCreatePlannedBlocksRequestSchema,
  CreatePlannedBlockRequestSchema,
  UpdatePlannedBlockRequestSchema,
} from '@sowen/contracts';
import { AppError } from '../errors/AppError.js';
import {
  createApprovedPlannedBlock,
  createApprovedPlannedBlocksBatch,
  deleteApprovedPlannedBlock,
  getSuggestedScheduleForUser,
  getTaskRecommendationsForUser,
  listApprovedPlannedBlocks,
  updateApprovedPlannedBlock,
} from '../services/planner.service.js';
import {
  applyRecoveryActionForUser,
  getOverdueRecoveryForUser,
} from '../services/recovery.service.js';
import { sendSuccess } from '../utils/http.js';

export interface PlannerRouterDeps {
  requireAuth: RequestHandler;
}

function getParam(raw: string | string[] | undefined): string {
  return Array.isArray(raw) ? (raw[0] ?? '') : (raw ?? '');
}

export function createPlannerRouter(deps: PlannerRouterDeps): Router {
  const router = Router();
  router.use(deps.requireAuth);

  router.get('/recommendations', async (req, res) => {
    if (!req.auth) throw new AppError({ statusCode: 401, code: 'UNAUTHORIZED', message: 'Unauthorized' });
    const recommendations = await getTaskRecommendationsForUser(
      req.auth.userId,
      req.auth.timezone,
    );
    sendSuccess(res, 200, { recommendations });
  });

  router.get('/schedule/suggest', async (req, res) => {
    if (!req.auth) throw new AppError({ statusCode: 401, code: 'UNAUTHORIZED', message: 'Unauthorized' });
    const rawDays = Number(req.query['horizonDays'] ?? 7);
    const horizonDays =
      Number.isInteger(rawDays) && rawDays >= 1 && rawDays <= 14 ? rawDays : 7;
    const schedule = await getSuggestedScheduleForUser(
      req.auth.userId,
      req.auth.timezone,
      horizonDays,
    );
    sendSuccess(res, 200, schedule);
  });

  router.get('/blocks', async (req, res) => {
    if (!req.auth) throw new AppError({ statusCode: 401, code: 'UNAUTHORIZED', message: 'Unauthorized' });
    const blocks = await listApprovedPlannedBlocks(req.auth.userId);
    sendSuccess(res, 200, { blocks });
  });

  router.post('/blocks', async (req, res) => {
    if (!req.auth) throw new AppError({ statusCode: 401, code: 'UNAUTHORIZED', message: 'Unauthorized' });
    const input = CreatePlannedBlockRequestSchema.parse(req.body);
    const block = await createApprovedPlannedBlock(req.auth.userId, input);
    sendSuccess(res, 201, { block });
  });

  router.post('/blocks/batch', async (req, res) => {
    if (!req.auth) throw new AppError({ statusCode: 401, code: 'UNAUTHORIZED', message: 'Unauthorized' });
    const input = BatchCreatePlannedBlocksRequestSchema.parse(req.body);
    const blocks = await createApprovedPlannedBlocksBatch(req.auth.userId, input.blocks);
    sendSuccess(res, 201, { blocks });
  });

  router.patch('/blocks/:id', async (req, res) => {
    if (!req.auth) throw new AppError({ statusCode: 401, code: 'UNAUTHORIZED', message: 'Unauthorized' });
    const input = UpdatePlannedBlockRequestSchema.parse(req.body);
    const block = await updateApprovedPlannedBlock(
      req.auth.userId,
      getParam(req.params['id']),
      input,
    );
    sendSuccess(res, 200, { block });
  });

  router.delete('/blocks/:id', async (req, res) => {
    if (!req.auth) throw new AppError({ statusCode: 401, code: 'UNAUTHORIZED', message: 'Unauthorized' });
    const result = await deleteApprovedPlannedBlock(req.auth.userId, getParam(req.params['id']));
    sendSuccess(res, 200, result);
  });

  router.get('/recovery', async (req, res) => {
    if (!req.auth) throw new AppError({ statusCode: 401, code: 'UNAUTHORIZED', message: 'Unauthorized' });
    const report = await getOverdueRecoveryForUser(req.auth.userId, req.auth.timezone);
    sendSuccess(res, 200, report);
  });

  router.post('/recovery/apply', async (req, res) => {
    if (!req.auth) throw new AppError({ statusCode: 401, code: 'UNAUTHORIZED', message: 'Unauthorized' });
    const input = ApplyRecoveryActionRequestSchema.parse(req.body);
    const result = await applyRecoveryActionForUser(req.auth.userId, req.auth.timezone, input);
    sendSuccess(res, 200, result);
  });

  return router;
}
