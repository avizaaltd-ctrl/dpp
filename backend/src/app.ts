import fs from 'node:fs';
import path from 'node:path';
import cors from 'cors';
import express, { type Express } from 'express';
import helmet from 'helmet';
import type { AppEnv } from './config/env.js';
import type { DbClient } from './db/connection.js';
import { PassportRepository } from './db/repositories/passportRepository.js';
import { UserRepository } from './db/repositories/userRepository.js';
import { attachApiKeyAuth } from './middleware/auth.js';
import { errorHandler } from './middleware/errorHandler.js';
import { createAuthRouter } from './routes/auth.routes.js';
import { createBatchAndLeadsRouter } from './routes/batchAndLeads.routes.js';
import { createBmsRouter } from './routes/bms.routes.js';
import { createChatRouter } from './routes/chat.routes.js';
import { createExtractionRouter } from './routes/extraction.routes.js';
import { createGs1Router } from './routes/gs1.routes.js';
import { createPassportsRouter } from './routes/passports.routes.js';
import { createPlatformAndTenantRouter } from './routes/platformAndTenant.routes.js';
import { HttpExternalLlmClient, type ExternalLlmClient } from './services/llmClient.js';

export interface AppDependencies {
  db: DbClient;
  env: AppEnv;
  llmClient?: ExternalLlmClient;
}

export function createApp(deps: AppDependencies): Express {
  const { db, env } = deps;
  const llmClient = deps.llmClient ?? new HttpExternalLlmClient(env);

  const userRepo = new UserRepository(db);
  const passportRepo = new PassportRepository(db);

  const app = express();
  app.set('trust proxy', 1);

  app.use(
    helmet({
      contentSecurityPolicy: false, // Allow inline SVG QR rendering & SPA assets cleanly
    }),
  );
  app.use(
    cors({
      origin: env.CORS_ORIGIN === '*' ? true : env.CORS_ORIGIN.split(',').map((s) => s.trim()),
      credentials: true,
    }),
  );
  app.use(express.json({ limit: '2mb' }));

  // Resolve permanent Tenant API Keys (`X-API-Key: avz_live_...`) before API routes
  app.use('/api/v1', attachApiKeyAuth(db));

  // Healthcheck
  app.get('/api/v1/health', async (_req, res) => {
    try {
      await db.raw('SELECT 1');
      res.json({
        status: 'ok',
        service: 'avizaa-dpp-api',
        db: 'connected',
        dialect: env.DB_DIALECT,
        llmConfigured: llmClient.isConfigured(),
        llmModel: llmClient.model,
      });
    } catch {
      res.status(503).json({ status: 'degraded', db: 'disconnected' });
    }
  });

  // REST API v1
  app.use('/api/v1/auth', createAuthRouter(userRepo, env));
  app.use('/api/v1', createPlatformAndTenantRouter(db, userRepo, passportRepo, env));
  app.use('/api/v1', createBatchAndLeadsRouter(db, passportRepo, env));
  app.use('/api/v1', createPassportsRouter(passportRepo, env));
  app.use('/api/v1', createBmsRouter(passportRepo, env));
  app.use('/api/v1', createExtractionRouter(passportRepo, llmClient, env));
  app.use('/api/v1', createChatRouter(passportRepo, llmClient, env));

  // Canonical GS1 Digital Link resolver & QR export
  app.use('/', createGs1Router(passportRepo, env, db));

  // Serve compiled static frontend on IONOS single-process hosting if present
  const frontendDist = path.resolve(env.FRONTEND_DIST_PATH);
  if (fs.existsSync(frontendDist)) {
    app.use(express.static(frontendDist));
    app.get(['/', '/lookup', '/portal', '/pricing', '/privacy', '/signup'], (_req, res) => {
      res.sendFile(path.join(frontendDist, 'index.html'));
    });
  }

  app.use(errorHandler);
  return app;
}
