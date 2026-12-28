/**
 * StreamMochi MongoDB persistence facade (re-exports modular models + CRUD helpers).
 */
import mongoose from 'mongoose';
import {
  Category,
  Tag,
  Product,
  IconPack,
  Icon,
  ICON_CATEGORY_IDS,
  ProductRelation,
  User,
  Session,
  SiteSetting,
  AuditLog,
  Order,
  Subscription,
  WebhookEvent,
  USER_ROLES,
  USER_STATUSES,
  OAUTH_PROVIDERS,
  validateCategorySpecs,
  buildDefaultSpecs,
} from './models/index.mjs';

export {
  Category,
  Tag,
  Product,
  IconPack,
  Icon,
  ICON_CATEGORY_IDS,
  ProductRelation,
  User,
  Session,
  SiteSetting,
  AuditLog,
  Order,
  Subscription,
  WebhookEvent,
  USER_ROLES,
  USER_STATUSES,
  OAUTH_PROVIDERS,
  validateCategorySpecs,
  buildDefaultSpecs,
};
export * from './models/constants.mjs';

mongoose.set('strictQuery', true);

let activeConnection = null;

export async function connectDb(uri = process.env.MONGODB_URI, { serverSelectionTimeoutMS = 8000 } = {}) {
  const clean = String(uri || '').trim();
  if (!clean) {
    throw new Error('MONGODB_URI is not configured');
  }
  if (mongoose.connection.readyState === 1 && activeConnection) {
    return mongoose.connection;
  }
  await mongoose.connect(clean, {
    serverSelectionTimeoutMS,
    maxPoolSize: 10,
  });
  activeConnection = mongoose.connection;
  return activeConnection;
}

export async function disconnectDb() {
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
  activeConnection = null;
}

export function isDbConnected() {
  return mongoose.connection.readyState === 1;
}

function stripInternal(doc) {
  if (!doc) return null;
  const { _id, __v, ...rest } = doc;
  return rest;
}

export async function listProductsFromDb({ category } = {}) {
  const filter = { is_published: { $ne: false } };
  if (category && typeof category === 'string') {
    filter.category = category;
  }
  const rows = await Product.find(filter).lean();
  return rows.map(stripInternal);
}

export async function getProductFromDb(slug) {
  const doc = await Product.findOne({ slug: String(slug) }).lean();
  return stripInternal(doc);
}

export async function upsertProductInDb(record) {
  const clean = { ...record };
  delete clean._id;
  delete clean.__v;
  clean.product_type = clean.product_type || clean.category;
  const rawSpecs = buildDefaultSpecs(clean);
  clean.specs = validateCategorySpecs(clean.category, rawSpecs);

  const doc = await Product.findOneAndUpdate(
    { slug: String(clean.slug) },
    { $set: clean },
    { upsert: true, returnDocument: 'after', runValidators: true, setDefaultsOnInsert: true },
  ).lean();
  return stripInternal(doc);
}

export async function deleteProductFromDb(slug) {
  const existing = await Product.findOne({ slug: String(slug) }).lean();
  if (!existing) return false;

  // Cascade-remove BOTH outbound and inbound relation edges + back-references in Category, Tag, Product
  await Promise.all([
    ProductRelation.deleteMany({
      $or: [{ from_product_id: existing._id }, { to_product_id: existing._id }],
    }),
    Category.updateMany(
      { product_ids: existing._id },
      { $pull: { product_ids: existing._id } },
    ),
    Tag.updateMany(
      { product_ids: existing._id },
      { $pull: { product_ids: existing._id, product_slugs: existing.slug } },
    ),
    Product.updateMany(
      {},
      {
        $pull: {
          addon_product_ids: existing._id,
          addon_of_product_ids: existing._id,
          related_product_ids: existing._id,
          bundle_contains_ids: existing._id,
          included_in_bundle_ids: existing._id,
        },
      },
    ),
    Product.deleteOne({ _id: existing._id }),
  ]);
  return true;
}

/* ---------- Icon Packs CRUD (`icon_packs` collection for `/icons/` sub-branch) ---------- */

export async function listIconPacksFromDb({ style } = {}) {
  const filter = { is_published: { $ne: false } };
  if (style && typeof style === 'string') {
    filter.styles = style.toLowerCase();
  }
  const rows = await IconPack.find(filter).sort({ createdAt: -1 }).lean();
  return rows.map(stripInternal);
}

