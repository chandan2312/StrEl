/**
 * Idempotent MongoDB seed CLI:
 *  1. Seeds Categories (from site.config.json)
 *  2. Upserts all 12 Products with rich typed category-specific `specs`
 *  3. Normalizes Tags (`theme`, `sub_tag`, `hidden`, `seo`, `feature`, `compatibility`)
 *  4. Builds full two-sided `ProductRelation` graph + mirrors fast refs onto Product/Tag/Category docs
 *
 * Usage:
 *   npm run db:seed
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDotEnv } from './lib/env.mjs';
import { connectDb, disconnectDb, upsertProductInDb } from './lib/db.mjs';
import { rebuildAllRelations } from './lib/relations.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
loadDotEnv(ROOT);

async function main() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.error('[DB Seed] Missing MONGODB_URI in .env or environment.');
    process.exit(1);
  }

  const site = JSON.parse(fs.readFileSync(path.join(ROOT, 'site.config.json'), 'utf8'));
  console.log('[DB Seed] Connecting to MongoDB Atlas...');
  await connectDb(uri);

  const catalogDir = path.join(ROOT, 'catalog');
  const files = fs.readdirSync(catalogDir).filter((f) => f.endsWith('.json')).sort();
  if (files.length === 0) {
    console.log('[DB Seed] No JSON files found in /catalog.');
    await disconnectDb();
    return;
  }

  for (const file of files) {
    const raw = JSON.parse(fs.readFileSync(path.join(catalogDir, file), 'utf8'));
    await upsertProductInDb({
      ...raw,
      is_published: raw.is_published !== false,
    });
    console.log(`  ✓ upserted product ${raw.slug} (${raw.category})`);
  }

  console.log('[DB Seed] Building two-sided Category ↔ Tag ↔ Product ↔ ProductRelation graph...');
  const stats = await rebuildAllRelations(site);
  console.log('[DB Seed] Graph stats:', JSON.stringify(stats, null, 2));
  await disconnectDb();
}

main().catch(async (err) => {
  console.error('[DB Seed] Error:', err.message);
  try {
    await disconnectDb();
  } catch {}
  process.exit(1);
});
