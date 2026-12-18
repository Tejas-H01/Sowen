import cookieParser from 'cookie-parser';
import cors from 'cors';
import express, { type Express, type RequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import helmet from 'helmet';
import type { Logger } from 'pino';
import { createLogger } from './config/logger.js';
import { checkMongoReadiness } from './db/mongo.js';
import { AppError } from './errors/AppError.js';
import { createAuthenticateMiddleware } from './middleware/authenticate.js';
import { createCsrfOriginMiddleware } from './middleware/csrfOrigin.js';
import { createErrorHandler } from './middleware/errorHandler.js';
import { notFoundHandler } from './middleware/notFound.js';
import { requestIdMiddleware } from './middleware/requestId.js';
import { sanitizeBodyMiddleware } from './middleware/sanitize.js';
import { createAuthRouter } from './routes/auth.routes.js';
import { createAvailabilityRouter } from './routes/availability.routes.js';
import { createExportsRouter } from './routes/exports.routes.js';
import { createFocusRouter } from './routes/focus.routes.js';
import { createInsightsRouter } from './routes/insights.routes.js';
import { createPlannerRouter } from './routes/planner.routes.js';
import { createSyncRouter } from './routes/sync.routes.js';
import { createSystemRouter } from './routes/system.routes.js';
import { createTasksRouter } from './routes/tasks.routes.js';
import { createUsersRouter } from './routes/users.routes.js';
import { createWorldRouter } from './routes/world.routes.js';

export interface CreateAppOptions {
  corsOrigin?: string;
  trustProxy?: boolean;
  logger?: Logger;
  checkDbReady?: () => Promise<boolean>;
  rateLimitWindowMs?: number;
  rateLimitMax?: number;
  authRateLimitMax?: number;
  enableRateLimit?: boolean;
  jwtAccessSecret?: string;
  jwtAccessTtlMinutes?: number;
  jwtRefreshTtlDays?: number;
  cookieSecure?: boolean;
}

const noopMiddleware: RequestHandler = (_req, _res, next) => next();

export function createApp(options: CreateAppOptions = {}): Express {
  const app = express();
  const logger = options.logger ?? createLogger();
  const allowedOrigins = (options.corsOrigin ?? 'http://localhost:5173')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  app.disable('x-powered-by');
  if (options.trustProxy) {
    app.set('trust proxy', 1);
  }

  app.use(requestIdMiddleware);
  app.use(helmet());
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || allowedOrigins.includes(origin)) {
          callback(null, true);
          return;
        }
        callback(
          new AppError({
            statusCode: 403,
            code: 'FORBIDDEN',
            message: 'CORS origin not allowed',
          }),
        );
      },
      credentials: true,
    }),
  );

  app.use(express.json({ limit: '100kb' }));
  app.use(express.urlencoded({ extended: false, limit: '100kb' }));
  app.use(cookieParser());
  app.use(sanitizeBodyMiddleware);

  const systemRouter = createSystemRouter({
    checkDbReady: options.checkDbReady ?? checkMongoReadiness,
  });
  app.use('/api/v1', systemRouter);

  const windowMs = options.rateLimitWindowMs ?? 900_000;
  if (options.enableRateLimit !== false) {
    app.use(
      '/api/v1',
      rateLimit({
        windowMs,
        limit: options.rateLimitMax ?? 100,
        standardHeaders: 'draft-8',
        legacyHeaders: false,
      }),
    );
  }

  const authRateLimiter: RequestHandler =
    options.enableRateLimit === false
      ? noopMiddleware
      : rateLimit({
          windowMs,
          limit: options.authRateLimitMax ?? 25,
          standardHeaders: 'draft-8',
          legacyHeaders: false,
        });

  const accessSecret =
    options.jwtAccessSecret ?? 'dev-only-access-secret-replace-before-prod-32c';
  const authConfig = {
    accessSecret,
    accessTtlMinutes: options.jwtAccessTtlMinutes ?? 15,
    refreshTtlDays: options.jwtRefreshTtlDays ?? 14,
  };
  const cookieConfig = {
    secure: options.cookieSecure ?? false,
    refreshTtlDays: authConfig.refreshTtlDays,
  };

  const requireAuth = createAuthenticateMiddleware(accessSecret);
  const requireCsrfOrigin = createCsrfOriginMiddleware(allowedOrigins);

  app.use(
    '/api/v1/auth',
    createAuthRouter({
      authConfig,
      cookieConfig,
      requireAuth,
      requireCsrfOrigin,
      authRateLimiter,
    }),
  );

  app.use(
    '/api/v1/users',
    createUsersRouter({
      requireAuth,
      cookieSecure: cookieConfig.secure,
    }),
  );

  app.use('/api/v1/tasks', createTasksRouter({ requireAuth }));
  app.use('/api/v1/focus-sessions', createFocusRouter({ requireAuth }));
  app.use('/api/v1/availability', createAvailabilityRouter({ requireAuth }));
  app.use('/api/v1/planner', createPlannerRouter({ requireAuth }));
  app.use('/api/v1/world', createWorldRouter({ requireAuth }));
  app.use('/api/v1/insights', createInsightsRouter({ requireAuth }));
  app.use('/api/v1/exports', createExportsRouter({ requireAuth }));
  app.use('/api/v1/sync', createSyncRouter({ requireAuth }));

  app.use(notFoundHandler);
  app.use(createErrorHandler(logger));

  return app;
}
