import { Router, type RequestHandler } from 'express';
import {
  CreateTaskRequestSchema,
  TaskListQuerySchema,
  TaskVersionInputSchema,
  UpdateTaskRequestSchema,
} from '@sowen/contracts';
import { AppError } from '../errors/AppError.js';
import {
  completeTaskForUser,
  createTaskForUser,
  getDashboardForUser,
  getTaskForUser,
  listTasksForUser,
  reopenTaskForUser,
  softDeleteTaskForUser,
  updateTaskForUser,
} from '../services/task.service.js';
import { sendSuccess } from '../utils/http.js';

export interface TasksRouterDeps {
  requireAuth: RequestHandler;
}

function getParamId(raw: string | string[] | undefined): string {
  return Array.isArray(raw) ? (raw[0] ?? '') : (raw ?? '');
}

export function createTasksRouter(deps: TasksRouterDeps): Router {
  const router = Router();
  router.use(deps.requireAuth);

  router.get('/dashboard', async (req, res) => {
    if (!req.auth) {
      throw new AppError({ statusCode: 401, code: 'UNAUTHORIZED', message: 'Unauthorized' });
    }
    const dashboard = await getDashboardForUser(req.auth.userId, req.auth.timezone);
    sendSuccess(res, 200, dashboard);
  });

  router.get('/', async (req, res) => {
    if (!req.auth) {
      throw new AppError({ statusCode: 401, code: 'UNAUTHORIZED', message: 'Unauthorized' });
    }
    const query = TaskListQuerySchema.parse(req.query);
    const list = await listTasksForUser(req.auth.userId, req.auth.timezone, query);
    sendSuccess(res, 200, list);
  });

  router.post('/', async (req, res) => {
    if (!req.auth) {
      throw new AppError({ statusCode: 401, code: 'UNAUTHORIZED', message: 'Unauthorized' });
    }
    const input = CreateTaskRequestSchema.parse(req.body);
    const task = await createTaskForUser(req.auth.userId, req.auth.timezone, input);
    sendSuccess(res, 201, { task });
  });

  router.get('/:id', async (req, res) => {
    if (!req.auth) {
      throw new AppError({ statusCode: 401, code: 'UNAUTHORIZED', message: 'Unauthorized' });
    }
    const task = await getTaskForUser(
      req.auth.userId,
      req.auth.timezone,
      getParamId(req.params['id']),
    );
    sendSuccess(res, 200, { task });
  });

  router.patch('/:id', async (req, res) => {
    if (!req.auth) {
      throw new AppError({ statusCode: 401, code: 'UNAUTHORIZED', message: 'Unauthorized' });
    }
    const input = UpdateTaskRequestSchema.parse(req.body);
    const task = await updateTaskForUser(
      req.auth.userId,
      req.auth.timezone,
      getParamId(req.params['id']),
      input,
    );
    sendSuccess(res, 200, { task });
  });

  router.post('/:id/complete', async (req, res) => {
    if (!req.auth) {
      throw new AppError({ statusCode: 401, code: 'UNAUTHORIZED', message: 'Unauthorized' });
    }
    const body = req.body && Object.keys(req.body).length > 0 ? TaskVersionInputSchema.parse(req.body) : {};
    const task = await completeTaskForUser(
      req.auth.userId,
      req.auth.timezone,
      getParamId(req.params['id']),
      body.version,
    );
    sendSuccess(res, 200, { task });
  });

  router.post('/:id/reopen', async (req, res) => {
    if (!req.auth) {
      throw new AppError({ statusCode: 401, code: 'UNAUTHORIZED', message: 'Unauthorized' });
    }
    const body = req.body && Object.keys(req.body).length > 0 ? TaskVersionInputSchema.parse(req.body) : {};
    const task = await reopenTaskForUser(
      req.auth.userId,
      req.auth.timezone,
      getParamId(req.params['id']),
      body.version,
    );
    sendSuccess(res, 200, { task });
  });

  router.delete('/:id', async (req, res) => {
    if (!req.auth) {
      throw new AppError({ statusCode: 401, code: 'UNAUTHORIZED', message: 'Unauthorized' });
    }
    const body = req.body && Object.keys(req.body).length > 0 ? TaskVersionInputSchema.parse(req.body) : {};
    const result = await softDeleteTaskForUser(
      req.auth.userId,
      getParamId(req.params['id']),
      body.version,
    );
    sendSuccess(res, 200, result);
  });

  return router;
}
