import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { closeAllDbs } from './db/connection.js';
import { logger } from './logger.js';

const config = loadConfig();
const app = createApp({ config });

const server = app.listen(config.port, config.host, () => {
  logger.info('Server started', {
    url: `http://${config.host}:${config.port}`,
    provider: config.llmProvider,
    model: config.llmModel || undefined,
    logLevel: config.logLevel
  });
});

function shutdown(): void {
  logger.info('Server shutting down');
  server.close(() => {
    closeAllDbs();
    process.exit(0);
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
