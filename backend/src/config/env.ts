import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  APP_BASE_URL: z.string().url().default('http://localhost:3000'),
  DB_DIALECT: z.enum(['mysql2', 'pg', 'better-sqlite3']).default('better-sqlite3'),
  DATABASE_URL: z.string().min(1).default('./data/avizaa_dpp.sqlite'),
  JWT_SECRET: z.string().min(16).default('avizaa-dpp-dev-jwt-secret-change-in-production'),
  JWT_EXPIRES_IN: z.string().default('8h'),
  LLM_API_KEY: z.string().optional().default(''),
  LLM_MODEL: z.string().min(1).default('gpt-4o-mini'),
  LLM_BASE_URL: z.string().url().default('https://api.openai.com/v1'),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
  MAX_PDF_UPLOAD_MB: z.coerce.number().positive().max(25).default(10),
  FRONTEND_DIST_PATH: z.string().default('../frontend/dist'),
  PLATFORM_ADMIN_EMAILS: z.string().default('admin@avizaa.com'),
  LEAD_NOTIFY_EMAIL: z.string().default('support@avizaa.com'),
});

export type AppEnv = z.infer<typeof EnvSchema>;

export function loadEnv(overrides?: Partial<Record<keyof AppEnv, string | number>>): AppEnv {
  return EnvSchema.parse({
    ...process.env,
    ...overrides,
  });
}
