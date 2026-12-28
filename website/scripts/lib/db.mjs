/**
 * StreamMochi MongoDB persistence facade (re-exports modular models + CRUD helpers).
 */
import mongoose from 'mongoose';
import {
  Category,
  Tag,
  Product,
  IconPack,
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
  const res = await IconPack.deleteOne({ slug: String(slug) });
  return Boolean(res.deletedCount);
}
