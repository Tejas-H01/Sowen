import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { z } from 'zod';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const apiEnvPath = path.resolve(__dirname, '../../.env');

const booleanFromEnv = z
  .enum(['true', 'false'])
  .default('false')
  .transform((value) => value === 'true');

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  TRUST_PROXY: booleanFromEnv,
  MONGODB_URI: z
    .string()
    .trim()
    .min(1, 'MONGODB_URI is required')
    .refine(
      (uri) => uri.startsWith('mongodb://') || uri.startsWith('mongodb+srv://'),
      'MONGODB_URI must start with mongodb:// or mongodb+srv://',
    )
    .refine(
      (uri) => !uri.includes('<PASSWORD>'),
      'MONGODB_URI still contains the <PASSWORD> placeholder; update apps/api/.env with your Atlas password',
    ),
  CORS_ORIGIN: z.string().trim().min(1).default('http://localhost:5173'),
  JWT_ACCESS_SECRET: z.string().min(32).default('dev-only-access-secret-replace-before-prod-32c'),
  JWT_REFRESH_SECRET: z
    .string()
    .min(32)
    .default('dev-only-refresh-secret-replace-before-prod-32c'),
  JWT_ACCESS_TTL_MINUTES: z.coerce.number().int().min(1).max(120).default(15),
  JWT_REFRESH_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(14),
  COOKIE_SECURE: booleanFromEnv,
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().min(1000).default(900_000),
  RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(100),
});

export type AppEnv = z.infer<typeof EnvSchema>;

export function loadEnv(overrides?: NodeJS.ProcessEnv): AppEnv {
  if (!overrides) {
    dotenv.config({ path: apiEnvPath, quiet: true });
  }

  const parsed = EnvSchema.safeParse(overrides ?? process.env);
  if (!parsed.success) {
    const issuePaths = parsed.error.issues
      .map((issue) => `${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid backend environment configuration (${issuePaths})`);
  }

  return parsed.data;
}

export function getEnvFileLocation(): string {
  return apiEnvPath;
}
