import { loadEnv } from './config/env.js';
import { createDbConnection, initializeDatabase } from './db/connection.js';
import { createApp } from './app.js';

async function main(): Promise<void> {
  const env = loadEnv();
  const db = createDbConnection(env);
  await initializeDatabase(db);

  const app = createApp({ db, env });

  app.listen(env.PORT, () => {
    console.log(
      `[avizaa-dpp] Listening on port ${env.PORT} (dialect=${env.DB_DIALECT}, llmModel=${env.LLM_MODEL})`,
    );
  });
}

main().catch((err) => {
  console.error('[avizaa-dpp] Fatal startup error:', err);
  process.exit(1);
});
