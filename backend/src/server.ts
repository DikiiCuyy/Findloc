import app from './app.js';
import { config } from './config.js';
import { pool } from './db.js';

const server = app.listen(config.PORT, () => {
  console.log(`Findloc API berjalan di http://localhost:${config.PORT}`);
});

async function shutdown(): Promise<void> {
  server.close();
  await pool.end();
}

process.on('SIGINT', () => void shutdown());
process.on('SIGTERM', () => void shutdown());