export async function getIconPackFromDb(slug) {
  const doc = await IconPack.findOne({ slug: String(slug) }).lean();
  return stripInternal(doc);
}

export async function upsertIconPackInDb(record) {
  const clean = { ...record };
  delete clean._id;
  delete clean.__v;
  const doc = await IconPack.findOneAndUpdate(
    { slug: String(clean.slug) },
    { $set: clean },
    { upsert: true, returnDocument: 'after', runValidators: true, setDefaultsOnInsert: true },
  ).lean();
  return stripInternal(doc);
}

export async function deleteIconPackFromDb(slug) {
  const existing = await IconPack.findOne({ slug: String(slug) }).lean();
  if (!existing) return false;
  await Promise.all([
    Icon.deleteMany({ pack_id: existing._id }),
    IconPack.updateMany({ related_pack_ids: existing._id }, { $pull: { related_pack_ids: existing._id } }),
    IconPack.deleteOne({ _id: existing._id }),
  ]);
  return true;
}

/* ---------- Single Icons CRUD (`icons` collection, two-way linked to `icon_packs`) ---------- */

export async function listIconsFromDb({ category, style, packSlug } = {}) {
  const filter = { is_published: { $ne: false } };
  if (category) filter.category = String(category).toLowerCase();
  if (style) filter.styles = String(style).toLowerCase();
  if (packSlug) filter.pack_slug = String(packSlug);
  const rows = await Icon.find(filter).sort({ createdAt: -1 }).lean();
  return rows.map(stripInternal);
}

export async function getIconFromDb(slug) {
  const doc = await Icon.findOne({ slug: String(slug) }).lean();
  return stripInternal(doc);
}

export async function upsertIconInDb(record) {
  const clean = { ...record };
  delete clean._id;
  delete clean.__v;
  if (clean.pack_slug && !clean.pack_id) {
    const parent = await IconPack.findOne({ slug: String(clean.pack_slug) }).select('_id name').lean();
    if (parent) {
      clean.pack_id = parent._id;
      clean.pack_name = clean.pack_name || parent.name;
    }
  }
  const doc = await Icon.findOneAndUpdate(
    { slug: String(clean.slug) },
    { $set: clean },
    { upsert: true, returnDocument: 'after', runValidators: true, setDefaultsOnInsert: true },
  ).lean();
  if (doc.pack_id) {
    await IconPack.updateOne({ _id: doc.pack_id }, { $addToSet: { icon_ids: doc._id } });
  }
  return stripInternal(doc);
}

export async function deleteIconFromDb(slug) {
  const existing = await Icon.findOne({ slug: String(slug) }).lean();
  if (!existing) return false;
  await Promise.all([
    existing.pack_id
      ? IconPack.updateOne({ _id: existing.pack_id }, { $pull: { icon_ids: existing._id } })
      : Promise.resolve(),
    Icon.updateMany({ related_icon_ids: existing._id }, { $pull: { related_icon_ids: existing._id } }),
    Icon.deleteOne({ _id: existing._id }),
  ]);
  return true;
}

/**
 * Rebuilds two-way `related_pack_ids` & `related_icon_ids` inside the Icons sub-branch ONLY.
 */
export async function rebuildIconRelations() {
  const packs = await IconPack.find({ is_published: { $ne: false } }).lean();
  const icons = await Icon.find({ is_published: { $ne: false } }).lean();
  for (const p of packs) {
    const pStyles = new Set(p.styles || []);
    const related = packs
      .filter((o) => String(o._id) !== String(p._id))
      .map((o) => ({ id: o._id, score: (o.styles || []).filter((s) => pStyles.has(s)).length }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 6)
      .map((x) => x.id);
    const childIds = icons.filter((ic) => String(ic.pack_id) === String(p._id)).map((ic) => ic._id);
    await IconPack.updateOne({ _id: p._id }, { $set: { related_pack_ids: related, icon_ids: childIds } });
  }
  for (const ic of icons) {
    const related = icons
      .filter((o) => String(o._id) !== String(ic._id))
      .map((o) => ({
        id: o._id,
        score: (o.category === ic.category ? 5 : 0) + (o.pack_slug === ic.pack_slug ? 2 : 0) + (o.styles || []).filter((s) => (ic.styles || []).includes(s)).length,
      }))
      .sort((a, b) => b.score - a.score)
      .slice(0, 8)
      .map((x) => x.id);
    await Icon.updateOne({ _id: ic._id }, { $set: { related_icon_ids: related } });
  }
}
