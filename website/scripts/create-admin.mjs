/**
 * Safely create or promote an Admin / Superadmin account in MongoDB Atlas.
 *
 * Usage:
 *   node scripts/create-admin.mjs admin@streammochi.com "StrongPassword123!" "StreamMochi Owner"
 *   (or via ADMIN_EMAIL / ADMIN_PASSWORD / ADMIN_NAME env vars)
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDotEnv } from './lib/env.mjs';
import { connectDb, disconnectDb, User } from './lib/db.mjs';
import { hashPassword } from './lib/auth/password.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
loadDotEnv(ROOT);

async function main() {
  const email = String(process.argv[2] || process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const password = String(process.argv[3] || process.env.ADMIN_PASSWORD || '');
  const displayName = String(process.argv[4] || process.env.ADMIN_NAME || 'StreamMochi Admin').trim();

  if (!email || !password || password.length < 8) {
    console.error('Usage: node scripts/create-admin.mjs <email> <password-min-8-chars> [display-name]');
    process.exit(1);
  }
  if (!process.env.MONGODB_URI) {
    console.error('[Admin Create] Missing MONGODB_URI in .env');
    process.exit(1);
  }

  await connectDb(process.env.MONGODB_URI);
  const passwordHash = await hashPassword(password);
  const user = await User.findOneAndUpdate(
    { email },
    {
      $set: {
        email,
        display_name: displayName,
        password_hash: passwordHash,
        email_verified: true,
        status: 'active',
        roles: ['superadmin', 'admin', 'creator', 'user'],
        'security.password_changed_at': new Date(),
        'security.failed_login_attempts': 0,
        'security.locked_until': null,
      },
    },
    { upsert: true, returnDocument: 'after', runValidators: true, setDefaultsOnInsert: true },
  ).lean();

  console.log(`[Admin Create] Ready: ${user.email} (${user.roles.join(', ')})`);
  await disconnectDb();
}

main().catch(async (err) => {
  console.error('[Admin Create] Error:', err.message);
  try {
    await disconnectDb();
  } catch {}
  process.exit(1);
});
