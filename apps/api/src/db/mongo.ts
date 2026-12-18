import mongoose from 'mongoose';
import type { Logger } from 'pino';

const READINESS_PING_TIMEOUT_MS = 2000;

export async function connectMongo(uri: string, logger: Logger): Promise<void> {
  mongoose.set('strictQuery', true);

  mongoose.connection.on('error', (err) => {
    logger.error({ errName: err instanceof Error ? err.name : 'MongoError' }, 'MongoDB error');
  });

  mongoose.connection.on('disconnected', () => {
    logger.warn('MongoDB disconnected');
  });

  await mongoose.connect(uri, {
    serverSelectionTimeoutMS: 5000,
    maxPoolSize: 10,
  });

  logger.info('Connected to MongoDB');
}

export async function disconnectMongo(logger?: Logger): Promise<void> {
  if (mongoose.connection.readyState === 0) {
    return;
  }
  await mongoose.disconnect();
  logger?.info('Disconnected from MongoDB');
}

export async function checkMongoReadiness(): Promise<boolean> {
  if (mongoose.connection.readyState !== 1 || !mongoose.connection.db) {
    return false;
  }

  try {
    await Promise.race([
      mongoose.connection.db.admin().ping(),
      new Promise<never>((_, reject) => {
        setTimeout(() => reject(new Error('Mongo readiness ping timeout')), READINESS_PING_TIMEOUT_MS);
      }),
    ]);
    return true;
  } catch {
    return false;
  }
}
