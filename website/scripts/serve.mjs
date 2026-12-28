/**
 * StreamMochi v2.0 Local Server + Protected Publishing API + Signed Asset Delivery.
 *
 * Endpoints:
 *  - Static Jamstack site from /dist (including legacy /<pet>/ -> /p/<pet>/ redirects)
 *  - POST /api/publish-product
 *      Header: Authorization: Bearer <STREAMMOCHI_PUBLISH_TOKEN>
 *      Body: multipart/form-data
 *        - metadata (JSON string)
 *        - slides[] (1-10 JPEG/PNG/WebP files -> public/p/<slug>/images/<seo_filename>)
 *        - demo_html (optional HTML file -> public/p/<slug>/demo.html)
 *        - promo_video (optional MP4 file -> public/p/<slug>/preview.mp4)
 *        - buyer_zip (optional ZIP file -> private_assets/<slug>/bundle.zip, NEVER in /public or /dist)
 *  - GET /api/download/:slug?token=<exp>.<sig>
 *      Verifies HMAC-SHA256 expiring token using STREAMMOCHI_DOWNLOAD_SECRET
 *      and streams private_assets/<slug>/bundle.zip.
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import {
  buildSite,
  enrichCatalog,
  buildHomepage,
  buildCategoryPage,
  buildProductPage,
  buildSetupPage,
  buildDemoHtml,
  buildLicensePage,
  buildPrivacyPage,
  buildTermsPage,
  buildRefundsPage,
  buildContactPage,
  buildGoogleMerchantFeedXml,
  buildPinterestCatalogFeedXml,
  buildSitemapXml,
  buildImageSitemapXml,
  buildVideoSitemapXml,
  buildRobotsTxt,
  build404,
} from './build.mjs';
import { loadDotEnv } from './lib/env.mjs';
import { parseMultipart } from './lib/multipart.mjs';
import { resolveProductAddons, getTaxonomy } from './lib/addons.mjs';
import { autoEnrichMetadata } from './lib/autoClassify.mjs';
import {
  generatePublishKit,
  auditCatalogCompleteness,
  notifyIndexNow,
} from './lib/automation.mjs';
import {
  readImageDimensions,
  embedJpegXmp,
  isVpsMediaProcessingEnabled,
  generateWebpVariantsAsync,
  probeVideoAndPosterAsync,
} from './lib/mediaSeo.mjs';
import {
  autoEnrichIconPack,
  autoEnrichSingleIcon,
  generateIconPublishKit,
} from './lib/iconsAutoClassify.mjs';
import {
  enrichIconPacks,
  enrichSingleIcons,
  buildIconsHubPage,
  buildIconPackPage,
  buildIconSetupPage,
  buildSingleIconsListingPage,
  buildSingleIconPage,
  buildIconsSitemapXml,
  buildIconsImageSitemapXml,
  buildIconsVideoSitemapXml,
} from './lib/iconsRenderer.mjs';
import {
  connectDb,
  isDbConnected,
  listProductsFromDb,
  getProductFromDb,
  upsertProductInDb,
  deleteProductFromDb,
  listIconPacksFromDb,
  getIconPackFromDb,
  upsertIconPackInDb,
  deleteIconPackFromDb,
  listIconsFromDb,
  getIconFromDb,
  upsertIconInDb,
  deleteIconFromDb,
  rebuildIconRelations,
  Category,
  Tag,
  Product,
  RELATION_TYPES,
} from './lib/db.mjs';
import {
  rebuildAllRelations,
  getGraphStats,
  queryProductGraph,
  queryProductsByTag,
  upsertBidirectionalRelation,
  removeBidirectionalRelation,
} from './lib/relations.mjs';
import { handleAuthProfileAdmin, authorizeAdminOrBearer } from './lib/routes/authAdmin.mjs';
import { handleBillingRoutes } from './lib/routes/billing.mjs';
import { getDodoConfig, isDodoConfigured, createDodoProduct } from './lib/billing/dodo.mjs';
import {
  getR2Config,
  isR2Configured,
  isR2PrivateConfigured,
  uploadObjectToR2,
  createPresignedGetUrl,
} from './lib/r2.mjs';

const THIS_FILE = fileURLToPath(import.meta.url);
const DEFAULT_ROOT = path.resolve(path.dirname(THIS_FILE), '..');
const MAX_UPLOAD_BYTES = 100 * 1024 * 1024; // 100 MB cap
const SLUG_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const FILENAME_RE = /^[a-zA-Z0-9._-]+$/;
const IMAGE_EXTS = new Set(['.jpg', '.jpeg', '.png', '.webp']);

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.zip': 'application/zip',
};
const VIDEO_EXTS = new Set(['.mp4', '.webm']);

function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || !a || !b) return false;
  const da = crypto.createHash('sha256').update(a).digest();
  const db = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(da, db);
}

export function signDownloadToken(slug, expiresUnixSec, secret) {
  const payload = `${slug}:${expiresUnixSec}`;
  const sig = crypto.createHmac('sha256', secret).update(payload).digest('hex');
  return `${expiresUnixSec}.${sig}`;
}

function verifyDownloadToken(slug, token, secret) {
  if (!token || !secret) return false;
  const parts = String(token).split('.');
  if (parts.length !== 2) return false;
  const [expStr, sigHex] = parts;
  if (!/^\d{9,12}$/.test(expStr) || !/^[0-9a-f]{64}$/i.test(sigHex)) return false;
  const exp = Number(expStr);
  if (!Number.isFinite(exp) || exp < Math.floor(Date.now() / 1000)) return false;
  const expected = crypto.createHmac('sha256', secret).update(`${slug}:${exp}`).digest('hex');
  return safeEqual(sigHex.toLowerCase(), expected.toLowerCase());
}

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload, null, 2);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(body);
}

function readRequestBuffer(req, maxBytes) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    let aborted = false;

    req.on('data', (chunk) => {
      if (aborted) return;
      total += chunk.length;
      if (total > maxBytes) {
        aborted = true;
        const err = new Error(`Upload exceeds maximum allowed size (${Math.round(maxBytes / 1024 / 1024)} MB)`);
        err.statusCode = 413;
        reject(err);
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (!aborted) resolve(Buffer.concat(chunks));
    });
    req.on('error', (err) => {
      if (!aborted) reject(err);
    });
  });
}

function assertInsideDir(parentDir, targetPath) {
  const resolvedParent = path.resolve(parentDir);
  const resolvedTarget = path.resolve(targetPath);
  if (!resolvedTarget.startsWith(resolvedParent + path.sep)) {
    const err = new Error('Unsafe path rejected');
    err.statusCode = 400;
    throw err;
  }
  return resolvedTarget;
}

function sanitizeFilename(rawName, allowedExts, fieldLabel) {
  const base = path.basename(String(rawName || '').trim());
  if (!base || !FILENAME_RE.test(base) || base.includes('..')) {
    const err = new Error(`Invalid filename for ${fieldLabel}`);
    err.statusCode = 400;
    throw err;
  }
  const ext = path.extname(base).toLowerCase();
  if (allowedExts && !allowedExts.has(ext)) {
    const err = new Error(`Unsupported file extension "${ext}" for ${fieldLabel}`);
    err.statusCode = 400;
    throw err;
  }
  return base;
}

function serveStaticFile(req, res, filePath) {
  const stat = fs.statSync(filePath);
  const ext = path.extname(filePath).toLowerCase();
  const mime = MIME[ext] || 'application/octet-stream';
  const baseHeaders = {
    'Content-Type': mime,
    'X-Content-Type-Options': 'nosniff',
    'Accept-Ranges': 'bytes',
  };

  // Support HTTP byte ranges for smooth promo MP4/WebM video seeking
  const range = req.headers.range;
  if (range && (ext === '.mp4' || ext === '.webm')) {
    const match = range.match(/^bytes=(\d*)-(\d*)$/);
    if (match) {
      const start = match[1] ? Number(match[1]) : 0;
      const end = match[2] ? Math.min(Number(match[2]), stat.size - 1) : stat.size - 1;
      if (start >= 0 && start <= end && end < stat.size) {
        res.writeHead(206, {
          ...baseHeaders,
          'Content-Range': `bytes ${start}-${end}/${stat.size}`,
          'Content-Length': end - start + 1,
        });
        fs.createReadStream(filePath, { start, end }).pipe(res);
        return;
      }
    }
  }

  res.writeHead(200, { ...baseHeaders, 'Content-Length': stat.size });
  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  fs.createReadStream(filePath).pipe(res);
}

export function createStreamMochiServer({
  rootDir = DEFAULT_ROOT,
  publishToken = process.env.STREAMMOCHI_PUBLISH_TOKEN || '',
  downloadSecret = process.env.STREAMMOCHI_DOWNLOAD_SECRET || '',
  indexNowKey = process.env.INDEXNOW_KEY || '',
  r2Config = getR2Config(process.env),
  vpsMediaProcessing,
  cfImageTransforms,
  dodoConfig = getDodoConfig(process.env),
  fetchImpl = fetch,
  siteBaseUrl = '',
  useDb = false,
  dataStore = null,
  iconDataStore = null,
  singleIconDataStore = null,
  logger = console,
} = {}) {
  const distDir = path.resolve(rootDir, 'dist');
  const catalogDir = path.resolve(rootDir, 'catalog');
  const iconCatalogDir = path.resolve(rootDir, 'icon_catalog');
  const singleIconCatalogDir = path.resolve(rootDir, 'single_icons_catalog');
  const publicDir = path.resolve(rootDir, 'public');
  const assetsDir = path.resolve(rootDir, 'assets');
  const privateDir = path.resolve(rootDir, 'private_assets');
  const siteConfigPath = path.resolve(rootDir, 'site.config.json');
  const useR2Public = isR2Configured(r2Config);
  const useR2Private = isR2PrivateConfigured(r2Config);
  const vpsMediaEnabled =
    typeof vpsMediaProcessing === 'boolean'
      ? vpsMediaProcessing
      : isVpsMediaProcessingEnabled(process.env, { useR2Public });
  const cfTransformsEnabled =
    typeof cfImageTransforms === 'boolean'
      ? cfImageTransforms
      : process.env.CF_IMAGE_TRANSFORMS === '1';
  let publishQueue = Promise.resolve();
  const runPublishSerial = (fn) => {
    const run = publishQueue.then(fn, fn);
    publishQueue = run.catch(() => {});
    return run;
  };

  // Unified data store: injected test mock -> MongoDB (Mongoose) -> local catalog/*.json fallback
  const dbActive = () => Boolean(dataStore || (useDb && isDbConnected()));
  const store = dataStore || {
    list: async (filter) =>
      useDb && isDbConnected()
        ? listProductsFromDb(filter)
        : (fs.existsSync(catalogDir)
            ? fs
                .readdirSync(catalogDir)
                .filter((f) => f.endsWith('.json'))
                .sort()
                .map((f) => JSON.parse(fs.readFileSync(path.join(catalogDir, f), 'utf8')))
            : []
          ).filter((p) => !filter?.category || p.category === filter.category),
    get: async (slug) => {
      if (useDb && isDbConnected()) return getProductFromDb(slug);
      const p = path.join(catalogDir, `${slug}.json`);
      return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : null;
    },
    upsert: async (record) => {
      if (useDb && isDbConnected()) return upsertProductInDb(record);
      const p = assertInsideDir(catalogDir, path.join(catalogDir, `${record.slug}.json`));
      fs.mkdirSync(catalogDir, { recursive: true });
      fs.writeFileSync(p, JSON.stringify(record, null, 2) + '\n', 'utf8');
      return record;
    },
    remove: async (slug) => {
      if (useDb && isDbConnected()) return deleteProductFromDb(slug);
      const p = assertInsideDir(catalogDir, path.join(catalogDir, `${slug}.json`));
      if (!fs.existsSync(p)) return false;
      fs.unlinkSync(p);
      return true;
    },
  };

  // Short-lived in-memory catalog cache busted instantly on every write/update/delete
  let cachedCatalog = null;
  let cacheExpiresAt = 0;
  const invalidateCache = () => {
    cachedCatalog = null;
    cacheExpiresAt = 0;
  };
  const getAllRaw = async () => {
    if (!dbActive()) return store.list({});
    if (cachedCatalog && Date.now() < cacheExpiresAt) return cachedCatalog;
    const rows = await store.list({});
    cachedCatalog = rows;
    cacheExpiresAt = Date.now() + 30_000;
    return rows;
  };

  // Dedicated Icon Packs store (`icon_packs` Mongo collection OR local `icon_catalog/*.json`)
  const iconDbActive = () => Boolean(iconDataStore || (useDb && isDbConnected()));
  const iconStore = iconDataStore || {
    list: async (filter) =>
      useDb && isDbConnected()
        ? listIconPacksFromDb(filter)
        : (fs.existsSync(iconCatalogDir)
            ? fs
                .readdirSync(iconCatalogDir)
                .filter((f) => f.endsWith('.json'))
                .sort()
                .map((f) => JSON.parse(fs.readFileSync(path.join(iconCatalogDir, f), 'utf8')))
            : []
          ).filter((p) => !filter?.style || (p.styles || []).includes(filter.style)),
    get: async (slug) => {
      if (useDb && isDbConnected()) return getIconPackFromDb(slug);
      const p = path.join(iconCatalogDir, `${slug}.json`);
      return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : null;
    },
    upsert: async (record) => {
      if (useDb && isDbConnected()) return upsertIconPackInDb(record);
      const p = assertInsideDir(iconCatalogDir, path.join(iconCatalogDir, `${record.slug}.json`));
      fs.mkdirSync(iconCatalogDir, { recursive: true });
      fs.writeFileSync(p, JSON.stringify(record, null, 2) + '\n', 'utf8');
      return record;
    },
    remove: async (slug) => {
      if (useDb && isDbConnected()) return deleteIconPackFromDb(slug);
      const p = assertInsideDir(iconCatalogDir, path.join(iconCatalogDir, `${slug}.json`));
      if (!fs.existsSync(p)) return false;
      fs.unlinkSync(p);
      return true;
    },
  };
  let cachedIcons = null;
  let iconsCacheExpiresAt = 0;
  const invalidateIconsCache = () => {
    cachedIcons = null;
    iconsCacheExpiresAt = 0;
  };
  const getAllIconsRaw = async () => {
    if (!iconDbActive()) return iconStore.list({});
    if (cachedIcons && Date.now() < iconsCacheExpiresAt) return cachedIcons;
    const rows = await iconStore.list({});
    cachedIcons = rows;
    iconsCacheExpiresAt = Date.now() + 30_000;
    return rows;
  };

  // Dedicated Single Icons store (`icons` Mongo collection OR local `single_icons_catalog/*.json`)
  const singleIconDbActive = () => Boolean(singleIconDataStore || (useDb && isDbConnected()));
  const singleIconStore = singleIconDataStore || {
    list: async (filter) =>
      useDb && isDbConnected()
        ? listIconsFromDb(filter)
        : (fs.existsSync(singleIconCatalogDir)
            ? fs.readdirSync(singleIconCatalogDir).filter((f) => f.endsWith('.json')).sort().map((f) => JSON.parse(fs.readFileSync(path.join(singleIconCatalogDir, f), 'utf8')))
            : []
          ).filter((ic) =>
            (!filter?.category || ic.category === filter.category) &&
            (!filter?.style || (ic.styles || []).includes(filter.style)) &&
            (!filter?.packSlug || ic.pack_slug === filter.packSlug),
          ),
    get: async (slug) => {
      if (useDb && isDbConnected()) return getIconFromDb(slug);
      const p = path.join(singleIconCatalogDir, `${slug}.json`);
      return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : null;
    },
    upsert: async (record) => {
      if (useDb && isDbConnected()) return upsertIconInDb(record);
      const p = assertInsideDir(singleIconCatalogDir, path.join(singleIconCatalogDir, `${record.slug}.json`));
      fs.mkdirSync(singleIconCatalogDir, { recursive: true });
      fs.writeFileSync(p, JSON.stringify(record, null, 2) + '\n', 'utf8');
      return record;
    },
    remove: async (slug) => {
      if (useDb && isDbConnected()) return deleteIconFromDb(slug);
      const p = assertInsideDir(singleIconCatalogDir, path.join(singleIconCatalogDir, `${slug}.json`));
      if (!fs.existsSync(p)) return false;
      fs.unlinkSync(p);
      return true;
    },
  };
  let cachedSingleIcons = null;
  let singleIconsCacheExpiresAt = 0;
  const invalidateSingleIconsCache = () => {
    cachedSingleIcons = null;
    singleIconsCacheExpiresAt = 0;
  };
  const getAllSingleIconsRaw = async () => {
    if (!singleIconDbActive()) return singleIconStore.list({});
    if (cachedSingleIcons && Date.now() < singleIconsCacheExpiresAt) return cachedSingleIcons;
    const rows = await singleIconStore.list({});
    cachedSingleIcons = rows;
    singleIconsCacheExpiresAt = Date.now() + 30_000;
    return rows;
  };

  const getSite = () => JSON.parse(fs.readFileSync(siteConfigPath, 'utf8'));
  const getMediaBase = (site) =>
    String(
      (useR2Public ? r2Config.publicBaseUrl : '') ||
        process.env.STREAMMOCHI_MEDIA_BASE_URL ||
        site.media?.r2_public_base_url ||
        '',
    )
      .trim()
      .replace(/\/+$/, '');

  const sendHtml = (res, status, html) => {
    const body = Buffer.from(html, 'utf8');
    res.writeHead(status, {
      'Content-Type': 'text/html; charset=utf-8',
      'Content-Length': body.length,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': dbActive() ? 'no-cache' : 'public, max-age=60',
    });
    res.end(body);
  };

  const sendText = (res, status, text, contentType) => {
    const body = Buffer.from(text, 'utf8');
    res.writeHead(status, {
      'Content-Type': contentType,
      'Content-Length': body.length,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': dbActive() ? 'no-cache' : 'public, max-age=300',
    });
    res.end(body);
  };

  const missingR2Vars = () => {
    const missing = [];
    if (!r2Config.endpoint) missing.push('R2_ACCOUNT_ID');
    if (!r2Config.accessKeyId) missing.push('R2_ACCESS_KEY_ID');
    if (!r2Config.secretAccessKey) missing.push('R2_SECRET_ACCESS_KEY');
    if (!r2Config.bucket) missing.push('R2_BUCKET');
    if (!r2Config.publicBaseUrl) missing.push('R2_PUBLIC_BASE_URL');
    return missing;
  };

  const formatPublicProduct = (raw, site, domain) => {
    const r2Prefix = String(site.media?.r2_prefix || 'p').replace(/^\/+|\/+$/g, '');
    const defaultMediaBase = String(
      raw.media_base_url || process.env.STREAMMOCHI_MEDIA_BASE_URL || site.media?.r2_public_base_url || '',
    )
      .trim()
      .replace(/\/+$/, '');
    const slides = (Array.isArray(raw.slides) ? raw.slides : [])
      .map((s, idx) => {
        const fname = path.basename(String(s.seo_filename || `slide-${idx + 1}.jpg`));
        const url =
          s.url ||
          (defaultMediaBase
            ? `${defaultMediaBase}/${r2Prefix}/${raw.slug}/images/${fname}`
            : `${domain}/p/${raw.slug}/images/${fname}`);
        return {
          rank: Number(s.rank || idx + 1),
          seo_filename: fname,
          pin_title: String(s.pin_title || `${raw.name} — Slide ${idx + 1}`),
          alt_text: String(s.alt_text || `${raw.name} — ${raw.subtitle || ''}`),
          url,
        };
      })
      .sort((a, b) => a.rank - b.rank);

    const localDemo = fs.existsSync(path.join(publicDir, 'p', raw.slug, 'demo.html'));
    const hasDemo = localDemo || raw.demo_available !== false;
    const localVideo = fs.existsSync(path.join(publicDir, 'p', raw.slug, 'preview.mp4'))
      ? `${defaultMediaBase ? `${defaultMediaBase}/${r2Prefix}/${raw.slug}/preview.mp4` : `${domain}/p/${raw.slug}/preview.mp4`}`
      : '';
    const videoUrl = raw.promo_video_url || localVideo || null;

    return {
      slug: raw.slug,
      category: raw.category,
      name: raw.name,
      subtitle: raw.subtitle || '',
      price_usd: Number(raw.price_usd ?? 0),
      price_inr: raw.price_inr != null ? Number(raw.price_inr) : null,
      media_storage: defaultMediaBase ? 'r2' : 'local',
      media_base_url: defaultMediaBase || null,
      product_url: `${domain}/p/${raw.slug}/`,
      setup_url: `${domain}/p/${raw.slug}/setup`,
      demo_url: hasDemo ? `${domain}/p/${raw.slug}/demo.html` : null,
      video_url: videoUrl,
      image_urls: slides.map((s) => s.url),
      streamelements_share_url: raw.streamelements_share_url || '',
      drive_zip_url: raw.drive_zip_url || '',
      dodo_product_id: raw.dodo_product_id || '',
      dodo_addon_product_id: raw.dodo_addon_product_id || '',
      compatibility: raw.compatibility || site.compatibility || [],
      slides,
      taxonomy: getTaxonomy(raw),
      addons_config: raw.addons_config || { mode: 'hybrid', manual_addons: [], hidden_addons: [] },
      seo: raw.seo || {},
    };
  };

  const server = http.createServer(async (req, res) => {
    const rawUrl = req.url || '/';
    const parsedUrl = new URL(rawUrl, 'http://localhost');
    let pathname;
    try {
      pathname = decodeURIComponent(parsedUrl.pathname);
    } catch {
      res.writeHead(400);
      res.end('Bad Request');
      return;
    }

    // ---- Auth, User Profile, Roles, Admin Settings & Audit API ----
    const handledAuth = await handleAuthProfileAdmin(req, res, parsedUrl, pathname, {
      dbReady: useDb && isDbConnected(),
      publishToken,
      siteBaseUrl,
    });
    if (handledAuth) return;

    // ---- Dodo Payments Billing, Webhooks, Portal & Verified Downloads ----
    const handledBilling = await handleBillingRoutes(req, res, parsedUrl, pathname, {
      dbReady: useDb && isDbConnected(),
      publishToken,
      downloadSecret,
      siteBaseUrl,
      getAllRaw,
      getSite,
      invalidateCache,
      signDownloadToken,
      dodoConfig,
      fetchImpl,
    });
    if (handledBilling) return;

    // ---- Health Endpoint ----
    if (pathname === '/api/health') {
      const count = (await getAllRaw()).length;
      const iconCount = (await getAllIconsRaw()).length;
      const site = getSite();
      const cfActive = cfTransformsEnabled || Boolean(site.media?.cf_image_transforms);
      sendJson(res, 200, {
        status: 'ok',
        database: dbActive() ? 'mongodb' : 'local-json',
        media: useR2Public ? 'r2' : 'local',
        media_processing: cfActive
          ? 'r2-cf-transforms'
          : vpsMediaEnabled
            ? 'vps-guarded'
            : useR2Public
              ? 'r2-direct'
              : 'none',
        product_count: count,
        icon_pack_count: iconCount,
        single_icon_count: (await getAllSingleIconsRaw()).length,
      });
      return;
    }

    // ---- Single Icons APIs (`GET /api/icons/items`, `GET /api/icons/items/:slug`, `POST /api/publish-icon`, `DELETE /api/admin/icons/items/:slug`) ----
    if (pathname === '/api/icons/items' && req.method === 'GET') {
      const site = getSite();
      const domain = (siteBaseUrl || site.domain).replace(/\/$/, '');
      const catFilter = String(parsedUrl.searchParams.get('category') || '').trim().toLowerCase();
      const styleFilter = String(parsedUrl.searchParams.get('style') || '').trim().toLowerCase();
      const packFilter = String(parsedUrl.searchParams.get('pack') || '').trim();
      const list = enrichSingleIcons(await getAllSingleIconsRaw(), site, {
        domain,
        mediaBaseUrl: getMediaBase(site),
        r2Prefix: String(site.media?.r2_prefix || 'p').replace(/^\/+|\/+$/g, ''),
      }).filter((ic) =>
        (!catFilter || ic.category === catFilter) &&
        (!styleFilter || (ic.styles || []).includes(styleFilter)) &&
        (!packFilter || ic.pack_slug === packFilter),
      );
      sendJson(res, 200, {
        count: list.length,
        icons: list.map((ic) => ({
          slug: ic.slug,
          name: ic.name,
          category: ic.category,
          styles: ic.styles,
          pack_slug: ic.pack_slug || null,
          preview_url: ic.absoluteUrl,
          icon_url: `${domain}/icons/icon/${ic.slug}/`,
          is_free: ic.is_free,
        })),
      });
      return;
    }

    const singleIconGetMatch = pathname.match(/^\/api\/icons\/items\/([a-z0-9][a-z0-9_-]{0,80})$/);
    if (singleIconGetMatch && req.method === 'GET') {
      const raw = await singleIconStore.get(singleIconGetMatch[1]);
      if (!raw) { sendJson(res, 404, { error: 'Icon not found' }); return; }
      const site = getSite();
      const domain = (siteBaseUrl || site.domain).replace(/\/$/, '');
      const [ic] = enrichSingleIcons([raw], site, { domain, mediaBaseUrl: getMediaBase(site), r2Prefix: String(site.media?.r2_prefix || 'p').replace(/^\/+|\/+$/g, '') });
      sendJson(res, 200, { ...ic, icon_url: `${domain}/icons/icon/${ic.slug}/` });
      return;
    }

    const adminDelSingleIconMatch = pathname.match(/^\/api\/admin\/icons\/items\/([a-z0-9][a-z0-9_-]{0,80})$/);
    if (adminDelSingleIconMatch) {
      if (req.method !== 'DELETE') { res.setHeader('Allow', 'DELETE'); sendJson(res, 405, { error: 'Method Not Allowed' }); return; }
      const auth = await authorizeAdminOrBearer(req, { publishToken, permission: 'catalog:write', dbReady: useDb && isDbConnected() });
      if (!auth.ok) { sendJson(res, auth.status, { error: auth.error }); return; }
      const del = await singleIconStore.remove(adminDelSingleIconMatch[1]);
      if (!del) { sendJson(res, 404, { error: 'Icon not found' }); return; }
      invalidateSingleIconsCache();
      invalidateIconsCache();
      if (!dbActive()) buildSite({ rootDir, domain: (siteBaseUrl || getSite().domain).replace(/\/$/, ''), logger });
      sendJson(res, 200, { status: 'deleted', slug: adminDelSingleIconMatch[1] });
      return;
    }

    if (pathname === '/api/publish-icon') {
      if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); sendJson(res, 405, { error: 'Method Not Allowed' }); return; }
      const auth = await authorizeAdminOrBearer(req, { publishToken, permission: 'catalog:write', dbReady: useDb && isDbConnected() });
      if (!auth.ok) { sendJson(res, auth.status, { error: auth.error }); return; }
      try {
        const bodyBuf = await readRequestBuffer(req, MAX_UPLOAD_BYTES);
        const { fields, files } = parseMultipart(bodyBuf, req.headers['content-type'] || '');
        const rawMeta = fields.metadata?.[0];
        if (!rawMeta) { sendJson(res, 400, { error: 'Missing required "metadata" JSON field' }); return; }
        let meta;
        try { meta = JSON.parse(rawMeta); } catch { sendJson(res, 400, { error: '"metadata" field is not valid JSON' }); return; }
        if (!meta.name || typeof meta.name !== 'string') { sendJson(res, 400, { error: 'Missing required "name" string in metadata' }); return; }
        const site = getSite();
        const domain = (siteBaseUrl || site.domain).replace(/\/$/, '');
        const r2Prefix = String(site.media?.r2_prefix || 'p').replace(/^\/+|\/+$/g, '');
        const parentPack = meta.pack_slug ? await iconStore.get(String(meta.pack_slug)) : null;
        const existing = meta.slug ? await singleIconStore.get(String(meta.slug)) : null;
        const enriched = autoEnrichSingleIcon(meta, { site, parentPack, existing });
        const iSlug = enriched.slug;
        meta = enriched.meta;

        const imgUpload = files.find((f) => f.fieldName === 'icon_image' || f.fieldName === 'image');
        let previewUrl = meta.preview_url || existing?.preview_url || '';
        let seoFilename = meta.seo_filename || existing?.seo_filename || `${iSlug}.png`;
        let width = Number(meta.width || existing?.width || 256);
        let height = Number(meta.height || existing?.height || 256);
        let xmpEmbedded = Boolean(existing?.xmp_embedded);
        if (imgUpload) {
          const ext = path.extname(sanitizeFilename(imgUpload.filename, IMAGE_EXTS, 'icon_image')).toLowerCase();
          seoFilename = `${iSlug}${ext}`;
          const dims = readImageDimensions(imgUpload.data) || { width: 256, height: 256 };
          width = dims.width; height = dims.height;
          const xmp = embedJpegXmp(imgUpload.data, { title: meta.seo?.title || meta.name, description: meta.alt_text, creator: site.brand_name || 'Streamochi', licenseUrl: `${domain}/license/`, keywords: meta.tags || [] });
          xmpEmbedded = xmp.embedded;
          if (useR2Public) {
            const k = `${r2Prefix}/icons/single/${iSlug}/${seoFilename}`;
            await uploadObjectToR2(r2Config, { bucket: r2Config.bucket, key: k, body: xmp.buffer, contentType: MIME[ext] || 'image/png', cacheControl: 'public, max-age=31536000, immutable' });
            previewUrl = `${r2Config.publicBaseUrl}/${k}`;
          } else {
            const dir = assertInsideDir(path.join(publicDir, 'icons', 'single'), path.join(publicDir, 'icons', 'single', iSlug));
            fs.mkdirSync(dir, { recursive: true });
            fs.writeFileSync(assertInsideDir(dir, path.join(dir, seoFilename)), xmp.buffer);
            previewUrl = `/icons/single/${iSlug}/${seoFilename}`;
          }
        }
        const saved = await singleIconStore.upsert({
          ...(existing || {}),
          ...meta,
          seo_filename: seoFilename,
          preview_url: previewUrl,
          width,
          height,
          xmp_embedded: xmpEmbedded,
        });
        if (useDb && isDbConnected()) await rebuildIconRelations();
        invalidateSingleIconsCache();
        invalidateIconsCache();
        if (!dbActive()) buildSite({ rootDir, domain, logger });
        sendJson(res, 200, {
          status: 'published',
          slug: iSlug,
          category: saved.category,
          icon_url: `${domain}/icons/icon/${iSlug}/`,
          browse_url: `${domain}/icons/browse/`,
          preview_url: previewUrl ? (/^https?:/i.test(previewUrl) ? previewUrl : `${domain}${previewUrl}`) : null,
        });
      } catch (err) {
        sendJson(res, err.statusCode || 400, { error: err.message || 'Single icon publish failed' });
      }
      return;
    }

    // ---- Icon Packs APIs (`GET /api/icons`, `GET /api/icons/:slug`, `GET /api/icons/:slug/kit`, `DELETE /api/admin/icons/:slug`, `POST /api/publish-icon-pack`) ----
    if (pathname === '/api/icons' && req.method === 'GET') {
      const site = getSite();
      const domain = (siteBaseUrl || site.domain).replace(/\/$/, '');
      const styleFilter = String(parsedUrl.searchParams.get('style') || '').trim().toLowerCase();
      const list = enrichIconPacks(await getAllIconsRaw(), site, {
        domain,
        mediaBaseUrl: getMediaBase(site),
        r2Prefix: String(site.media?.r2_prefix || 'p').replace(/^\/+|\/+$/g, ''),
      }).filter((p) => !styleFilter || (p.styles || []).includes(styleFilter));
      sendJson(res, 200, {
        count: list.length,
        icon_packs: list.map((p) => ({
          slug: p.slug,
          name: p.name,
          subtitle: p.subtitle,
          price_usd: p.price_usd,
          price_inr: p.price_inr,
          is_free: p.is_free,
          icon_count: p.icon_count,
          styles: p.styles,
          play_store_url: p.play_store_url || null,
          etsy_url: p.etsy_url || null,
          dodo_product_id: p.dodo_product_id || null,
          icons_url: `${domain}/icons/${p.slug}/`,
          setup_url: `${domain}/icons/${p.slug}/setup/`,
          image_urls: p.slides.map((s) => s.absoluteUrl),
          preview_urls: p.icon_previews.map((x) => x.absoluteUrl),
          video_url: p.videoUrl || null,
        })),
      });
      return;
    }

    const iconKitMatch = pathname.match(/^\/api\/icons\/([a-z0-9][a-z0-9_-]{0,63})\/kit$/);
    if (iconKitMatch && req.method === 'GET') {
      const auth = await authorizeAdminOrBearer(req, { publishToken, permission: 'catalog:read', dbReady: useDb && isDbConnected() });
      if (!auth.ok) { sendJson(res, auth.status, { error: auth.error }); return; }
      const raw = await iconStore.get(iconKitMatch[1]);
      if (!raw) { sendJson(res, 404, { error: 'Icon pack not found' }); return; }
      const site = getSite();
      const domain = (siteBaseUrl || site.domain).replace(/\/$/, '');
      sendJson(res, 200, generateIconPublishKit(raw, site, domain));
      return;
    }

    const iconOneMatch = pathname.match(/^\/api\/icons\/([a-z0-9][a-z0-9_-]{0,63})$/);
    if (iconOneMatch && req.method === 'GET') {
      const raw = await iconStore.get(iconOneMatch[1]);
      if (!raw) { sendJson(res, 404, { error: 'Icon pack not found' }); return; }
      const site = getSite();
      const domain = (siteBaseUrl || site.domain).replace(/\/$/, '');
      const [enriched] = enrichIconPacks([raw], site, {
        domain,
        mediaBaseUrl: getMediaBase(site),
        r2Prefix: String(site.media?.r2_prefix || 'p').replace(/^\/+|\/+$/g, ''),
      });
      sendJson(res, 200, {
        ...enriched,
        icons_url: `${domain}/icons/${enriched.slug}/`,
        setup_url: `${domain}/icons/${enriched.slug}/setup/`,
      });
      return;
    }

    const adminDelIconMatch = pathname.match(/^\/api\/admin\/icons\/([a-z0-9][a-z0-9_-]{0,63})$/);
    if (adminDelIconMatch) {
      if (req.method !== 'DELETE') { res.setHeader('Allow', 'DELETE'); sendJson(res, 405, { error: 'Method Not Allowed' }); return; }
      const auth = await authorizeAdminOrBearer(req, { publishToken, permission: 'catalog:write', dbReady: useDb && isDbConnected() });
      if (!auth.ok) { sendJson(res, auth.status, { error: auth.error }); return; }
      const del = await iconStore.remove(adminDelIconMatch[1]);
      if (!del) { sendJson(res, 404, { error: 'Icon pack not found' }); return; }
      invalidateIconsCache();
      if (!dbActive()) {
        const site = getSite();
        buildSite({ rootDir, domain: (siteBaseUrl || site.domain).replace(/\/$/, ''), logger });
      }
      sendJson(res, 200, { status: 'deleted', slug: adminDelIconMatch[1] });
      return;
    }

    if (pathname === '/api/publish-icon-pack') {
      if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); sendJson(res, 405, { error: 'Method Not Allowed' }); return; }
      const auth = await authorizeAdminOrBearer(req, { publishToken, permission: 'catalog:write', dbReady: useDb && isDbConnected() });
      if (!auth.ok) { sendJson(res, auth.status, { error: auth.error }); return; }
      try {
        const bodyBuf = await readRequestBuffer(req, MAX_UPLOAD_BYTES);
        const { fields, files } = parseMultipart(bodyBuf, req.headers['content-type'] || '');
        const rawMeta = fields.metadata?.[0];
        if (!rawMeta) { sendJson(res, 400, { error: 'Missing required "metadata" JSON field' }); return; }
        let meta;
        try { meta = JSON.parse(rawMeta); } catch { sendJson(res, 400, { error: '"metadata" field is not valid JSON' }); return; }
        if (!meta.name || typeof meta.name !== 'string') { sendJson(res, 400, { error: 'Missing required "name" string in metadata' }); return; }
        const priceUsd = Number(meta.price_usd ?? 0);
        if (!Number.isFinite(priceUsd) || priceUsd < 0) { sendJson(res, 400, { error: '"price_usd" must be a non-negative number' }); return; }
        if (meta.slug != null && String(meta.slug).trim() !== '' && !SLUG_RE.test(String(meta.slug).trim())) {
          sendJson(res, 400, { error: 'Invalid "slug"' }); return;
        }
        const site = getSite();
        const domain = (siteBaseUrl || site.domain).replace(/\/$/, '');
        const slideUploads = files.filter((f) => /^slides(\[\d*\])?$/.test(f.fieldName));
        const previewUploads = files.filter((f) => /^icon_previews(\[\d*\])?$/.test(f.fieldName));
        const videoUpload = files.find((f) => f.fieldName === 'promo_video' || f.fieldName === 'promo_video_1');
        const videoPosterUpload = files.find((f) => f.fieldName === 'promo_video_poster' || f.fieldName === 'promo_video_1_poster');
        const videoUpload2 = files.find((f) => f.fieldName === 'promo_video_2');
        const videoPosterUpload2 = files.find((f) => f.fieldName === 'promo_video_2_poster');
        const zipUpload = files.find((f) => f.fieldName === 'buyer_zip');
        if (slideUploads.length > 10) { sendJson(res, 400, { error: 'Maximum 10 slide files allowed' }); return; }
        if (previewUploads.length > 24) { sendJson(res, 400, { error: 'Maximum 24 icon_previews files allowed' }); return; }

        const lookupSlug = String(meta.slug || '').trim();
        const existing = lookupSlug ? await iconStore.get(lookupSlug) : null;
        const enriched = autoEnrichIconPack(meta, { site, existing, slideUploadCount: slideUploads.length });
        meta = enriched.meta;
        const slug = enriched.slug;
        const autoFields = enriched.autoFields;
        if (!SLUG_RE.test(slug)) { sendJson(res, 400, { error: 'Invalid "slug"' }); return; }
        const existingFinal = existing || (await iconStore.get(slug));
        const r2Prefix = String(site.media?.r2_prefix || 'p').replace(/^\/+|\/+$/g, '');
        const iconPubDir = assertInsideDir(path.join(publicDir, 'icons'), path.join(publicDir, 'icons', slug));
        const imgDir = assertInsideDir(iconPubDir, path.join(iconPubDir, 'images'));
        const prevDir = assertInsideDir(iconPubDir, path.join(iconPubDir, 'previews'));
        if (!useR2Public) {
          fs.mkdirSync(imgDir, { recursive: true });
          if (previewUploads.length > 0) fs.mkdirSync(prevDir, { recursive: true });
        }

        // Save showcase slides (real dims + pure-Node XMP embed on JPEGs + R2/local)
        const metaSlides = Array.isArray(meta.slides) ? meta.slides.slice(0, 10) : (existingFinal?.slides || []);
        const finalSlides = metaSlides.map((s) => ({ ...s }));
        for (let i = 0; i < slideUploads.length; i += 1) {
          const upload = slideUploads[i];
          const uploadExt = path.extname(sanitizeFilename(upload.filename, IMAGE_EXTS, `slides[${i}]`)).toLowerCase();
          let slideMeta = i < finalSlides.length ? finalSlides[i] : null;
          let seoFilename;
          if (slideMeta?.seo_filename) {
            let candidate = slideMeta.seo_filename;
            if (autoFields.includes('slides') && path.extname(candidate).toLowerCase() !== uploadExt) {
              candidate = candidate.replace(/\.[^.]+$/, '') + uploadExt;
            }
            seoFilename = sanitizeFilename(candidate, IMAGE_EXTS, `slides[${i}]`);
          } else {
            seoFilename = `${slug}-slide-${String(i + 1).padStart(2, '0')}${uploadExt}`;
            slideMeta = { rank: i + 1, seo_filename: seoFilename, pin_title: `${meta.name} — Slide ${i + 1}`, alt_text: `${meta.name} icon pack slide ${i + 1}` };
          }
          const dims = readImageDimensions(upload.data) || { width: 2000, height: 2000 };
          const xmp = embedJpegXmp(upload.data, {
            title: slideMeta.pin_title || `${meta.name} — Slide ${i + 1}`,
            description: slideMeta.alt_text || meta.seo?.meta_description || '',
            creator: site.brand_name || 'Streamochi',
            licenseUrl: `${domain}/license/`,
            keywords: meta.tags || [],
          });
          if (useR2Public) {
            const objKey = `${r2Prefix}/icons/${slug}/images/${seoFilename}`;
            await uploadObjectToR2(r2Config, { bucket: r2Config.bucket, key: objKey, body: xmp.buffer, contentType: MIME[uploadExt] || 'image/jpeg', cacheControl: 'public, max-age=31536000, immutable' });
            finalSlides[i] = { ...slideMeta, seo_filename: seoFilename, url: `${r2Config.publicBaseUrl}/${objKey}`, width: dims.width, height: dims.height, xmp_embedded: xmp.embedded };
          } else {
            fs.writeFileSync(assertInsideDir(imgDir, path.join(imgDir, seoFilename)), xmp.buffer);
            finalSlides[i] = { ...slideMeta, seo_filename: seoFilename, width: dims.width, height: dims.height, xmp_embedded: xmp.embedded };
          }
        }

        // Save icon preview thumbnails (low-res samples for live light/dark wallpaper preview wall)
        const finalPreviews = Array.isArray(meta.icon_previews) && meta.icon_previews.length > 0
          ? meta.icon_previews.map((p) => ({ ...p }))
          : Array.isArray(existingFinal?.icon_previews) ? existingFinal.icon_previews.map((p) => ({ ...p })) : [];
        for (let i = 0; i < previewUploads.length; i += 1) {
          const upload = previewUploads[i];
          const cleanName = sanitizeFilename(upload.filename, IMAGE_EXTS, `icon_previews[${i}]`);
          const ext = path.extname(cleanName).toLowerCase();
          const baseLabel = path.basename(cleanName, ext).replace(/[-_]+/g, ' ').replace(/\b\w/g, (m) => m.toUpperCase());
          const dims = readImageDimensions(upload.data) || { width: 256, height: 256 };
          const xmp = embedJpegXmp(upload.data, { title: `${meta.name} — ${baseLabel} Icon`, creator: site.brand_name || 'Streamochi', licenseUrl: `${domain}/license/`, keywords: meta.tags || [] });
          if (useR2Public) {
            const pKey = `${r2Prefix}/icons/${slug}/previews/${cleanName}`;
            await uploadObjectToR2(r2Config, { bucket: r2Config.bucket, key: pKey, body: xmp.buffer, contentType: MIME[ext] || 'image/png', cacheControl: 'public, max-age=31536000, immutable' });
            finalPreviews[i] = { name: finalPreviews[i]?.name || baseLabel, filename: cleanName, url: `${r2Config.publicBaseUrl}/${pKey}`, width: dims.width, height: dims.height, xmp_embedded: xmp.embedded };
          } else {
            fs.writeFileSync(assertInsideDir(prevDir, path.join(prevDir, cleanName)), xmp.buffer);
            finalPreviews[i] = { name: finalPreviews[i]?.name || baseLabel, filename: cleanName, width: dims.width, height: dims.height, xmp_embedded: xmp.embedded };
          }
          // Pre-compute deterministic slug so every preview tile links cleanly to /icons/icon/<slug>/
          const singleEnriched = autoEnrichSingleIcon(
            { name: finalPreviews[i].name, pack_slug: slug, pack_name: meta.name, styles: meta.styles },
            { site, parentPack: meta },
          );
          finalPreviews[i].slug = singleEnriched.slug;
          finalPreviews[i].category = singleEnriched.meta.category;
        }

        // Save optional videos & pre-built posters (pos 2 & pos 5)
        let promoVideoUrl = (typeof meta.promo_video_url === 'string' && meta.promo_video_url.trim()) || existingFinal?.promo_video_url || '';
        let promoVideoPoster = (typeof meta.promo_video_poster === 'string' && meta.promo_video_poster.trim()) || existingFinal?.promo_video_poster || '';
        let promoVideoDurationMs = Number(meta.promo_video_duration_ms || existingFinal?.promo_video_duration_ms || 15000);
        const videosList = Array.isArray(meta.videos) ? [...meta.videos] : (Array.isArray(existingFinal?.videos) ? [...existingFinal.videos] : []);
        const saveIconVideo = async (vUpload, pUpload, fnameBase) => {
          const vExt = path.extname(sanitizeFilename(vUpload.filename, VIDEO_EXTS, fnameBase)).toLowerCase();
          const vName = `${fnameBase}${vExt}`;
          let vUrl = `/icons/${slug}/${vName}`;
          let pUrl = '';
          if (useR2Public) {
            const vKey = `${r2Prefix}/icons/${slug}/${vName}`;
            await uploadObjectToR2(r2Config, { bucket: r2Config.bucket, key: vKey, body: vUpload.data, contentType: MIME[vExt] || 'video/mp4', cacheControl: 'public, max-age=604800' });
            vUrl = `${r2Config.publicBaseUrl}/${vKey}`;
          } else {
            fs.mkdirSync(iconPubDir, { recursive: true });
            fs.writeFileSync(assertInsideDir(iconPubDir, path.join(iconPubDir, vName)), vUpload.data);
          }
          if (pUpload) {
            const pExt = path.extname(sanitizeFilename(pUpload.filename, IMAGE_EXTS, `${fnameBase}_poster`)).toLowerCase();
            const pName = `${fnameBase}-poster${pExt}`;
            const pXmp = embedJpegXmp(pUpload.data, { title: `${meta.name} Preview`, creator: site.brand_name || 'Streamochi', licenseUrl: `${domain}/license/` }).buffer;
            if (useR2Public) {
              const pKey = `${r2Prefix}/icons/${slug}/${pName}`;
              await uploadObjectToR2(r2Config, { bucket: r2Config.bucket, key: pKey, body: pXmp, contentType: MIME[pExt] || 'image/jpeg', cacheControl: 'public, max-age=604800' });
              pUrl = `${r2Config.publicBaseUrl}/${pKey}`;
            } else {
              fs.writeFileSync(assertInsideDir(iconPubDir, path.join(iconPubDir, pName)), pXmp);
              pUrl = `/icons/${slug}/${pName}`;
            }
          }
          return { vUrl, pUrl };
        };
        if (videoUpload) {
          const r = await saveIconVideo(videoUpload, videoPosterUpload, 'preview');
          promoVideoUrl = r.vUrl;
          if (r.pUrl) promoVideoPoster = r.pUrl;
        }
        if (videoUpload2) {
          const r2 = await saveIconVideo(videoUpload2, videoPosterUpload2, 'preview-2');
          if (!videosList.some((v) => v?.url === r2.vUrl)) {
            videosList.unshift({ title: `${meta.name} Feature Reel`, caption: `Showcase reel for ${meta.name}`, url: r2.vUrl, poster: r2.pUrl, duration_ms: 15000 });
          }
        }

        // Private buyer_zip isolation (never exposed in /public or /dist)
        let privateZipStorage = existingFinal?.private_zip_storage || '';
        let privateZipKey = existingFinal?.private_zip_key || '';
        if (zipUpload) {
          sanitizeFilename(zipUpload.filename, new Set(['.zip']), 'buyer_zip');
          if (useR2Private) {
            const zKey = `private/icons/${slug}/bundle.zip`;
            await uploadObjectToR2(r2Config, { bucket: r2Config.privateBucket, key: zKey, body: zipUpload.data, contentType: 'application/zip', cacheControl: 'private, no-store' });
            privateZipStorage = 'r2';
            privateZipKey = zKey;
          } else {
            const zDir = assertInsideDir(privateDir, path.join(privateDir, 'icons', slug));
            fs.mkdirSync(zDir, { recursive: true });
            fs.writeFileSync(assertInsideDir(zDir, path.join(zDir, 'bundle.zip')), zipUpload.data);
            privateZipStorage = 'local';
            privateZipKey = `icons/${slug}/bundle.zip`;
          }
        }

        // Opt-in Dodo Payments auto-product creation for paid packs
        let dodoId = String(meta.dodo_product_id || existingFinal?.dodo_product_id || '').trim();
        if (!dodoId && priceUsd > 0 && meta.auto_create_dodo !== false && isDodoConfigured(dodoConfig)) {
          try {
            const created = await createDodoProduct({ name: `${meta.name} Icon Pack`, description: meta.seo?.meta_description || meta.subtitle, priceUsd, cfg: dodoConfig, fetchImpl });
            if (created.product_id) { dodoId = created.product_id; autoFields.push('dodo_product_id'); }
          } catch {}
        }

        const iconRecord = {
          ...(existingFinal || {}),
          ...meta,
          slug,
          price_usd: priceUsd,
          ...(dodoId ? { dodo_product_id: dodoId } : {}),
          ...(useR2Public ? { media_base_url: r2Config.publicBaseUrl } : {}),
          ...(promoVideoUrl ? { promo_video_url: promoVideoUrl, promo_video_duration_ms: promoVideoDurationMs } : {}),
          ...(promoVideoPoster ? { promo_video_poster: promoVideoPoster } : {}),
          ...(videosList.length > 0 ? { videos: videosList } : {}),
          ...(privateZipStorage ? { private_zip_storage: privateZipStorage, private_zip_key: privateZipKey } : {}),
          slides: finalSlides,
          icon_previews: finalPreviews,
        };
        const saved = await iconStore.upsert(iconRecord);
        // Auto-upsert each preview thumbnail into the `icons` collection (two-way link: pack_id <-> icon_ids!)
        const publishedIconUrls = [];
        for (const pv of finalPreviews) {
          if (!pv?.slug) continue;
          const pvUrl = pv.url || `/icons/${slug}/previews/${pv.filename}`;
          const singleEnr = autoEnrichSingleIcon(
            {
              slug: pv.slug,
              name: pv.name,
              category: pv.category,
              pack_slug: slug,
              pack_name: saved.name,
              seo_filename: pv.filename,
              preview_url: pvUrl,
              width: pv.width,
              height: pv.height,
              xmp_embedded: Boolean(pv.xmp_embedded),
            },
            { site, parentPack: saved },
          );
          await singleIconStore.upsert(singleEnr.meta);
          publishedIconUrls.push(`${domain}/icons/icon/${singleEnr.slug}/`);
        }
        if (useDb && isDbConnected()) await rebuildIconRelations();
        invalidateIconsCache();
        invalidateSingleIconsCache();
        if (!dbActive()) buildSite({ rootDir, domain, mediaBaseUrl: useR2Public ? r2Config.publicBaseUrl : undefined, logger });
        const [enrichedView] = enrichIconPacks([saved], site, { domain, mediaBaseUrl: getMediaBase(site), r2Prefix });
        const publishKit = generateIconPublishKit(saved, site, domain);
        const indexNowResult = await notifyIndexNow({
          urls: [`${domain}/icons/${slug}/`, `${domain}/icons/`, `${domain}/icons/browse/`, ...publishedIconUrls.slice(0, 10)],
          domain,
          key: indexNowKey,
          fetchImpl,
        });
        sendJson(res, 200, {
          status: 'published',
          slug,
          auto_generated_fields: autoFields,
          database: iconDbActive() ? 'mongodb' : 'local-json',
          storage: useR2Public ? 'r2' : 'local',
          icons_url: `${domain}/icons/${slug}/`,
          setup_url: `${domain}/icons/${slug}/setup/`,
          kit_url: `${domain}/api/icons/${slug}/kit`,
          image_urls: enrichedView.slides.map((s) => s.absoluteUrl),
          preview_urls: enrichedView.icon_previews.map((p) => p.absoluteUrl),
          single_icon_urls: publishedIconUrls,
          ...(enrichedView.videoUrl ? { video_url: enrichedView.videoUrl } : {}),
          ...(dodoId ? { dodo_product_id: dodoId } : {}),
          indexnow: indexNowResult,
          publish_kit: publishKit,
        });
      } catch (err) {
        sendJson(res, err.statusCode || 400, { error: err.message || 'Icon pack publish failed' });
      }
      return;
    }

    // ---- Protected Marketing / Etsy / Pinterest / Buyer PDF Kit API ----
    const kitMatch = pathname.match(/^\/api\/products\/([a-z0-9][a-z0-9_-]{0,63})\/kit$/);
    if (kitMatch && req.method === 'GET') {
      const auth = await authorizeAdminOrBearer(req, {
        publishToken,
        permission: 'catalog:read',
        dbReady: useDb && isDbConnected(),
      });
      if (!auth.ok) {
        sendJson(res, auth.status, { error: auth.error });
        return;
      }
      const site = getSite();
      const domain = (siteBaseUrl || site.domain).replace(/\/$/, '');
      const raw = (await getAllRaw()).find((p) => p.slug === kitMatch[1]);
      if (!raw) {
        sendJson(res, 404, { error: 'Product not found' });
        return;
      }
      sendJson(res, 200, generatePublishKit(raw, site, domain));
      return;
    }

    // ---- Protected Storefront Content Completeness Auditor ----
    if (pathname === '/api/admin/audit-content' && req.method === 'GET') {
      const auth = await authorizeAdminOrBearer(req, {
        publishToken,
        permission: 'catalog:read',
        dbReady: useDb && isDbConnected(),
      });
      if (!auth.ok) {
        sendJson(res, auth.status, { error: auth.error });
        return;
      }
      const products = await getAllRaw();
      sendJson(res, 200, auditCatalogCompleteness(products));
      return;
    }

    // ---- IndexNow ownership verification file (/<INDEXNOW_KEY>.txt) ----
    if (
      indexNowKey &&
      /^[a-zA-Z0-9-]{8,128}$/.test(indexNowKey) &&
      pathname === `/${indexNowKey}.txt` &&
      (req.method === 'GET' || req.method === 'HEAD')
    ) {
      sendText(res, 200, indexNowKey, 'text/plain; charset=utf-8');
      return;
    }

    // ---- Normalized Categories API ----
    if (pathname === '/api/categories') {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.setHeader('Allow', 'GET, HEAD');
        sendJson(res, 405, { error: 'Method Not Allowed' });
        return;
      }
      const site = getSite();
      if (useDb && isDbConnected()) {
        const cats = await Category.find({}).sort({ display_order: 1 }).lean();
        sendJson(res, 200, {
          database: 'mongodb',
          count: cats.length,
          categories: cats.map(({ _id, __v, product_ids, ...rest }) => ({
            ...rest,
            product_count: rest.product_count ?? (product_ids || []).length,
          })),
        });
        return;
      }
      const all = await getAllRaw();
      const categories = (site.categories || []).map((c, idx) => ({
        ...c,
        display_order: idx,
        product_count: all.filter((p) => p.category === c.id).length,
      }));
      sendJson(res, 200, { database: dbActive() ? 'mongodb' : 'local-json', count: categories.length, categories });
      return;
    }

    // ---- Normalized Tags & Reverse Tag -> Products API ----
    if (pathname === '/api/tags') {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.setHeader('Allow', 'GET, HEAD');
        sendJson(res, 405, { error: 'Method Not Allowed' });
        return;
      }
      const kind = parsedUrl.searchParams.get('kind') || '';
      const includeHidden = parsedUrl.searchParams.get('include_hidden') === '1';
      if (useDb && isDbConnected()) {
        const filter = {};
        if (kind) filter.kind = kind;
        if (!includeHidden && kind !== 'hidden') filter.is_public = true;
        const tags = await Tag.find(filter).sort({ weight: -1, product_count: -1, slug: 1 }).lean();
        sendJson(res, 200, {
          database: 'mongodb',
          count: tags.length,
          tags: tags.map(({ _id, __v, product_ids, related_tag_ids, ...rest }) => rest),
        });
        return;
      }
      sendJson(res, 200, { database: 'local-json', count: 0, tags: [] });
      return;
    }

    const tagProductsMatch = pathname.match(/^\/api\/tags\/([^/]+)\/products$/);
    if (tagProductsMatch) {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.setHeader('Allow', 'GET, HEAD');
        sendJson(res, 405, { error: 'Method Not Allowed' });
        return;
      }
      const tagSlug = tagProductsMatch[1];
      const kind = parsedUrl.searchParams.get('kind') || '';
      if (useDb && isDbConnected()) {
        const matches = await queryProductsByTag(tagSlug, { kind });
        sendJson(res, 200, { tag: tagSlug, count: matches.length, matches });
        return;
      }
      sendJson(res, 503, { error: 'Reverse tag graph requires MongoDB connection' });
      return;
    }

    // ---- Two-Sided Product Relation Graph Query API ----
    const prodRelMatch = pathname.match(/^\/api\/products\/([^/]+)\/relations$/);
    if (prodRelMatch) {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.setHeader('Allow', 'GET, HEAD');
        sendJson(res, 405, { error: 'Method Not Allowed' });
        return;
      }
      const slug = prodRelMatch[1];
      if (!SLUG_RE.test(slug)) {
        sendJson(res, 400, { error: 'Invalid product slug' });
        return;
      }
      const direction = ['outbound', 'inbound', 'both'].includes(parsedUrl.searchParams.get('direction'))
        ? parsedUrl.searchParams.get('direction')
        : 'both';
      const relType = parsedUrl.searchParams.get('type') || '';
      if (relType && !RELATION_TYPES.includes(relType)) {
        sendJson(res, 400, { error: `Invalid relation type. Allowed: ${RELATION_TYPES.join(', ')}` });
        return;
      }
      if (useDb && isDbConnected()) {
        const graph = await queryProductGraph(slug, { direction, type: relType });
        if (!graph) {
          sendJson(res, 404, { error: 'Product not found' });
          return;
        }
        sendJson(res, 200, { database: 'mongodb', ...graph });
        return;
      }
      sendJson(res, 503, { error: 'Bidirectional relation graph requires MongoDB connection' });
      return;
    }

    // ---- Admin Graph Stats, Manual Bidirectional Edges & Full Graph Rebuild ----
    if (pathname === '/api/admin/graph/stats') {
      if (!publishToken) {
        sendJson(res, 503, { error: 'Admin API disabled: STREAMMOCHI_PUBLISH_TOKEN is not configured' });
        return;
      }
      const authMatch = (req.headers.authorization || '').match(/^Bearer\s+(.+)$/i);
      if (!authMatch || !safeEqual(authMatch[1].trim(), publishToken)) {
        sendJson(res, 401, { error: 'Unauthorized: invalid or missing Bearer token' });
        return;
      }
      if (!(useDb && isDbConnected())) {
        sendJson(res, 503, { error: 'Graph stats require MongoDB connection' });
        return;
      }
      sendJson(res, 200, await getGraphStats());
      return;
    }

    if (pathname === '/api/admin/relations/rebuild') {
      if (req.method !== 'POST') {
        res.setHeader('Allow', 'POST');
        sendJson(res, 405, { error: 'Method Not Allowed' });
        return;
      }
      if (!publishToken) {
        sendJson(res, 503, { error: 'Admin API disabled: STREAMMOCHI_PUBLISH_TOKEN is not configured' });
        return;
      }
      const authMatch = (req.headers.authorization || '').match(/^Bearer\s+(.+)$/i);
      if (!authMatch || !safeEqual(authMatch[1].trim(), publishToken)) {
        sendJson(res, 401, { error: 'Unauthorized: invalid or missing Bearer token' });
        return;
      }
      if (!(useDb && isDbConnected())) {
        sendJson(res, 503, { error: 'Relation rebuild requires MongoDB connection' });
        return;
      }
      const stats = await rebuildAllRelations(getSite());
      invalidateCache();
      sendJson(res, 200, { status: 'rebuilt', ...stats });
      return;
    }

    if (pathname === '/api/admin/relations') {
      if (req.method !== 'POST' && req.method !== 'DELETE') {
        res.setHeader('Allow', 'POST, DELETE');
        sendJson(res, 405, { error: 'Method Not Allowed' });
        return;
      }
      if (!publishToken) {
        sendJson(res, 503, { error: 'Admin API disabled: STREAMMOCHI_PUBLISH_TOKEN is not configured' });
        return;
      }
      const authMatch = (req.headers.authorization || '').match(/^Bearer\s+(.+)$/i);
      if (!authMatch || !safeEqual(authMatch[1].trim(), publishToken)) {
        sendJson(res, 401, { error: 'Unauthorized: invalid or missing Bearer token' });
        return;
      }
      if (!(useDb && isDbConnected())) {
        sendJson(res, 503, { error: 'Manual relation edges require MongoDB connection' });
        return;
      }
      try {
        const bodyBuf = await readRequestBuffer(req, 256 * 1024);
        const body = JSON.parse(bodyBuf.toString('utf8') || '{}');
        const fromSlug = String(body.from_slug || '').trim();
        const toSlug = String(body.to_slug || '').trim();
        const relationType = String(body.relation_type || '').trim();
        if (!SLUG_RE.test(fromSlug) || !SLUG_RE.test(toSlug) || fromSlug === toSlug) {
          sendJson(res, 400, { error: 'Provide distinct valid "from_slug" and "to_slug"' });
          return;
        }
        if (!RELATION_TYPES.includes(relationType)) {
          sendJson(res, 400, { error: `Invalid "relation_type". Allowed: ${RELATION_TYPES.join(', ')}` });
          return;
        }
        const [fromProduct, toProduct] = await Promise.all([
          Product.findOne({ slug: fromSlug }).lean(),
          Product.findOne({ slug: toSlug }).lean(),
        ]);
        if (!fromProduct || !toProduct) {
          sendJson(res, 404, { error: 'Both from_slug and to_slug products must exist' });
          return;
        }
        if (req.method === 'DELETE') {
          const result = await removeBidirectionalRelation({ fromProduct, toProduct, relationType });
          await rebuildAllRelations(getSite());
          invalidateCache();
          sendJson(res, 200, { status: 'deleted', from_slug: fromSlug, to_slug: toSlug, relation_type: relationType, ...result });
          return;
        }
        const created = await upsertBidirectionalRelation({
          fromProduct,
          toProduct,
          relationType,
          directionSource: 'manual',
          weight: Number(body.weight ?? 100),
          discountPct: body.discount_pct != null ? Number(body.discount_pct) : null,
          addonPriceUsd: body.addon_price_usd != null ? Number(body.addon_price_usd) : null,
          discountBadge: String(body.discount_badge || '').slice(0, 40),
          reason: String(body.reason || 'Manual admin link').slice(0, 140),
        });
        await rebuildAllRelations(getSite());
        invalidateCache();
        sendJson(res, 200, {
          status: 'linked',
          forward: { from: created.forward.from_slug, to: created.forward.to_slug, type: created.forward.relation_type },
          inverse: { from: created.inverse.from_slug, to: created.inverse.to_slug, type: created.inverse.relation_type },
        });
      } catch (err) {
        sendJson(res, err.statusCode || 400, { error: err.message || 'Relation update failed' });
      }
      return;
    }

    // ---- Public Read-Only Listing API ----
    if (pathname === '/api/products' || pathname.startsWith('/api/products/')) {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.setHeader('Allow', 'GET, HEAD');
        sendJson(res, 405, { error: 'Method Not Allowed' });
        return;
      }
      const site = getSite();
      const domain = (siteBaseUrl || site.domain).replace(/\/$/, '');

      if (pathname === '/api/products') {
        const categoryFilter = parsedUrl.searchParams.get('category') || '';
        const all = await getAllRaw();
        const products = all
          .filter((p) => !categoryFilter || p.category === categoryFilter)
          .map((p) => formatPublicProduct(p, site, domain));
        sendJson(res, 200, {
          count: products.length,
          database: dbActive() ? 'mongodb' : 'local-json',
          products,
        });
        return;
      }

      const reqSlug = pathname.slice('/api/products/'.length);
      if (!SLUG_RE.test(reqSlug)) {
        sendJson(res, 400, { error: 'Invalid product slug' });
        return;
      }
      const raw = await store.get(reqSlug);
      if (!raw) {
        sendJson(res, 404, { error: 'Product not found' });
        return;
      }
      sendJson(res, 200, formatPublicProduct(raw, site, domain));
      return;
    }

    // ---- Protected Admin Product Delete API ----
    const adminDeleteMatch = pathname.match(/^\/api\/admin\/products\/([^/]+)$/);
    if (adminDeleteMatch) {
      if (req.method !== 'DELETE') {
        res.setHeader('Allow', 'DELETE');
        sendJson(res, 405, { error: 'Method Not Allowed' });
        return;
      }
      const auth = await authorizeAdminOrBearer(req, {
        publishToken,
        permission: 'catalog:write',
        dbReady: useDb && isDbConnected(),
      });
      if (!auth.ok) {
        sendJson(res, auth.status, { error: auth.error });
        return;
      }
      const slug = adminDeleteMatch[1];
      if (!SLUG_RE.test(slug)) {
        sendJson(res, 400, { error: 'Invalid product slug' });
        return;
      }
      const deleted = await store.remove(slug);
      if (!deleted) {
        sendJson(res, 404, { error: 'Product not found' });
        return;
      }
      invalidateCache();
      if (!dbActive()) {
        const site = getSite();
        const domain = (siteBaseUrl || site.domain).replace(/\/$/, '');
        buildSite({ rootDir, domain, mediaBaseUrl: useR2Public ? r2Config.publicBaseUrl : undefined, logger });
      }
      sendJson(res, 200, { status: 'deleted', slug, database: dbActive() ? 'mongodb' : 'local-json' });
      return;
    }

    // ---- Protected Admin Add-ons & Taxonomy API ----
    const adminAddonsMatch = pathname.match(/^\/api\/admin\/products\/([^/]+)\/addons$/);
    if (adminAddonsMatch) {
      const auth = await authorizeAdminOrBearer(req, {
        publishToken,
        permission: 'addons:write',
        dbReady: useDb && isDbConnected(),
      });
      if (!auth.ok) {
        sendJson(res, auth.status, { error: auth.error });
        return;
      }
      const slug = adminAddonsMatch[1];
      if (!SLUG_RE.test(slug)) {
        sendJson(res, 400, { error: 'Invalid product slug' });
        return;
      }
      const existingRaw = await store.get(slug);
      if (!existingRaw) {
        sendJson(res, 404, { error: 'Product not found' });
        return;
      }

      const site = getSite();
      const domain = (siteBaseUrl || site.domain).replace(/\/$/, '');

      if (req.method === 'GET') {
        const all = await getAllRaw();
        const raw = all.find((p) => p.slug === slug) || existingRaw;
        const resolved = resolveProductAddons(raw, all, site);
        sendJson(res, 200, {
          slug: raw.slug,
          name: raw.name,
          category: raw.category,
          database: dbActive() ? 'mongodb' : 'local-json',
          product_url: `${domain}/p/${raw.slug}/#addons`,
          taxonomy: getTaxonomy(raw),
          addons_config: raw.addons_config || {
            mode: 'hybrid',
            bundle_label: `Complete your ${raw.name} setup`,
            discount_pct: Number(site.addons?.tiers?.[2] ?? 15),
            hidden_addons: [],
            manual_addons: [],
          },
          resolved,
        });
        return;
      }

      if (req.method === 'PUT' || req.method === 'POST') {
        try {
          const bodyBuf = await readRequestBuffer(req, 2 * 1024 * 1024);
          const payload = JSON.parse(bodyBuf.toString('utf8') || '{}');
          const raw = { ...existingRaw };

          const cleanTagList = (val) =>
            Array.isArray(val)
              ? [...new Set(val.map((x) => String(x ?? '').trim().toLowerCase()).filter(Boolean))].slice(0, 40)
              : [];

          if (payload.taxonomy && typeof payload.taxonomy === 'object') {
            raw.taxonomy = {
              themes: cleanTagList(payload.taxonomy.themes),
              sub_tags: cleanTagList(payload.taxonomy.sub_tags),
              hidden_tags: cleanTagList(payload.taxonomy.hidden_tags),
            };
          }

          if (payload.addons_config && typeof payload.addons_config === 'object') {
            const c = payload.addons_config;
            const mode = ['auto', 'manual', 'hybrid'].includes(c.mode) ? c.mode : 'hybrid';
            const discountPct = Number(c.discount_pct || 0);
            const manualAddons = Array.isArray(c.manual_addons)
              ? c.manual_addons
                  .filter((m) => m && typeof m === 'object' && (m.slug || m.title))
                  .slice(0, 12)
                  .map((m) => {
                    const entry = {};
                    if (m.slug && SLUG_RE.test(String(m.slug).trim())) entry.slug = String(m.slug).trim();
                    if (m.title) entry.title = String(m.title).trim().slice(0, 90);
                    if (m.subtitle) entry.subtitle = String(m.subtitle).trim().slice(0, 140);
                    if (m.category) entry.category = String(m.category).trim().slice(0, 40);
                    if (m.price_usd !== undefined && m.price_usd !== '' && Number.isFinite(Number(m.price_usd))) {
                      entry.price_usd = Math.max(0, Number(m.price_usd));
                    }
                    if (m.addon_price_usd !== undefined && m.addon_price_usd !== '' && Number.isFinite(Number(m.addon_price_usd))) {
                      entry.addon_price_usd = Math.max(0, Number(m.addon_price_usd));
                    }
                    if (m.discount_badge) entry.discount_badge = String(m.discount_badge).trim().slice(0, 40);
                    if (m.url) entry.url = String(m.url).trim().slice(0, 500);
                    if (m.buy_url) entry.buy_url = String(m.buy_url).trim().slice(0, 500);
                    if (m.image_url) entry.image_url = String(m.image_url).trim().slice(0, 500);
                    if (m.reason) entry.reason = String(m.reason).trim().slice(0, 120);
                    return entry;
                  })
              : [];

            raw.addons_config = {
              mode,
              bundle_label: String(c.bundle_label || `Complete your ${raw.name} setup`).trim().slice(0, 100),
              discount_pct: Number.isFinite(discountPct) ? Math.min(70, Math.max(0, Math.round(discountPct))) : 15,
              hidden_addons: cleanTagList(c.hidden_addons),
              manual_addons: manualAddons,
            };
          }

          const updated = await store.upsert(raw);
          if (useDb && isDbConnected()) {
            await rebuildAllRelations(site);
          }
          invalidateCache();

          // Only rebuild /dist in static local-JSON mode — MongoDB renders live immediately!
          if (!dbActive()) {
            buildSite({
              rootDir,
              domain,
              mediaBaseUrl: useR2Public ? r2Config.publicBaseUrl : undefined,
              logger,
            });
          }

          const all = await getAllRaw();
          sendJson(res, 200, {
            status: 'updated',
            slug,
            database: dbActive() ? 'mongodb' : 'local-json',
            product_url: `${domain}/p/${slug}/#addons`,
            taxonomy: getTaxonomy(updated),
            addons_config: updated.addons_config,
            resolved: resolveProductAddons(updated, all, site),
          });
        } catch (err) {
          sendJson(res, err.statusCode || 400, { error: err.message || 'Failed to update add-ons' });
        }
        return;
      }

      res.setHeader('Allow', 'GET, PUT, POST');
      sendJson(res, 405, { error: 'Method Not Allowed' });
      return;
    }

    // ---- Protected Publishing API ----
    if (pathname === '/api/publish-product') {
      if (req.method !== 'POST') {
        res.setHeader('Allow', 'POST');
        sendJson(res, 405, { error: 'Method Not Allowed' });
        return;
      }

      const auth = await authorizeAdminOrBearer(req, {
        publishToken,
        permission: 'catalog:write',
        dbReady: useDb && isDbConnected(),
      });
      if (!auth.ok) {
        sendJson(res, auth.status, { error: auth.error });
        return;
      }

      try {
        const bodyBuf = await readRequestBuffer(req, MAX_UPLOAD_BYTES);
        const { fields, files } = parseMultipart(bodyBuf, req.headers['content-type'] || '');
        const rawMeta = fields.metadata?.[0];
        if (!rawMeta) {
          sendJson(res, 400, { error: 'Missing required "metadata" JSON field' });
          return;
        }

        let meta;
        try {
          meta = JSON.parse(rawMeta);
        } catch {
          sendJson(res, 400, { error: '"metadata" field is not valid JSON' });
          return;
        }

        const site = getSite();
        const r2Required = site.media?.provider === 'r2' || process.env.R2_REQUIRED === '1';
        if (r2Required && !useR2Public) {
          sendJson(res, 503, {
            error: `Cloudflare R2 hosting is required but missing env vars: ${missingR2Vars().join(', ')}`,
          });
          return;
        }
        const validCategories = new Set((site.categories || []).map((c) => c.id));
        if (!meta.name || typeof meta.name !== 'string') {
          sendJson(res, 400, { error: 'Missing required "name" string in metadata' });
          return;
        }
        const priceUsd = Number(meta.price_usd ?? 0);
        if (!Number.isFinite(priceUsd) || priceUsd < 0) {
          sendJson(res, 400, { error: '"price_usd" must be a non-negative number' });
          return;
        }

        // Validate explicit slug/category BEFORE auto-enrichment so invalid caller values still return 400
        if (meta.slug != null && String(meta.slug).trim() !== '' && !SLUG_RE.test(String(meta.slug).trim())) {
          sendJson(res, 400, { error: 'Invalid "slug": use lowercase letters, numbers, hyphens, or underscores (max 64 chars)' });
          return;
        }
        const explicitCat = String(meta.category || '').trim().toLowerCase();
        if (explicitCat && explicitCat !== 'auto' && !validCategories.has(explicitCat)) {
          sendJson(res, 400, {
            error: `Invalid "category". Allowed values: ${[...validCategories].join(', ')} (or omit/"auto" for auto-classification)`,
          });
          return;
        }

        const slideUploads = files.filter((f) => /^slides(\[\d*\])?$/.test(f.fieldName));
        const demoUpload = files.find((f) => f.fieldName === 'demo_html');
        const videoUpload = files.find((f) => f.fieldName === 'promo_video' || f.fieldName === 'promo_video_1');
        const videoPosterUpload = files.find((f) => f.fieldName === 'promo_video_poster' || f.fieldName === 'promo_video_1_poster');
        const videoUpload2 = files.find((f) => f.fieldName === 'promo_video_2');
        const videoPosterUpload2 = files.find((f) => f.fieldName === 'promo_video_2_poster');
        const zipUpload = files.find((f) => f.fieldName === 'buyer_zip');

        if (slideUploads.length > 10) {
          sendJson(res, 400, { error: 'Maximum 10 slide files allowed per publish request' });
          return;
        }

        const existingLookupSlug = String(meta.slug || '').trim();
        const existing = existingLookupSlug ? await store.get(existingLookupSlug) : null;

        // Auto-infer slug, category, taxonomy (themes/sub_tags/hidden_tags), palette, SEO, highlights & slide stubs!
        const enriched = autoEnrichMetadata(meta, {
          site,
          existing,
          slideUploadCount: slideUploads.length,
        });
        meta = enriched.meta;
        const slug = enriched.slug;
        const category = enriched.category;
        const autoFields = enriched.autoFields;
        if (!SLUG_RE.test(slug)) {
          sendJson(res, 400, { error: 'Invalid "slug": use lowercase letters, numbers, hyphens, or underscores (max 64 chars)' });
          return;
        }
        const existingFinal = existing || (await store.get(slug));

        const metaSlides = Array.isArray(meta.slides)
          ? meta.slides.slice(0, 10)
          : Array.isArray(existingFinal?.slides)
            ? existingFinal.slides
            : [];

        const prodPubDir = assertInsideDir(path.join(publicDir, 'p'), path.join(publicDir, 'p', slug));
        const imagesDir = assertInsideDir(prodPubDir, path.join(prodPubDir, 'images'));
        const r2Prefix = String(site.media?.r2_prefix || 'p').replace(/^\/+|\/+$/g, '');
        fs.mkdirSync(prodPubDir, { recursive: true });
        if (!useR2Public) {
          fs.mkdirSync(imagesDir, { recursive: true });
        }

        // Save uploaded slide images to Cloudflare R2 (when configured) or local public/p/<slug>/images/
        const existingSlideMap = new Map(
          (Array.isArray(existingFinal?.slides) ? existingFinal.slides : []).map((s) => [
            path.basename(String(s.seo_filename || '')),
            s,
          ]),
        );
        const finalSlides = metaSlides.map((s) => {
          const fname = s?.seo_filename ? path.basename(String(s.seo_filename)) : '';
          const prev = fname ? existingSlideMap.get(fname) : null;
          return prev?.url && !s.url ? { ...s, url: prev.url } : { ...s };
        });

        for (let i = 0; i < slideUploads.length; i += 1) {
          const upload = slideUploads[i];
          const cleanUploadName = sanitizeFilename(upload.filename, IMAGE_EXTS, `slides[${i}]`);
          const uploadExt = path.extname(cleanUploadName).toLowerCase();

          // Match metadata entry by original filename, else positional index
          let slideIdx = finalSlides.findIndex(
            (s) => path.basename(String(s.seo_filename || '')) === path.basename(upload.filename),
          );
          if (slideIdx === -1 && i < finalSlides.length) slideIdx = i;

          let slideMeta = slideIdx !== -1 ? finalSlides[slideIdx] : null;
          let seoFilename;
          if (slideMeta?.seo_filename) {
            let candidate = slideMeta.seo_filename;
            // If Streamochi auto-generated a .jpg stub but the caller uploaded .png/.webp, match real extension
            if (autoFields.includes('slides') && path.extname(candidate).toLowerCase() !== uploadExt) {
              candidate = candidate.replace(/\.[^.]+$/, '') + uploadExt;
            }
            seoFilename = sanitizeFilename(candidate, IMAGE_EXTS, `metadata.slides[${i}].seo_filename`);
          } else {
            seoFilename = `${slug}-slide-${String(i + 1).padStart(2, '0')}${uploadExt}`;
            slideMeta = {
              rank: i + 1,
              seo_filename: seoFilename,
              pin_title: `${meta.name} — Slide ${i + 1}`,
              alt_text: `${meta.name} — ${meta.subtitle || 'Streamochi overlay'}`,
            };
            slideIdx = finalSlides.length;
            finalSlides.push(slideMeta);
          }

          const slideDims = readImageDimensions(upload.data) || {
            width: Number(slideMeta?.width || 2000),
            height: Number(slideMeta?.height || 2000),
          };
          const xmpRes = embedJpegXmp(upload.data, {
            title: slideMeta?.pin_title || `${meta.name} — Slide ${i + 1}`,
            description: slideMeta?.alt_text || meta.seo?.meta_description || meta.subtitle || '',
            creator: site.brand_name || 'Streamochi',
            credit: site.brand_name || 'Streamochi',
            copyrightNotice: `© ${new Date().getUTCFullYear()} ${site.brand_name || 'Streamochi'}. All rights reserved.`,
            licenseUrl: `${String(siteBaseUrl || site.domain).replace(/\/+$/, '')}/license/`,
            keywords: meta.seo?.tags || [],
          });
          const processedData = xmpRes.buffer;
          const baseNoExt = seoFilename.replace(/\.[^.]+$/, '');
          const webpVariants = vpsMediaEnabled
            ? await runPublishSerial(() => generateWebpVariantsAsync(processedData))
            : [];
          const savedVariants = [];

          if (useR2Public) {
            const slideExt = path.extname(seoFilename).toLowerCase();
            const isOverwrite = existingSlideMap.has(seoFilename);
            const objKey = `${r2Prefix}/${slug}/images/${seoFilename}`;
            await uploadObjectToR2(r2Config, {
              bucket: r2Config.bucket,
              key: objKey,
              body: processedData,
              contentType: MIME[uploadExt] || MIME[slideExt] || upload.contentType || 'image/jpeg',
              cacheControl: isOverwrite ? 'public, max-age=3600, must-revalidate' : 'public, max-age=31536000, immutable',
            });
            for (const v of webpVariants) {
              const vName = `${baseNoExt}-${v.w}w.webp`;
              const vKey = `${r2Prefix}/${slug}/images/${vName}`;
              await uploadObjectToR2(r2Config, {
                bucket: r2Config.bucket,
                key: vKey,
                body: v.data,
                contentType: 'image/webp',
                cacheControl: isOverwrite ? 'public, max-age=3600, must-revalidate' : 'public, max-age=31536000, immutable',
              });
              savedVariants.push({ w: v.w, url: `${r2Config.publicBaseUrl}/${vKey}` });
            }
            finalSlides[slideIdx] = {
              ...slideMeta,
              seo_filename: seoFilename,
              url: `${r2Config.publicBaseUrl}/${objKey}`,
              width: slideDims.width,
              height: slideDims.height,
              xmp_embedded: xmpRes.embedded,
              variants: savedVariants,
            };
          } else {
            const dest = assertInsideDir(imagesDir, path.join(imagesDir, seoFilename));
            fs.writeFileSync(dest, processedData);
            for (const v of webpVariants) {
              const vName = `${baseNoExt}-${v.w}w.webp`;
              const vDest = assertInsideDir(imagesDir, path.join(imagesDir, vName));
              fs.writeFileSync(vDest, v.data);
              savedVariants.push({ w: v.w, url: `/p/${slug}/images/${vName}` });
            }
            finalSlides[slideIdx] = {
              ...slideMeta,
              seo_filename: seoFilename,
              width: slideDims.width,
              height: slideDims.height,
              xmp_embedded: xmpRes.embedded,
              variants: savedVariants,
            };
          }
        }

        // Save optional standalone demo_html (always served same-origin from site)
        if (demoUpload) {
          sanitizeFilename(demoUpload.filename, new Set(['.html', '.htm']), 'demo_html');
          const dest = assertInsideDir(prodPubDir, path.join(prodPubDir, 'demo.html'));
          fs.writeFileSync(dest, demoUpload.data);
        }

        // Save optional promo_video (position 2) + prefer pre-built poster/metadata (zero VPS CPU)
        let promoVideoUrl =
          (typeof meta.promo_video_url === 'string' && meta.promo_video_url.trim()) ||
          existingFinal?.promo_video_url ||
          '';
        let promoVideoPoster =
          (typeof meta.promo_video_poster === 'string' && meta.promo_video_poster.trim()) ||
          existingFinal?.promo_video_poster ||
          '';
        let promoVideoDurationMs = Number(meta.promo_video_duration_ms || existingFinal?.promo_video_duration_ms || 15000);
        let promoVideoWidth = Number(meta.promo_video_width || existingFinal?.promo_video_width || 0) || null;
        let promoVideoHeight = Number(meta.promo_video_height || existingFinal?.promo_video_height || 0) || null;
        if (videoUpload) {
          const cleanVid = sanitizeFilename(videoUpload.filename, VIDEO_EXTS, 'promo_video');
          const vidExt = path.extname(cleanVid).toLowerCase();
          const vidName = `preview${vidExt}`;
          const needProbe = !videoPosterUpload || !meta.promo_video_duration_ms;
          const probed =
            vpsMediaEnabled && needProbe
              ? await runPublishSerial(() => probeVideoAndPosterAsync(videoUpload.data, vidExt))
              : { duration_ms: promoVideoDurationMs, width: promoVideoWidth, height: promoVideoHeight, posterBuf: null };
          promoVideoDurationMs = Number(meta.promo_video_duration_ms || probed.duration_ms || 15000);
          promoVideoWidth = Number(meta.promo_video_width || probed.width || 0) || null;
          promoVideoHeight = Number(meta.promo_video_height || probed.height || 0) || null;
          const posterBytes = videoPosterUpload?.data || probed.posterBuf || null;
          const posterExt = videoPosterUpload
            ? path.extname(sanitizeFilename(videoPosterUpload.filename, IMAGE_EXTS, 'promo_video_poster')).toLowerCase()
            : '.jpg';
          const posterName = `preview-poster${posterExt}`;

          if (useR2Public) {
            const videoKey = `${r2Prefix}/${slug}/${vidName}`;
            await uploadObjectToR2(r2Config, {
              bucket: r2Config.bucket,
              key: videoKey,
              body: videoUpload.data,
              contentType: MIME[vidExt] || 'video/mp4',
              cacheControl: existingFinal?.promo_video_url ? 'public, max-age=3600, must-revalidate' : 'public, max-age=604800',
            });
            promoVideoUrl = `${r2Config.publicBaseUrl}/${videoKey}`;
            if (posterBytes) {
              const pXmp = embedJpegXmp(posterBytes, {
                title: `${meta.name} — Live Preview Video`,
                description: meta.seo?.meta_description || meta.subtitle || '',
                creator: site.brand_name || 'Streamochi',
                licenseUrl: `${String(siteBaseUrl || site.domain).replace(/\/+$/, '')}/license/`,
                keywords: meta.seo?.tags || [],
              }).buffer;
              const pKey = `${r2Prefix}/${slug}/${posterName}`;
              await uploadObjectToR2(r2Config, {
                bucket: r2Config.bucket,
                key: pKey,
                body: pXmp,
                contentType: MIME[posterExt] || 'image/jpeg',
                cacheControl: 'public, max-age=604800',
              });
              promoVideoPoster = `${r2Config.publicBaseUrl}/${pKey}`;
            }
          } else {
            const dest = assertInsideDir(prodPubDir, path.join(prodPubDir, vidName));
            fs.writeFileSync(dest, videoUpload.data);
            if (posterBytes) {
              const pXmp = embedJpegXmp(posterBytes, {
                title: `${meta.name} — Live Preview Video`,
                description: meta.seo?.meta_description || meta.subtitle || '',
                creator: site.brand_name || 'Streamochi',
                licenseUrl: `${String(siteBaseUrl || site.domain).replace(/\/+$/, '')}/license/`,
                keywords: meta.seo?.tags || [],
              }).buffer;
              const pDest = assertInsideDir(prodPubDir, path.join(prodPubDir, posterName));
              fs.writeFileSync(pDest, pXmp);
              promoVideoPoster = `/p/${slug}/${posterName}`;
            }
          }
        }

        // Save optional promo_video_2 (position 5) into videos[] array (prefer pre-built poster/metadata)
        const videosList = Array.isArray(meta.videos)
          ? [...meta.videos]
          : Array.isArray(existingFinal?.videos)
            ? [...existingFinal.videos]
            : [];
        if (videoUpload2) {
          const cleanVid2 = sanitizeFilename(videoUpload2.filename, VIDEO_EXTS, 'promo_video_2');
          const vidExt2 = path.extname(cleanVid2).toLowerCase();
          const vidName2 = `preview-2${vidExt2}`;
          const probed2 =
            vpsMediaEnabled && !videoPosterUpload2
              ? await runPublishSerial(() => probeVideoAndPosterAsync(videoUpload2.data, vidExt2))
              : { duration_ms: 15000, width: null, height: null, posterBuf: null };
          const poster2Bytes = videoPosterUpload2?.data || probed2.posterBuf || null;
          const poster2Ext = videoPosterUpload2
            ? path.extname(sanitizeFilename(videoPosterUpload2.filename, IMAGE_EXTS, 'promo_video_2_poster')).toLowerCase()
            : '.jpg';
          const poster2Name = `preview-2-poster${poster2Ext}`;
          let vid2Url = `/p/${slug}/${vidName2}`;
          let vid2Poster = '';
          if (useR2Public) {
            const videoKey2 = `${r2Prefix}/${slug}/${vidName2}`;
            await uploadObjectToR2(r2Config, {
              bucket: r2Config.bucket,
              key: videoKey2,
              body: videoUpload2.data,
              contentType: MIME[vidExt2] || 'video/mp4',
              cacheControl: 'public, max-age=604800',
            });
            vid2Url = `${r2Config.publicBaseUrl}/${videoKey2}`;
            if (poster2Bytes) {
              const p2Xmp = embedJpegXmp(poster2Bytes, {
                title: `${meta.name} — Feature Showcase Reel`,
                description: meta.seo?.meta_description || meta.subtitle || '',
                creator: site.brand_name || 'Streamochi',
                licenseUrl: `${String(siteBaseUrl || site.domain).replace(/\/+$/, '')}/license/`,
                keywords: meta.seo?.tags || [],
              }).buffer;
              const p2Key = `${r2Prefix}/${slug}/${poster2Name}`;
              await uploadObjectToR2(r2Config, {
                bucket: r2Config.bucket,
                key: p2Key,
                body: p2Xmp,
                contentType: MIME[poster2Ext] || 'image/jpeg',
                cacheControl: 'public, max-age=604800',
              });
              vid2Poster = `${r2Config.publicBaseUrl}/${p2Key}`;
            }
          } else {
            const dest2 = assertInsideDir(prodPubDir, path.join(prodPubDir, vidName2));
            fs.writeFileSync(dest2, videoUpload2.data);
            if (poster2Bytes) {
              const p2Xmp = embedJpegXmp(poster2Bytes, {
                title: `${meta.name} — Feature Showcase Reel`,
                description: meta.seo?.meta_description || meta.subtitle || '',
                creator: site.brand_name || 'Streamochi',
                licenseUrl: `${String(siteBaseUrl || site.domain).replace(/\/+$/, '')}/license/`,
                keywords: meta.seo?.tags || [],
              }).buffer;
              const p2Dest = assertInsideDir(prodPubDir, path.join(prodPubDir, poster2Name));
              fs.writeFileSync(p2Dest, p2Xmp);
              vid2Poster = `/p/${slug}/${poster2Name}`;
            }
          }
          if (!videosList.some((v) => v?.url === vid2Url)) {
            videosList.unshift({
              title: `${meta.name} Feature Showcase Reel`,
              caption: `Feature reel preview for ${meta.name}`,
              url: vid2Url,
              poster: vid2Poster,
              duration_ms: probed2.duration_ms,
              width: probed2.width,
              height: probed2.height,
            });
          }
        } else if (typeof meta.promo_video_2_url === 'string' && meta.promo_video_2_url.trim()) {
          const u2 = meta.promo_video_2_url.trim();
          if (!videosList.some((v) => v?.url === u2)) {
            videosList.unshift({
              title: `${meta.name} Feature Showcase Reel`,
              caption: `Feature reel preview for ${meta.name}`,
              url: u2,
              duration_ms: 15000,
            });
          }
        }

        // Save optional buyer_zip STRICTLY inside R2_PRIVATE_BUCKET or local private_assets/ (never public/ or dist/)
        let privateZipStorage = existingFinal?.private_zip_storage || '';
        let privateZipKey = existingFinal?.private_zip_key || '';
        if (zipUpload) {
          sanitizeFilename(zipUpload.filename, new Set(['.zip']), 'buyer_zip');
          if (useR2Private) {
            privateZipKey = `private/${slug}/bundle.zip`;
            await uploadObjectToR2(r2Config, {
              bucket: r2Config.privateBucket,
              key: privateZipKey,
              body: zipUpload.data,
              contentType: 'application/zip',
              cacheControl: 'private, no-store',
            });
            privateZipStorage = 'r2';
          } else {
            const privSlugDir = assertInsideDir(privateDir, path.join(privateDir, slug));
            fs.mkdirSync(privSlugDir, { recursive: true });
            const dest = assertInsideDir(privSlugDir, path.join(privSlugDir, 'bundle.zip'));
            fs.writeFileSync(dest, zipUpload.data);
            privateZipStorage = 'local';
            privateZipKey = '';
          }
        }

        // Upsert clean product JSON record (preserves explicit Dodo Product IDs + auto-enriched metadata)
        let dodoMain = String(meta.dodo_product_id ?? existingFinal?.dodo_product_id ?? '').trim();
        const dodoAddon = String(meta.dodo_addon_product_id ?? existingFinal?.dodo_addon_product_id ?? '').trim();
        let dodoAutoNote = '';
        if (!dodoMain && isDodoConfigured(dodoConfig) && priceUsd > 0 && meta.auto_create_dodo !== false) {
          try {
            const created = await createDodoProduct({
              name: meta.name,
              description: meta.seo?.meta_description || meta.subtitle || '',
              priceUsd,
              cfg: dodoConfig,
              fetchImpl,
            });
            if (created.product_id) {
              dodoMain = created.product_id;
              autoFields.push('dodo_product_id');
            }
          } catch (dodoErr) {
            dodoAutoNote = `Auto-create Dodo product skipped: ${dodoErr.message}`;
          }
        }
        const record = {
          ...(existingFinal || {}),
          ...meta,
          slug,
          category,
          price_usd: priceUsd,
          ...(dodoMain ? { dodo_product_id: dodoMain } : {}),
          ...(dodoAddon ? { dodo_addon_product_id: dodoAddon } : {}),
          ...(videosList.length > 0 ? { videos: videosList } : {}),
          ...(useR2Public ? { media_base_url: r2Config.publicBaseUrl } : {}),
          ...(promoVideoUrl ? { promo_video_url: promoVideoUrl } : {}),
          ...(promoVideoPoster ? { promo_video_poster: promoVideoPoster } : {}),
          ...(videoUpload ? { promo_video_duration_ms: promoVideoDurationMs } : {}),
          ...(promoVideoWidth ? { promo_video_width: promoVideoWidth } : {}),
          ...(promoVideoHeight ? { promo_video_height: promoVideoHeight } : {}),
          ...(privateZipStorage ? { private_zip_storage: privateZipStorage } : {}),
          ...(privateZipKey ? { private_zip_key: privateZipKey } : {}),
          slides: finalSlides.map((s, idx) => {
            const seoFilename = sanitizeFilename(
              s.seo_filename || `${slug}-slide-${String(idx + 1).padStart(2, '0')}.jpg`,
              IMAGE_EXTS,
              `slides[${idx}]`,
            );
            const slideObj = {
              rank: Number(s.rank || idx + 1),
              seo_filename: seoFilename,
              pin_title: String(s.pin_title || `${meta.name} — Slide ${idx + 1}`),
              alt_text: String(s.alt_text || `${meta.name} — ${meta.subtitle || 'Streamochi overlay'}`),
              width: Number(s.width || 2000),
              height: Number(s.height || 2000),
              xmp_embedded: Boolean(s.xmp_embedded),
              ...(Array.isArray(s.variants) && s.variants.length > 0 ? { variants: s.variants } : {}),
            };
            if (typeof s.url === 'string' && s.url.trim()) {
              slideObj.url = s.url.trim();
            }
            return slideObj;
          }),
        };
        const savedRecord = await store.upsert(record);
        if (useDb && isDbConnected()) {
          await rebuildAllRelations(site);
        }
        invalidateCache();

        // Only rebuild /dist in static local-JSON mode — MongoDB renders every page live with ZERO rebuild!
        const domain = (siteBaseUrl || site.domain).replace(/\/$/, '');
        if (!dbActive()) {
          buildSite({
            rootDir,
            domain,
            mediaBaseUrl: useR2Public ? r2Config.publicBaseUrl : undefined,
            logger,
          });
        }

        const publicView = formatPublicProduct(savedRecord, site, domain);
        const publishKit = generatePublishKit(savedRecord, site, domain);
        const indexNowResult = await notifyIndexNow({
          urls: [publicView.product_url, `${domain}/${category}/`, `${domain}/`],
          domain,
          key: indexNowKey,
          fetchImpl,
        });
        const responsePayload = {
          status: 'published',
          slug,
          category,
          auto_generated_fields: autoFields,
          taxonomy: savedRecord.taxonomy || meta.taxonomy,
          dodo_product_id: dodoMain || null,
          database: dbActive() ? 'mongodb' : 'local-json',
          storage: useR2Public ? 'r2' : 'local',
          media_processing:
            cfTransformsEnabled || Boolean(site.media?.cf_image_transforms)
              ? 'r2-cf-transforms'
              : vpsMediaEnabled
                ? 'vps-guarded'
                : useR2Public
                  ? 'r2-direct'
                  : 'none',
          product_url: publicView.product_url,
          setup_url: publicView.setup_url,
          demo_url: publicView.demo_url,
          kit_url: `${domain}/api/products/${slug}/kit`,
          image_urls: publicView.image_urls,
          indexnow: indexNowResult,
          publish_kit: publishKit,
        };
        if (dodoAutoNote) responsePayload.dodo_note = dodoAutoNote;
        if (publicView.video_url) {
          responsePayload.video_url = publicView.video_url;
        }
        if (videosList.length > 0) {
          responsePayload.videos = videosList;
        }
        sendJson(res, 200, responsePayload);
      } catch (err) {
        const status = err.statusCode || 400;
        if (logger && typeof logger.error === 'function') {
          logger.error('[StreamMochi Publish API]', err.message);
        }
        sendJson(res, status, { error: err.message || 'Publish failed' });
      }
      return;
    }

    // ---- Signed Private Buyer ZIP Download ----
    const dlMatch = pathname.match(/^\/api\/download\/([^/]+)$/);
    if (dlMatch) {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        res.setHeader('Allow', 'GET, HEAD');
        sendJson(res, 405, { error: 'Method Not Allowed' });
        return;
      }
      const slug = dlMatch[1];
      if (!SLUG_RE.test(slug)) {
        sendJson(res, 400, { error: 'Invalid product slug' });
        return;
      }
      if (!downloadSecret) {
        sendJson(res, 503, { error: 'Download endpoint disabled: STREAMMOCHI_DOWNLOAD_SECRET is not configured' });
        return;
      }
      const token = parsedUrl.searchParams.get('token') || '';
      if (!verifyDownloadToken(slug, token, downloadSecret)) {
        sendJson(res, 403, { error: 'Invalid or expired download token' });
        return;
      }

      // If buyer_zip is stored in private Cloudflare R2 bucket, issue a 10-minute presigned GET redirect
      const prodMeta = await store.get(slug);
      if (prodMeta?.private_zip_storage === 'r2' && useR2Private) {
        const key = prodMeta.private_zip_key || `private/${slug}/bundle.zip`;
        const signedUrl = createPresignedGetUrl(r2Config, {
          bucket: r2Config.privateBucket,
          key,
          expiresSec: 600,
          responseContentDisposition: `attachment; filename="${slug}-streammochi.zip"`,
        });
        res.writeHead(302, {
          Location: signedUrl,
          'Cache-Control': 'no-store',
          'X-Content-Type-Options': 'nosniff',
        });
        res.end();
        return;
      }

      let zipPath;
      try {
        zipPath = assertInsideDir(privateDir, path.join(privateDir, slug, 'bundle.zip'));
      } catch {
        sendJson(res, 400, { error: 'Invalid path' });
        return;
      }
      if (!fs.existsSync(zipPath)) {
        sendJson(res, 404, { error: 'Bundle archive not found for this product' });
        return;
      }
      const stat = fs.statSync(zipPath);
      res.writeHead(200, {
        'Content-Type': 'application/zip',
        'Content-Length': stat.size,
        'Content-Disposition': `attachment; filename="${slug}-streammochi.zip"`,
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      });
      if (req.method === 'HEAD') {
        res.end();
        return;
      }
      fs.createReadStream(zipPath).pipe(res);
      return;
    }

    // Never expose /api/* via static fallback
    if (pathname.startsWith('/api/')) {
      sendJson(res, 404, { error: 'API route not found' });
      return;
    }

    // ---- Legacy v1 URL redirects: /<slug>/ -> /p/<slug>/ and /<slug>/setup -> /p/<slug>/setup/ ----
    const legacyMatch = pathname.match(/^\/([a-z0-9][a-z0-9_-]{0,63})(\/setup)?\/?$/);
    if (legacyMatch && legacyMatch[1] !== 'p' && legacyMatch[1] !== 'icons' && legacyMatch[1] !== 'assets' && legacyMatch[1] !== 'admin') {
      const candidateSlug = legacyMatch[1];
      const isSetup = Boolean(legacyMatch[2]);
      const site = getSite();
      const isCategory = (site.categories || []).some((c) => c.id === candidateSlug);
      if (!isCategory) {
        const movedProduct = dbActive()
          ? await store.get(candidateSlug)
          : fs.existsSync(path.join(distDir, 'p', candidateSlug));
        if (movedProduct) {
          const qs = parsedUrl.search || '';
          const dest = isSetup ? `/p/${candidateSlug}/setup/${qs}` : `/p/${candidateSlug}/${qs}`;
          res.writeHead(301, { Location: dest });
          res.end();
          return;
        }
      }
    }

    // ---- Dynamic SSR from MongoDB (Zero-Rebuild Live Storefront!) ----
    if (dbActive() && (req.method === 'GET' || req.method === 'HEAD')) {
      const site = getSite();
      const domain = (siteBaseUrl || site.domain).replace(/\/$/, '');
      const mediaBaseUrl = getMediaBase(site);
      const r2Prefix = String(site.media?.r2_prefix || 'p').replace(/^\/+|\/+$/g, '');

      // Static assets, auth/profile & admin HTML pass straight through below
      if (
        !pathname.startsWith('/assets/') &&
        !pathname.startsWith('/admin') &&
        !pathname.startsWith('/login') &&
        !pathname.startsWith('/profile') &&
        !pathname.match(/\.(css|js|svg|jpg|jpeg|png|webp|mp4|webm|ico)$/)
      ) {
        // Main Streamochi sitemaps (strictly streaming products ONLY — zero icon interference!)
        if (pathname === '/sitemap.xml') {
          const catalog = enrichCatalog(await getAllRaw(), site, { publicDir, domain, mediaBaseUrl, r2Prefix });
          sendText(res, 200, buildSitemapXml(site, domain, catalog), 'application/xml; charset=utf-8');
          return;
        }
        if (pathname === '/image-sitemap.xml') {
          const catalog = enrichCatalog(await getAllRaw(), site, { publicDir, domain, mediaBaseUrl, r2Prefix });
          sendText(res, 200, buildImageSitemapXml(domain, catalog), 'application/xml; charset=utf-8');
          return;
        }
        if (pathname === '/video-sitemap.xml') {
          const catalog = enrichCatalog(await getAllRaw(), site, { publicDir, domain, mediaBaseUrl, r2Prefix });
          sendText(res, 200, buildVideoSitemapXml(site, domain, catalog), 'application/xml; charset=utf-8');
          return;
        }
        // Isolated Icons sub-branch sitemaps (zero widget/overlay interference!)
        if (pathname === '/icons/sitemap.xml') {
          const icons = enrichIconPacks(await getAllIconsRaw(), site, { domain, mediaBaseUrl, r2Prefix });
          const singles = enrichSingleIcons(await getAllSingleIconsRaw(), site, { domain, mediaBaseUrl, r2Prefix });
          sendText(res, 200, buildIconsSitemapXml(domain, icons, singles), 'application/xml; charset=utf-8');
          return;
        }
        if (pathname === '/icons/image-sitemap.xml') {
          const icons = enrichIconPacks(await getAllIconsRaw(), site, { domain, mediaBaseUrl, r2Prefix });
          const singles = enrichSingleIcons(await getAllSingleIconsRaw(), site, { domain, mediaBaseUrl, r2Prefix });
          sendText(res, 200, buildIconsImageSitemapXml(domain, icons, singles), 'application/xml; charset=utf-8');
          return;
        }
        if (pathname === '/icons/video-sitemap.xml') {
          const icons = enrichIconPacks(await getAllIconsRaw(), site, { domain, mediaBaseUrl, r2Prefix });
          sendText(res, 200, buildIconsVideoSitemapXml(site, domain, icons), 'application/xml; charset=utf-8');
          return;
        }
        if (pathname === '/robots.txt') {
          sendText(res, 200, buildRobotsTxt(domain), 'text/plain; charset=utf-8');
          return;
        }
        if (pathname === '/license' || pathname === '/license/' || pathname === '/license/index.html') {
          sendHtml(res, 200, buildLicensePage(site, domain));
          return;
        }
        if (pathname === '/privacy' || pathname === '/privacy/' || pathname === '/privacy/index.html') {
          sendHtml(res, 200, buildPrivacyPage(site, domain));
          return;
        }
        if (pathname === '/terms' || pathname === '/terms/' || pathname === '/terms/index.html') {
          sendHtml(res, 200, buildTermsPage(site, domain));
          return;
        }
        if (pathname === '/refunds' || pathname === '/refunds/' || pathname === '/refunds/index.html') {
          sendHtml(res, 200, buildRefundsPage(site, domain));
          return;
        }
        if (pathname === '/contact' || pathname === '/contact/' || pathname === '/contact/index.html') {
          sendHtml(res, 200, buildContactPage(site, domain));
          return;
        }
        if (pathname === '/feeds/google-merchant.xml') {
          const catalog = enrichCatalog(await getAllRaw(), site, { publicDir, domain, mediaBaseUrl, r2Prefix });
          sendText(res, 200, buildGoogleMerchantFeedXml(site, domain, catalog), 'application/xml; charset=utf-8');
          return;
        }
        if (pathname === '/feeds/pinterest-catalog.xml') {
          const catalog = enrichCatalog(await getAllRaw(), site, { publicDir, domain, mediaBaseUrl, r2Prefix });
          sendText(res, 200, buildPinterestCatalogFeedXml(site, domain, catalog), 'application/xml; charset=utf-8');
          return;
        }
        if (pathname === '/' || pathname === '/index.html') {
          const catalog = enrichCatalog(await getAllRaw(), site, { publicDir, domain, mediaBaseUrl, r2Prefix });
          sendHtml(res, 200, buildHomepage(site, domain, catalog));
          return;
        }
        if (pathname === '/icons' || pathname === '/icons/' || pathname === '/icons/index.html') {
          const icons = enrichIconPacks(await getAllIconsRaw(), site, { domain, mediaBaseUrl, r2Prefix });
          sendHtml(res, 200, buildIconsHubPage(site, domain, icons));
          return;
        }
        if (pathname === '/icons/browse' || pathname === '/icons/browse/' || pathname === '/icons/browse/index.html') {
          const singles = enrichSingleIcons(await getAllSingleIconsRaw(), site, { domain, mediaBaseUrl, r2Prefix });
          sendHtml(res, 200, buildSingleIconsListingPage(site, domain, singles));
          return;
        }
        const singleIconPageMatch = pathname.match(/^\/icons\/icon\/([a-z0-9][a-z0-9_-]{0,80})\/?$/);
        if (singleIconPageMatch) {
          const sSlug = singleIconPageMatch[1];
          const singles = enrichSingleIcons(await getAllSingleIconsRaw(), site, { domain, mediaBaseUrl, r2Prefix });
          const icon = singles.find((x) => x.slug === sSlug);
          if (!icon) { sendHtml(res, 404, build404(site, domain)); return; }
          const icons = enrichIconPacks(await getAllIconsRaw(), site, { domain, mediaBaseUrl, r2Prefix });
          const parentPack = icons.find((p) => p.slug === icon.pack_slug) || null;
          sendHtml(res, 200, buildSingleIconPage(site, domain, icon, parentPack, singles));
          return;
        }
        const iconMatch = pathname.match(/^\/icons\/([a-z0-9][a-z0-9_-]{0,63})(?:\/(setup))?\/?$/);
        if (iconMatch) {
          const [, iSlug, iSub] = iconMatch;
          const icons = enrichIconPacks(await getAllIconsRaw(), site, { domain, mediaBaseUrl, r2Prefix });
          const pack = icons.find((p) => p.slug === iSlug);
          if (!pack) { sendHtml(res, 404, build404(site, domain)); return; }
          if (iSub === 'setup') {
            sendHtml(res, 200, buildIconSetupPage(site, domain, pack, icons));
            return;
          }
          sendHtml(res, 200, buildIconPackPage(site, domain, pack, icons));
          return;
        }
        const catMatch = pathname.match(/^\/([a-z0-9-]+)\/?$/);
        if (catMatch) {
          const cat = (site.categories || []).find((c) => c.id === catMatch[1]);
          if (cat) {
            const catalog = enrichCatalog(await getAllRaw(), site, { publicDir, domain, mediaBaseUrl, r2Prefix });
            sendHtml(res, 200, buildCategoryPage(site, domain, cat, catalog));
            return;
          }
        }
        const prodMatch = pathname.match(/^\/p\/([a-z0-9][a-z0-9_-]{0,63})(?:\/(setup|demo\.html))?\/?$/);
        if (prodMatch) {
          const [, slug, subRoute] = prodMatch;
          const catalog = enrichCatalog(await getAllRaw(), site, { publicDir, domain, mediaBaseUrl, r2Prefix });
          const item = catalog.find((p) => p.slug === slug);
          if (!item) {
            sendHtml(res, 404, build404(site, domain));
            return;
          }
          if (subRoute === 'setup') {
            sendHtml(res, 200, buildSetupPage(site, domain, item, catalog));
            return;
          }
          if (subRoute === 'demo.html') {
            const customDemo = path.join(publicDir, 'p', slug, 'demo.html');
            if (fs.existsSync(customDemo)) {
              serveStaticFile(req, res, customDemo);
              return;
            }
            if (!item.hasDemo) {
              sendHtml(res, 404, build404(site, domain));
              return;
            }
            sendHtml(res, 200, buildDemoHtml(item));
            return;
          }
          sendHtml(res, 200, buildProductPage(site, domain, item, catalog));
          return;
        }
      }
    }

    // ---- Static file serving (assets/, public/, or /dist fallback) ----
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405);
      res.end('Method Not Allowed');
      return;
    }

    const rel = pathname.replace(/^\/+/, '');
    const resolveSafe = (baseDir, relPath) => {
      const candidate = path.resolve(baseDir, relPath);
      if (candidate !== baseDir && !candidate.startsWith(baseDir + path.sep)) return null;
      if (fs.existsSync(candidate) && fs.statSync(candidate).isDirectory()) {
        const idx = path.join(candidate, 'index.html');
        return fs.existsSync(idx) ? idx : null;
      }
      if (!fs.existsSync(candidate) && fs.existsSync(path.join(candidate, 'index.html'))) {
        return path.join(candidate, 'index.html');
      }
      return fs.existsSync(candidate) && fs.statSync(candidate).isFile() ? candidate : null;
    };

    let target = resolveSafe(distDir, rel);
    // In live MongoDB mode, serve updated assets/ & public/ directly without needing a build copy
    if (dbActive()) {
      if (rel.startsWith('assets/')) {
        target = resolveSafe(assetsDir, rel.slice('assets/'.length)) || target;
      } else {
        target = resolveSafe(publicDir, rel) || target;
      }
    }

    if (!target) {
      if (dbActive()) {
        const site = getSite();
        const domain = (siteBaseUrl || site.domain).replace(/\/$/, '');
        sendHtml(res, 404, build404(site, domain));
        return;
      }
      const f404 = path.join(distDir, '404.html');
      res.writeHead(404, {
        'Content-Type': 'text/html; charset=utf-8',
        'X-Content-Type-Options': 'nosniff',
      });
      res.end(fs.existsSync(f404) ? fs.readFileSync(f404) : 'Not found');
      return;
    }

    serveStaticFile(req, res, target);
  });

  return server;
}

export async function startServer() {
  loadDotEnv(DEFAULT_ROOT);
  const port = Number(process.env.PORT || 4173);
  const host = process.env.HOST || '127.0.0.1';
  const r2Cfg = getR2Config(process.env);
  const mongoUri = String(process.env.MONGODB_URI || '').trim();

  let dbReady = false;
  if (mongoUri) {
    try {
      await connectDb(mongoUri);
      dbReady = true;
    } catch (err) {
      console.error('[Streamochi] MongoDB connection failed — falling back to local /catalog JSON:', err.message);
    }
  }

  const server = createStreamMochiServer({
    publishToken: process.env.STREAMMOCHI_PUBLISH_TOKEN || '',
    downloadSecret: process.env.STREAMMOCHI_DOWNLOAD_SECRET || '',
    r2Config: r2Cfg,
    useDb: dbReady,
  });
  server.listen(port, host, () => {
    console.log(`[Streamochi] Live SSR & API ready at http://${host}:${port}`);
    console.log(`[Streamochi] Database: ${dbReady ? 'MongoDB Atlas (zero-rebuild live SSR!)' : 'local (/catalog JSON)'}`);
    console.log(
      `[Streamochi] Media storage: ${isR2Configured(r2Cfg) ? `Cloudflare R2 (${r2Cfg.publicBaseUrl})` : 'local (/public)'}`,
    );
    const dodoBoot = getDodoConfig(process.env);
    console.log(
      `[Streamochi] Billing: ${isDodoConfigured(dodoBoot) ? `Dodo Payments (${dodoBoot.mode})` : 'Dodo Payments (awaiting DODO_PAYMENTS_API_KEY in .env)'}`,
    );
    if (!process.env.STREAMMOCHI_PUBLISH_TOKEN) {
      console.log('[Streamochi] Note: STREAMMOCHI_PUBLISH_TOKEN not set (admin/publish APIs return 503).');
    }
  });
  return server;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(THIS_FILE)) {
  startServer();
}
