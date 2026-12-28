/**
 * Zero-dependency .env loader for CLI scripts (serve.mjs, build.mjs, sync-r2.mjs).
 * Never overwrites variables already present in process.env.
 */
import fs from 'node:fs';
import path from 'node:path';

export function loadDotEnv(rootDir, { filename = '.env' } = {}) {
  const envPath = path.join(rootDir, filename);
  if (!fs.existsSync(envPath)) return false;

  const text = fs.readFileSync(envPath, 'utf8');
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;
    if (Object.prototype.hasOwnProperty.call(process.env, key) && process.env[key] !== '') continue;

    let value = line.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"') && value.length >= 2) ||
      (value.startsWith("'") && value.endsWith("'") && value.length >= 2)
    ) {
      value = value.slice(1, -1);
    }
    process.env[key] = value;
  }
  return true;
}
