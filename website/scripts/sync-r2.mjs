/**
 * Sync local public/p/<slug>/images/* and public/p/<slug>/preview.mp4 to Cloudflare R2.
 *
 * Usage:
 *   npm run r2:sync -- --dry-run    # Preview every object key & CDN URL without uploading
 *   npm run r2:sync                 # Upload missing/new media to R2 (skips existing sizes)
 *   npm run r2:sync -- --force      # Re-upload every image & video
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadDotEnv } from './lib/env.mjs';
import { getR2Config, isR2Configured, headObjectInR2, uploadObjectToR2 } from './lib/r2.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
loadDotEnv(ROOT);
const PUBLIC_P = path.join(ROOT, 'public', 'p');
const SITE = JSON.parse(fs.readFileSync(path.join(ROOT, 'site.config.json'), 'utf8'));
const PREFIX = String(SITE.media?.r2_prefix || 'p').replace(/^\/+|\/+$/g, '');

const MIME = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
};

function collectMediaFiles() {
  const entries = [];
  if (!fs.existsSync(PUBLIC_P)) return entries;

  for (const dirEntry of fs.readdirSync(PUBLIC_P, { withFileTypes: true })) {
    if (!dirEntry.isDirectory()) continue;
    const slug = dirEntry.name;
    const slugDir = path.join(PUBLIC_P, slug);

    // Slides inside images/
    const imagesDir = path.join(slugDir, 'images');
    if (fs.existsSync(imagesDir)) {
      for (const f of fs.readdirSync(imagesDir).sort()) {
        const full = path.join(imagesDir, f);
        if (!fs.statSync(full).isFile()) continue;
        const ext = path.extname(f).toLowerCase();
        if (!MIME[ext]) continue;
        entries.push({
          localPath: full,
          key: `${PREFIX}/${slug}/images/${f}`,
          contentType: MIME[ext],
          cacheControl: 'public, max-age=31536000, immutable',
          size: fs.statSync(full).size,
        });
      }
    }

    // Promo video clip
    for (const vidName of ['preview.mp4', 'preview.webm']) {
      const full = path.join(slugDir, vidName);
      if (fs.existsSync(full) && fs.statSync(full).isFile()) {
        const ext = path.extname(vidName).toLowerCase();
        entries.push({
          localPath: full,
          key: `${PREFIX}/${slug}/${vidName}`,
          contentType: MIME[ext],
          cacheControl: 'public, max-age=604800',
          size: fs.statSync(full).size,
        });
      }
    }
  }
  return entries;
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const dryRun = args.has('--dry-run');
  const force = args.has('--force');
  const cfg = getR2Config(process.env);
  const files = collectMediaFiles();

  if (files.length === 0) {
    console.log('[R2 Sync] No image or video files found under public/p/.');
    return;
  }

  const totalBytes = files.reduce((sum, f) => sum + f.size, 0);
  const totalMb = (totalBytes / (1024 * 1024)).toFixed(2);

  if (dryRun) {
    const base = cfg.publicBaseUrl || SITE.media?.r2_public_base_url || 'https://cdn.streammochi.com';
    console.log(`[R2 Sync] DRY RUN — ${files.length} files (${totalMb} MB) would sync to prefix "${PREFIX}/":`);
    for (const f of files.slice(0, 12)) {
      console.log(`  - ${f.key} (${f.contentType}, ${Math.round(f.size / 1024)} KB) -> ${base}/${f.key}`);
    }
    if (files.length > 12) {
      console.log(`  ... and ${files.length - 12} more files.`);
    }
    return;
  }

  if (!isR2Configured(cfg)) {
    console.error(
      '[R2 Sync] Missing required environment variables: R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_BUCKET, R2_PUBLIC_BASE_URL.',
    );
    process.exit(1);
  }

  let uploaded = 0;
  let skipped = 0;
  for (const item of files) {
    if (!force) {
      const existing = await headObjectInR2(cfg, { bucket: cfg.bucket, key: item.key });
      if (existing && existing.size === item.size) {
        skipped += 1;
        continue;
      }
    }
    const body = fs.readFileSync(item.localPath);
    await uploadObjectToR2(cfg, {
      bucket: cfg.bucket,
      key: item.key,
      body,
      contentType: item.contentType,
      cacheControl: item.cacheControl,
    });
    uploaded += 1;
    if (uploaded % 10 === 0 || uploaded === files.length) {
      console.log(`[R2 Sync] Uploaded ${uploaded} / ${files.length - skipped}...`);
    }
  }

  console.log(`[R2 Sync] Done! Uploaded ${uploaded} files, skipped ${skipped} unchanged (${totalMb} MB total).`);
  console.log(`[R2 Sync] Public base URL: ${cfg.publicBaseUrl}`);
  console.log('[R2 Sync] Set site.config.json -> media.r2_public_base_url (or STREAMMOCHI_MEDIA_BASE_URL) and run npm run build.');
}

main().catch((err) => {
  console.error('[R2 Sync] Error:', err.message);
  process.exit(1);
});
