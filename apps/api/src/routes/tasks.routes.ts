import { Router, type RequestHandler } from 'express';
import {
  AcceptTaskEstimationRequestSchema,
  AddTaskPrerequisiteRequestSchema,
  CreateTaskRequestSchema,
  ReviseRemainingEffortRequestSchema,
  TaskListQuerySchema,
  TaskVersionInputSchema,
  UpdateTaskRequestSchema,
} from '@sowen/contracts';
import { AppError } from '../errors/AppError.js';
import {
  addTaskPrerequisite,
  getTaskDependenciesDetail,
  getUserDependencyGraph,
  removeTaskPrerequisite,
} from '../services/dependencies.service.js';
import { getUserEstimationProfile } from '../services/estimation.service.js';
import {
  acceptTaskEstimationForUser,
  completeTaskForUser,
  createTaskForUser,
  dismissTaskEstimationForUser,
  getDashboardForUser,
  getTaskForUser,
  listTasksForUser,
  reopenTaskForUser,
  reviseTaskRemainingEffortForUser,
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

  router.get('/estimation-profile', async (req, res) => {
    if (!req.auth) {
      throw new AppError({ statusCode: 401, code: 'UNAUTHORIZED', message: 'Unauthorized' });
    }
    const profile = await getUserEstimationProfile(req.auth.userId);
    sendSuccess(res, 200, profile);
  });

  router.get('/dependency-graph', async (req, res) => {
    if (!req.auth) {
      throw new AppError({ statusCode: 401, code: 'UNAUTHORIZED', message: 'Unauthorized' });
    }
    const graph = await getUserDependencyGraph(req.auth.userId);
    sendSuccess(res, 200, graph);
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

  router.post('/:id/estimation/accept', async (req, res) => {
    if (!req.auth) {
      throw new AppError({ statusCode: 401, code: 'UNAUTHORIZED', message: 'Unauthorized' });
    }
    const input = AcceptTaskEstimationRequestSchema.parse(req.body);
    const task = await acceptTaskEstimationForUser(
      req.auth.userId,
      req.auth.timezone,
      getParamId(req.params['id']),
      input,
    );
    sendSuccess(res, 200, { task });
  });

  router.post('/:id/estimation/dismiss', async (req, res) => {
    if (!req.auth) {
      throw new AppError({ statusCode: 401, code: 'UNAUTHORIZED', message: 'Unauthorized' });
    }
    const input = TaskVersionInputSchema.parse(req.body);
    if (input.version === undefined) {
      throw new AppError({
        statusCode: 400,
        code: 'VALIDATION_ERROR',
        message: 'Task version is required',
      });
    }
    const task = await dismissTaskEstimationForUser(
      req.auth.userId,
      req.auth.timezone,
      getParamId(req.params['id']),
      input.version,
    );
    sendSuccess(res, 200, { task });
  });

  router.patch('/:id/remaining-effort', async (req, res) => {
    if (!req.auth) {
      throw new AppError({ statusCode: 401, code: 'UNAUTHORIZED', message: 'Unauthorized' });
    }
    const input = ReviseRemainingEffortRequestSchema.parse(req.body);
    const task = await reviseTaskRemainingEffortForUser(
      req.auth.userId,
      req.auth.timezone,
      getParamId(req.params['id']),
      input,
    );
    sendSuccess(res, 200, { task });
  });

  router.get('/:id/dependencies', async (req, res) => {
    if (!req.auth) {
      throw new AppError({ statusCode: 401, code: 'UNAUTHORIZED', message: 'Unauthorized' });
    }
    const detail = await getTaskDependenciesDetail(
      req.auth.userId,
      getParamId(req.params['id']),
    );
    sendSuccess(res, 200, detail);
  });

  router.post('/:id/dependencies', async (req, res) => {
    if (!req.auth) {
      throw new AppError({ statusCode: 401, code: 'UNAUTHORIZED', message: 'Unauthorized' });
    }
    const input = AddTaskPrerequisiteRequestSchema.parse(req.body);
    const detail = await addTaskPrerequisite(
      req.auth.userId,
      getParamId(req.params['id']),
      input.prerequisiteTaskId,
    );
    sendSuccess(res, 200, detail);
  });

  router.delete('/:id/dependencies/:prerequisiteId', async (req, res) => {
    if (!req.auth) {
      throw new AppError({ statusCode: 401, code: 'UNAUTHORIZED', message: 'Unauthorized' });
    }
    const detail = await removeTaskPrerequisite(
      req.auth.userId,
      getParamId(req.params['id']),
      getParamId(req.params['prerequisiteId']),
    );
    sendSuccess(res, 200, detail);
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
