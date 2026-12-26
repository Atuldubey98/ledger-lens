import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { closeAllDbs } from './db/connection.js';

const config = loadConfig();
const app = createApp({ config });

const server = app.listen(config.port, config.host, () => {
  console.log(
    `LedgerLens API listening at http://${config.host}:${config.port} (provider: ${config.llmProvider})`
  );
});

function shutdown(): void {
  server.close(() => {
    closeAllDbs();
    process.exit(0);
  });
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
