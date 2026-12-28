/**
 * Dedicated PM2 / process-manager entrypoint (avoids PM2 fork argv[1] ESM mismatch).
 */
import { startServer } from './serve.mjs';

startServer().catch((err) => {
  console.error('[Streamochi] Fatal startup error:', err);
  process.exit(1);
});
