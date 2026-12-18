import { Router, type RequestHandler } from 'express';
import {
  FinishFocusSessionRequestSchema,
  FocusSessionListQuerySchema,
  LogManualEffortRequestSchema,
  SessionVersionActionSchema,
  StartFocusSessionRequestSchema,
} from '@sowen/contracts';
import { AppError } from '../errors/AppError.js';
import {
  advancePomodoroSession,
  cancelFocusSession,
  finishFocusSession,
  getActiveFocusSession,
  getDailyFocusStats,
  getTaskEffortSummary,
  listFocusSessions,
  logManualEffort,
  pauseFocusSession,
  resumeFocusSession,
  startFocusSession,
} from '../services/focus.service.js';
import { sendSuccess } from '../utils/http.js';

export interface FocusRouterDeps {
  requireAuth: RequestHandler;
}

function getParam(raw: string | string[] | undefined): string {
  return Array.isArray(raw) ? (raw[0] ?? '') : (raw ?? '');
}

export function createFocusRouter(deps: FocusRouterDeps): Router {
  const router = Router();
  router.use(deps.requireAuth);

  router.get('/active', async (req, res) => {
    if (!req.auth) {
      throw new AppError({ statusCode: 401, code: 'UNAUTHORIZED', message: 'Unauthorized' });
    }
    const data = await getActiveFocusSession(req.auth.userId);
    sendSuccess(res, 200, data);
  });

  router.get('/stats/daily', async (req, res) => {
    if (!req.auth) {
      throw new AppError({ statusCode: 401, code: 'UNAUTHORIZED', message: 'Unauthorized' });
    }
    const stats = await getDailyFocusStats(req.auth.userId, req.auth.timezone);
    sendSuccess(res, 200, stats);
  });

  router.get('/tasks/:taskId/summary', async (req, res) => {
    if (!req.auth) {
      throw new AppError({ statusCode: 401, code: 'UNAUTHORIZED', message: 'Unauthorized' });
    }
    const summary = await getTaskEffortSummary(
      req.auth.userId,
      getParam(req.params['taskId']),
    );
    sendSuccess(res, 200, summary);
  });

  router.get('/', async (req, res) => {
    if (!req.auth) {
      throw new AppError({ statusCode: 401, code: 'UNAUTHORIZED', message: 'Unauthorized' });
    }
    const query = FocusSessionListQuerySchema.parse(req.query);
    const list = await listFocusSessions(req.auth.userId, query);
    sendSuccess(res, 200, list);
  });

  router.post('/start', async (req, res) => {
    if (!req.auth) {
      throw new AppError({ statusCode: 401, code: 'UNAUTHORIZED', message: 'Unauthorized' });
    }
    const input = StartFocusSessionRequestSchema.parse(req.body);
    const session = await startFocusSession(req.auth.userId, input);
    sendSuccess(res, 201, { session });
  });

  router.post('/manual', async (req, res) => {
    if (!req.auth) {
      throw new AppError({ statusCode: 401, code: 'UNAUTHORIZED', message: 'Unauthorized' });
    }
    const input = LogManualEffortRequestSchema.parse(req.body);
    const session = await logManualEffort(req.auth.userId, input);
    sendSuccess(res, 201, { session });
  });

  router.post('/:id/pause', async (req, res) => {
    if (!req.auth) {
      throw new AppError({ statusCode: 401, code: 'UNAUTHORIZED', message: 'Unauthorized' });
    }
    const input = SessionVersionActionSchema.parse(req.body);
    const session = await pauseFocusSession(
      req.auth.userId,
      getParam(req.params['id']),
      input.version,
    );
    sendSuccess(res, 200, { session });
  });

  router.post('/:id/resume', async (req, res) => {
    if (!req.auth) {
      throw new AppError({ statusCode: 401, code: 'UNAUTHORIZED', message: 'Unauthorized' });
    }
    const input = SessionVersionActionSchema.parse(req.body);
    const session = await resumeFocusSession(
      req.auth.userId,
      getParam(req.params['id']),
      input.version,
    );
    sendSuccess(res, 200, { session });
  });

  router.post('/:id/advance', async (req, res) => {
    if (!req.auth) {
      throw new AppError({ statusCode: 401, code: 'UNAUTHORIZED', message: 'Unauthorized' });
    }
    const input = SessionVersionActionSchema.parse(req.body);
    const session = await advancePomodoroSession(
      req.auth.userId,
      getParam(req.params['id']),
      input.version,
    );
    sendSuccess(res, 200, { session });
  });

  router.post('/:id/finish', async (req, res) => {
    if (!req.auth) {
      throw new AppError({ statusCode: 401, code: 'UNAUTHORIZED', message: 'Unauthorized' });
    }
    const input = FinishFocusSessionRequestSchema.parse(req.body);
    const session = await finishFocusSession(
      req.auth.userId,
      getParam(req.params['id']),
      input,
    );
    sendSuccess(res, 200, { session });
  });

  router.post('/:id/cancel', async (req, res) => {
    if (!req.auth) {
      throw new AppError({ statusCode: 401, code: 'UNAUTHORIZED', message: 'Unauthorized' });
    }
    const input = SessionVersionActionSchema.parse(req.body);
    const session = await cancelFocusSession(
      req.auth.userId,
      getParam(req.params['id']),
      input.version,
    );
    sendSuccess(res, 200, { session });
  });

  return router;
}
