import { createApp } from './app.js';
import { loadEnv } from './config/env.js';
import { createLogger } from './config/logger.js';
import { connectMongo, disconnectMongo } from './db/mongo.js';

async function bootstrap(): Promise<void> {
  const logger = createLogger();

  let env;
  try {
    env = loadEnv();
  } catch (err) {
    logger.fatal(
      { reason: err instanceof Error ? err.message : 'Environment validation failed' },
      'Failed to load backend environment configuration',
    );
    process.exit(1);
  }

  const configuredLogger = createLogger(env.LOG_LEVEL);

  try {
    await connectMongo(env.MONGODB_URI, configuredLogger);
  } catch (err) {
    configuredLogger.fatal(
      { errName: err instanceof Error ? err.name : 'MongoConnectError' },
      'Initial MongoDB connection failed',
    );
    process.exit(1);
  }

  const app = createApp({
    corsOrigin: env.CORS_ORIGIN,
    trustProxy: env.TRUST_PROXY,
    logger: configuredLogger,
    rateLimitWindowMs: env.RATE_LIMIT_WINDOW_MS,
    rateLimitMax: env.RATE_LIMIT_MAX,
    jwtAccessSecret: env.JWT_ACCESS_SECRET,
    jwtAccessTtlMinutes: env.JWT_ACCESS_TTL_MINUTES,
    jwtRefreshTtlDays: env.JWT_REFRESH_TTL_DAYS,
    cookieSecure: env.COOKIE_SECURE,
  });

  const server = app.listen(env.PORT, () => {
    configuredLogger.info({ port: env.PORT, env: env.NODE_ENV }, 'Sowen API server listening');
  });

  let isShuttingDown = false;
  const shutdown = (signal: string) => {
    if (isShuttingDown) return;
    isShuttingDown = true;
    configuredLogger.info({ signal }, 'Graceful shutdown initiated');

    const forceExitTimer = setTimeout(() => {
      configuredLogger.error('Graceful shutdown timed out; forcing exit');
      process.exit(1);
    }, 10_000);
    forceExitTimer.unref();

    server.close(async (closeErr) => {
      if (closeErr) {
        configuredLogger.error({ errName: closeErr.name }, 'HTTP server close error');
      }
      try {
        await disconnectMongo(configuredLogger);
        clearTimeout(forceExitTimer);
        process.exit(closeErr ? 1 : 0);
      } catch (dbErr) {
        configuredLogger.error(
          { errName: dbErr instanceof Error ? dbErr.name : 'DisconnectError' },
          'Error disconnecting MongoDB during shutdown',
        );
        process.exit(1);
      }
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('unhandledRejection', (reason) => {
    configuredLogger.error(
      { errName: reason instanceof Error ? reason.name : 'UnhandledRejection' },
      'Unhandled promise rejection',
    );
  });
}

void bootstrap();
