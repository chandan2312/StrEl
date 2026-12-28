/**
 * StreamMochi Billing & Dodo Payments Route Handler.
 *
 * Endpoints:
 *  - GET  /api/billing/config                 Public checkout availability & Club info (zero secrets!)
 *  - POST /api/checkout                       Creates server-verified Order + Dodo Checkout Session
 *  - POST /api/webhooks/dodo                  Verifies Standard Webhooks HMAC on raw bytes & fulfills idempotently
 *  - GET  /api/billing/me                     Signed-in orders, Club subscription & portal eligibility
 *  - POST /api/billing/portal                 Creates Dodo Customer Portal link for self-service billing
 *  - GET  /api/billing/downloads/:slug        Ownership / Club check -> signed private download URL + SE install link
 *  - GET  /api/admin/billing/orders           Admin orders, subscriptions & revenue totals
 *  - PUT  /api/admin/billing/products/:slug   Maps a product's Dodo product_id / addon_product_id
 *  - POST /api/admin/billing/grant            Admin grant/revoke ownership of a product slug by email
 */
import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { Order, Subscription, WebhookEvent, User, Product } from '../models/index.mjs';
import { getSessionContext } from '../auth/session.mjs';
import { logAuditEvent } from '../auth/audit.mjs';
import { authorizeAdminOrBearer } from './authAdmin.mjs';
import { resolveProductAddons } from '../addons.mjs';
import {
  getDodoConfig,
  isDodoConfigured,
  isDodoWebhookConfigured,
  verifyStandardWebhookSignature,
  createDodoCheckoutSession,
  createDodoPortalSession,
} from '../billing/dodo.mjs';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SLUG_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const ACTIVE_SUB_STATUSES = new Set(['active', 'on_hold']);

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload, null, 2);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function readRawBody(req, maxBytes = 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    let aborted = false;
    req.on('data', (chunk) => {
      if (aborted) return;
      total += chunk.length;
      if (total > maxBytes) {
        aborted = true;
        const err = new Error('Payload too large');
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

async function readJsonBody(req, maxBytes = 256 * 1024) {
  const raw = await readRawBody(req, maxBytes);
  if (!raw.length) return {};
  try {
    return JSON.parse(raw.toString('utf8'));
  } catch {
    const err = new Error('Invalid JSON body');
    err.statusCode = 400;
    throw err;
  }
}

function makeOrderRef() {
  return `sm_ord_${crypto.randomBytes(8).toString('hex')}`;
}

function computeOrderLines(mainItem, addonSlugs, allProducts, site) {
  const bundle = resolveProductAddons(mainItem, allProducts, site);
  const addonBySlug = new Map(
    (bundle.addons || [])
      .filter((a) => !a.isCustom && a.slug)
      .map((a) => [a.slug, a]),
  );
  const prodBySlug = new Map(allProducts.map((p) => [p.slug, p]));
  const pickedAddonSlugs = [...new Set((Array.isArray(addonSlugs) ? addonSlugs : []).map((s) => String(s || '').trim()))]
    .filter((s) => s && s !== mainItem.slug && addonBySlug.has(s));

  const mainPrice = Number(mainItem.price_usd || 0);
  const lines = [
    {
      slug: mainItem.slug,
      name: mainItem.name,
      category: mainItem.category,
      is_addon: false,
      unit_price_usd: Number(mainPrice.toFixed(2)),
      charged_price_usd: Number(mainPrice.toFixed(2)),
      dodo_product_id: String(mainItem.dodo_product_id || '').trim(),
    },
  ];

  const addonRegularSum = pickedAddonSlugs.reduce((acc, s) => acc + Number(prodBySlug.get(s)?.price_usd || 0), 0);
  const addonDiscountedSum = pickedAddonSlugs.reduce(
    (acc, s) => acc + Number(addonBySlug.get(s)?.addon_price_usd ?? prodBySlug.get(s)?.price_usd ?? 0),
    0,
  );
  const t1 = Number(bundle.tiers?.[1] ?? 10);
  const t2 = Number(bundle.tiers?.[2] ?? 15);
  const t3 = Number(bundle.tiers?.[3] ?? 20);
  const tierPct = pickedAddonSlugs.length >= 3 ? t3 : pickedAddonSlugs.length === 2 ? t2 : pickedAddonSlugs.length === 1 ? t1 : 0;
  const tierAddonTotal = addonRegularSum * (1 - tierPct / 100);
  const useTierPct = pickedAddonSlugs.length > 0 && tierAddonTotal < addonDiscountedSum;

  for (const slug of pickedAddonSlugs) {
    const prod = prodBySlug.get(slug);
    const addonMeta = addonBySlug.get(slug);
    const reg = Number(prod.price_usd || 0);
    const charged = useTierPct
      ? reg * (1 - tierPct / 100)
      : Number(addonMeta?.addon_price_usd ?? reg);
    lines.push({
      slug: prod.slug,
      name: prod.name,
      category: prod.category,
      is_addon: true,
      unit_price_usd: Number(reg.toFixed(2)),
      charged_price_usd: Number(charged.toFixed(2)),
      dodo_product_id: String(prod.dodo_addon_product_id || prod.dodo_product_id || '').trim(),
    });
  }

  const subtotal = lines.reduce((sum, l) => sum + l.unit_price_usd, 0);
  const total = lines.reduce((sum, l) => sum + l.charged_price_usd, 0);
  return {
    lines,
    subtotal_usd: Number(subtotal.toFixed(2)),
    discount_usd: Number(Math.max(0, subtotal - total).toFixed(2)),
    total_usd: Number(total.toFixed(2)),
  };
}

function mapDodoSubscriptionStatus(eventType, rawStatus) {
  const s = String(rawStatus || '').trim().toLowerCase();
  if (eventType === 'subscription.active' || eventType === 'subscription.renewed') return 'active';
  if (eventType === 'subscription.on_hold') return 'on_hold';
  if (eventType === 'subscription.paused') return 'paused';
  if (eventType === 'subscription.cancelled') return 'cancelled';
  if (eventType === 'subscription.expired') return 'expired';
  if (['pending', 'active', 'on_hold', 'paused', 'cancelled', 'expired'].includes(s)) return s;
  return 'pending';
}

export async function handleBillingRoutes(req, res, _parsedUrl, pathname, ctx) {
  const {
    dbReady = false,
    publishToken = '',
    downloadSecret = '',
    siteBaseUrl = '',
    getAllRaw,
    getSite,
    invalidateCache,
    signDownloadToken,
    dodoConfig = getDodoConfig(process.env),
    fetchImpl = fetch,
  } = ctx;

  // ---- Public Billing Configuration (NEVER exposes secrets!) ----
  if (pathname === '/api/billing/config' && req.method === 'GET') {
    sendJson(res, 200, {
      provider: 'dodo',
      configured: isDodoConfigured(dodoConfig),
      webhook_configured: isDodoWebhookConfigured(dodoConfig),
      mode: dodoConfig.mode,
      checkout_display: 'overlay',
      club_enabled: Boolean(isDodoConfigured(dodoConfig) && dodoConfig.clubProductId),
      club_price_usd: dodoConfig.clubPriceUsd,
      supported_methods: ['Visa', 'Mastercard', 'India UPI'],
      paypal_fallback: 'Etsy',
    });
    return true;
  }

  // ---- Create Checkout Session (product + server-verified add-ons, or Club subscription) ----
  if (pathname === '/api/checkout' && req.method === 'POST') {
    let body;
    try {
      body = await readJsonBody(req);
    } catch (err) {
      sendJson(res, err.statusCode || 400, { error: err.message });
      return true;
    }

    const sessionCtx = dbReady ? await getSessionContext(req) : null;
    const customerEmail = String(sessionCtx?.user?.email || body.email || '').trim().toLowerCase();
    const customerName = String(sessionCtx?.user?.display_name || body.name || customerEmail.split('@')[0] || 'Creator').trim().slice(0, 80);
    const mode = body.mode === 'subscription' ? 'subscription' : 'product';

    if (!customerEmail || !EMAIL_RE.test(customerEmail)) {
      sendJson(res, 400, { error: 'Please enter a valid email address for order delivery.' });
      return true;
    }

    const site = getSite();
    const domain = (siteBaseUrl || site.domain).replace(/\/+$/, '');
    const returnUrl = dodoConfig.returnUrl || `${domain}/profile/?checkout=success`;

    if (mode === 'subscription') {
      if (!isDodoConfigured(dodoConfig)) {
        sendJson(res, 503, {
          code: 'checkout_pending_activation',
          error: 'Direct card & UPI checkout is being activated shortly. Please try again soon or email hello@streamochi.com.',
        });
        return true;
      }
      if (!dodoConfig.clubProductId) {
        sendJson(res, 409, {
          code: 'club_pending_activation',
          error: 'Streamochi Club membership checkout is opening soon. Please check back shortly.',
        });
        return true;
      }
      try {
        const dodoRes = await createDodoCheckoutSession({
          productCart: [{ product_id: dodoConfig.clubProductId, quantity: 1 }],
          customer: { email: customerEmail, name: customerName },
          metadata: {
            kind: 'subscription',
            user_id: sessionCtx?.user ? String(sessionCtx.user._id) : '',
            email: customerEmail,
            plan_id: dodoConfig.clubProductId,
          },
          returnUrl,
          cfg: dodoConfig,
          fetchImpl,
        });
        sendJson(res, 200, {
          mode: 'subscription',
          session_id: dodoRes.session_id,
          checkout_url: dodoRes.checkout_url,
          display_mode: 'overlay',
        });
      } catch (err) {
        sendJson(res, err.status >= 400 && err.status < 600 ? 502 : 500, {
          error: err.message || 'Unable to start Dodo subscription checkout',
        });
      }
      return true;
    }

    const mainSlug = String(body.slug || body.items?.[0]?.slug || '').trim();
    if (!SLUG_RE.test(mainSlug)) {
      sendJson(res, 400, { error: 'Missing or invalid product slug.' });
      return true;
    }
    const allProducts = await getAllRaw();
    const mainItem = allProducts.find((p) => p.slug === mainSlug);
    if (!mainItem) {
      sendJson(res, 404, { error: `Product "${mainSlug}" not found.` });
      return true;
    }

    const pricing = computeOrderLines(mainItem, body.addon_slugs || [], allProducts, site);
    if (!isDodoConfigured(dodoConfig)) {
      sendJson(res, 503, {
        code: 'checkout_pending_activation',
        error: 'Direct card & UPI checkout is being finalized. You can purchase instantly via Etsy below or contact hello@streamochi.com.',
        summary: pricing,
        fallback_urls: {
          gumroad_url: mainItem.gumroad_url || '',
          etsy_url: mainItem.etsy_url || '',
        },
      });
      return true;
    }

    const missingIds = pricing.lines.filter((l) => !l.dodo_product_id).map((l) => l.slug);
    if (missingIds.length > 0) {
      sendJson(res, 409, {
        code: 'item_pending_mapping',
        error: 'Direct checkout for one or more selected items is being finalized. Please use Etsy checkout below or email hello@streamochi.com.',
        missing_slugs: missingIds,
        summary: pricing,
      });
      return true;
    }

    if (!dbReady) {
      sendJson(res, 503, { error: 'Checkout requires MongoDB to store order records.' });
      return true;
    }

    const orderRef = makeOrderRef();
    const order = await Order.create({
      order_ref: orderRef,
      user_id: sessionCtx?.user?._id || null,
      customer_email: customerEmail,
      customer_name: customerName,
      provider: 'dodo',
      items: pricing.lines,
      subtotal_usd: pricing.subtotal_usd,
      discount_usd: pricing.discount_usd,
      total_usd: pricing.total_usd,
      currency: 'USD',
      status: 'pending',
    });

    try {
      const dodoRes = await createDodoCheckoutSession({
        productCart: pricing.lines.map((l) => ({ product_id: l.dodo_product_id, quantity: 1 })),
        customer: { email: customerEmail, name: customerName },
        metadata: {
          kind: 'product',
          order_ref: orderRef,
          user_id: sessionCtx?.user ? String(sessionCtx.user._id) : '',
          email: customerEmail,
          slugs: pricing.lines.map((l) => l.slug).join(','),
        },
        returnUrl: `${returnUrl}${returnUrl.includes('?') ? '&' : '?'}order=${encodeURIComponent(orderRef)}`,
        cfg: dodoConfig,
        fetchImpl,
      });

      if (dodoRes.session_id) {
        await Order.updateOne({ _id: order._id }, { $set: { provider_session_id: dodoRes.session_id } });
      }

      sendJson(res, 200, {
        mode: 'product',
        order_ref: orderRef,
        session_id: dodoRes.session_id,
        checkout_url: dodoRes.checkout_url,
        display_mode: 'overlay',
        summary: pricing,
      });
    } catch (err) {
      await Order.updateOne({ _id: order._id }, { $set: { status: 'failed' } });
      sendJson(res, 502, { error: err.message || 'Unable to create Dodo Payments checkout session.' });
    }
    return true;
  }

  // ---- Dodo Payments Standard Webhooks (RAW body verification!) ----
  if (pathname === '/api/webhooks/dodo' && req.method === 'POST') {
    if (!isDodoWebhookConfigured(dodoConfig)) {
      sendJson(res, 503, { error: 'DODO_PAYMENTS_WEBHOOK_KEY is not configured.' });
      return true;
    }
    if (!dbReady) {
      sendJson(res, 503, { error: 'MongoDB is required for webhook order fulfillment.' });
      return true;
    }

    let rawBody;
    try {
      rawBody = await readRawBody(req, 1024 * 1024);
    } catch (err) {
      sendJson(res, err.statusCode || 400, { error: err.message });
      return true;
    }

    const sigCheck = verifyStandardWebhookSignature(rawBody, req.headers, dodoConfig.webhookSecret);
    if (!sigCheck.ok) {
      sendJson(res, 401, { error: 'Invalid webhook signature', reason: sigCheck.reason });
      return true;
    }

    let event;
    try {
      event = JSON.parse(rawBody.toString('utf8'));
    } catch {
      sendJson(res, 400, { error: 'Invalid JSON webhook body' });
      return true;
    }

    const webhookId = sigCheck.webhookId;
    const eventType = String(event?.type || '');
    const data = event?.data || {};

    // Global idempotency guard
    const already = await WebhookEvent.findOne({ webhook_id: webhookId }).lean();
    if (already) {
      sendJson(res, 200, { received: true, duplicate: true, event_type: eventType });
      return true;
    }

    try {
      const meta = data.metadata || {};
      const customerId = String(data.customer?.customer_id || data.customer_id || '').trim();
      const email = String(data.customer?.email || meta.email || '').trim().toLowerCase();
      let user = null;
      if (meta.user_id && mongoose.Types.ObjectId.isValid(meta.user_id)) {
        user = await User.findById(meta.user_id).lean();
      }
      if (!user && email) {
        user = await User.findOne({ email }).lean();
      }

      if (eventType === 'payment.succeeded') {
        const orderRef = String(meta.order_ref || '').trim();
        const paymentId = String(data.payment_id || '').trim();
        let order = orderRef ? await Order.findOne({ order_ref: orderRef }).lean() : null;
        if (!order && paymentId) {
          order = await Order.findOne({ provider_payment_id: paymentId }).lean();
        }
        if (order) {
          await Order.updateOne(
            { _id: order._id },
            {
              $set: {
                status: 'paid',
                paid_at: new Date(),
                ...(paymentId ? { provider_payment_id: paymentId } : {}),
                ...(customerId ? { provider_customer_id: customerId } : {}),
                ...(user && !order.user_id ? { user_id: user._id } : {}),
              },
              $addToSet: { processed_webhook_ids: webhookId },
            },
          );
          const slugs = (order.items || []).map((it) => it.slug).filter(Boolean);
          if (user && slugs.length > 0) {
            await User.updateOne(
              { _id: user._id },
              {
                $addToSet: { owned_product_slugs: { $each: slugs } },
                ...(customerId ? { $set: { dodo_customer_id: customerId } } : {}),
              },
            );
          }
          await logAuditEvent({
            actor: user,
            actorEmail: email || order.customer_email,
            action: 'billing.payment_succeeded',
            targetType: 'order',
            targetId: order.order_ref,
            details: { payment_id: paymentId, total_usd: order.total_usd, slugs },
            req,
          });
        }
      } else if (eventType === 'payment.failed') {
        const orderRef = String(meta.order_ref || '').trim();
        if (orderRef) {
          await Order.updateOne(
            { order_ref: orderRef, status: 'pending' },
            { $set: { status: 'failed' }, $addToSet: { processed_webhook_ids: webhookId } },
          );
        }
      } else if (eventType === 'refund.succeeded') {
        const paymentId = String(data.payment_id || '').trim();
        const orderRef = String(meta.order_ref || '').trim();
        const order = paymentId
          ? await Order.findOne({ provider_payment_id: paymentId }).lean()
          : orderRef
            ? await Order.findOne({ order_ref: orderRef }).lean()
            : null;
        if (order) {
          await Order.updateOne(
            { _id: order._id },
            {
              $set: { status: 'refunded', refunded_at: new Date() },
              $addToSet: { processed_webhook_ids: webhookId },
            },
          );
          const targetUserId = order.user_id || user?._id;
          if (targetUserId) {
            const otherPaid = await Order.find({
              _id: { $ne: order._id },
              user_id: targetUserId,
              status: 'paid',
            }).lean();
            const stillOwned = new Set(otherPaid.flatMap((o) => (o.items || []).map((i) => i.slug)));
            const toRemove = (order.items || []).map((i) => i.slug).filter((s) => s && !stillOwned.has(s));
            if (toRemove.length > 0) {
              await User.updateOne(
                { _id: targetUserId },
                { $pull: { owned_product_slugs: { $in: toRemove } } },
              );
            }
          }
          await logAuditEvent({
            actor: user,
            actorEmail: email || order.customer_email,
            action: 'billing.refund_succeeded',
            targetType: 'order',
            targetId: order.order_ref,
            details: { payment_id: paymentId },
            req,
          });
        }
      } else if (eventType.startsWith('subscription.')) {
        const subId = String(data.subscription_id || '').trim();
        if (subId) {
          const nextStatus = mapDodoSubscriptionStatus(eventType, data.status);
          const periodEnd = data.next_billing_date ? new Date(data.next_billing_date) : null;
          await Subscription.findOneAndUpdate(
            { provider_subscription_id: subId },
            {
              $set: {
                ...(user ? { user_id: user._id } : {}),
                ...(email ? { customer_email: email } : {}),
                ...(customerId ? { provider_customer_id: customerId } : {}),
                plan_id: String(data.product_id || meta.plan_id || dodoConfig.clubProductId || ''),
                status: nextStatus,
                ...(periodEnd && !Number.isNaN(periodEnd.getTime()) ? { current_period_end: periodEnd } : {}),
                cancel_at_next_billing_date: Boolean(data.cancel_at_next_billing_date),
              },
              $addToSet: { processed_webhook_ids: webhookId },
            },
            { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true },
          );
          if (user && customerId) {
            await User.updateOne({ _id: user._id }, { $set: { dodo_customer_id: customerId } });
          }
          await logAuditEvent({
            actor: user,
            actorEmail: email || 'dodo-webhook',
            action: `billing.${eventType}`,
            targetType: 'subscription',
            targetId: subId,
            details: { status: nextStatus },
            req,
          });
        }
      }

      try {
        await WebhookEvent.create({
          provider: 'dodo',
          webhook_id: webhookId,
          event_type: eventType,
          status: 'processed',
          summary: `${eventType} (${customerId || email || 'anon'})`,
        });
      } catch (dupErr) {
        if (dupErr && dupErr.code === 11000) {
          sendJson(res, 200, { received: true, duplicate: true, event_type: eventType });
          return true;
        }
        throw dupErr;
      }
      sendJson(res, 200, { received: true, event_type: eventType });
    } catch (err) {
      sendJson(res, 500, { error: 'Webhook processing failed', details: err.message });
    }
    return true;
  }

  // ---- Signed-in User Billing Summary ----
  if (pathname === '/api/billing/me' && req.method === 'GET') {
    if (!dbReady) {
      sendJson(res, 503, { error: 'Database unavailable' });
      return true;
    }
    const ctxSession = await getSessionContext(req);
    if (!ctxSession) {
      sendJson(res, 401, { error: 'Sign in to view your purchases and downloads.' });
      return true;
    }
    const u = ctxSession.user;
    const [orders, subscription, allProducts] = await Promise.all([
      Order.find({
        $or: [{ user_id: u._id }, { customer_email: u.email }],
      })
        .sort({ createdAt: -1 })
        .limit(50)
        .lean(),
      Subscription.findOne({
        $or: [{ user_id: u._id }, { customer_email: u.email }],
      })
        .sort({ updatedAt: -1 })
        .lean(),
      typeof getAllRaw === 'function' ? getAllRaw() : Promise.resolve([]),
    ]);

    const prodBySlug = new Map((Array.isArray(allProducts) ? allProducts : []).map((p) => [p.slug, p]));
    const paidSlugs = new Set(Array.isArray(u.owned_product_slugs) ? u.owned_product_slugs : []);
    for (const o of orders) {
      if (o.status === 'paid') {
        for (const it of o.items || []) if (it.slug) paidSlugs.add(it.slug);
      }
    }

    const buildOwnedDelivery = (slug) => {
      const prod = prodBySlug.get(slug);
      const firstSlide = prod && Array.isArray(prod.slides) ? prod.slides[0] : null;
      const imageUrl =
        firstSlide?.url ||
        (firstSlide?.seo_filename ? `/p/${slug}/images/${firstSlide.seo_filename}` : '/favicon.svg');
      const hasPrivateZip = Boolean(prod?.private_zip_storage);
      const expUnix = Math.floor(Date.now() / 1000) + 15 * 60;
      const downloadUrl =
        downloadSecret && hasPrivateZip
          ? `/api/download/${encodeURIComponent(slug)}?token=${signDownloadToken(slug, expUnix, downloadSecret)}`
          : null;
      return {
        slug,
        name: prod?.name || slug,
        category: prod?.category || '',
        image_url: imageUrl,
        setup_url: `/p/${slug}/setup/`,
        has_se_install: Boolean(prod?.streamelements_share_url),
        has_private_zip: hasPrivateZip,
        streamelements_share_url: prod?.streamelements_share_url || null,
        drive_zip_url: prod?.drive_zip_url || null,
        download_url: downloadUrl,
      };
    };

    const ownedItems = [...paidSlugs].map(buildOwnedDelivery);
    const ownedMap = new Map(ownedItems.map((it) => [it.slug, it]));

    const portalCustId =
      u.dodo_customer_id ||
      subscription?.provider_customer_id ||
      orders.find((o) => o.provider_customer_id)?.provider_customer_id ||
      '';

    sendJson(res, 200, {
      orders: orders.map((o) => ({
        order_ref: o.order_ref,
        status: o.status,
        total_usd: o.total_usd,
        discount_usd: o.discount_usd,
        currency: o.currency,
        items: (o.items || []).map((it) => {
          const delivery = o.status === 'paid' && it.slug ? ownedMap.get(it.slug) || buildOwnedDelivery(it.slug) : null;
          return {
            slug: it.slug,
            name: it.name || delivery?.name || it.slug,
            category: it.category || delivery?.category || '',
            is_addon: Boolean(it.is_addon),
            unit_price_usd: it.unit_price_usd,
            charged_price_usd: it.charged_price_usd,
            ...(delivery
              ? {
                  image_url: delivery.image_url,
                  setup_url: delivery.setup_url,
                  has_se_install: delivery.has_se_install,
                  has_private_zip: delivery.has_private_zip,
                  streamelements_share_url: delivery.streamelements_share_url,
                  drive_zip_url: delivery.drive_zip_url,
                  download_url: delivery.download_url,
                }
              : {}),
          };
        }),
        paid_at: o.paid_at,
        created_at: o.createdAt,
      })),
      subscription: subscription
        ? {
            plan_name: subscription.plan_name,
            status: subscription.status,
            is_active: ACTIVE_SUB_STATUSES.has(subscription.status),
            current_period_end: subscription.current_period_end,
            cancel_at_next_billing_date: Boolean(subscription.cancel_at_next_billing_date),
          }
        : null,
      owned_product_slugs: [...paidSlugs],
      owned_items: ownedItems,
      can_open_portal: Boolean(portalCustId && isDodoConfigured(dodoConfig)),
    });
    return true;
  }

  // ---- Dodo Customer Portal Self-Service Link ----
  if (pathname === '/api/billing/portal' && req.method === 'POST') {
    if (!dbReady) {
      sendJson(res, 503, { error: 'Database unavailable' });
      return true;
    }
    const ctxSession = await getSessionContext(req);
    if (!ctxSession) {
      sendJson(res, 401, { error: 'Sign in first.' });
      return true;
    }
    if (!isDodoConfigured(dodoConfig)) {
      sendJson(res, 503, { error: 'Dodo Payments is not configured yet.' });
      return true;
    }
    const u = ctxSession.user;
    let customerId = u.dodo_customer_id || '';
    if (!customerId) {
      const sub = await Subscription.findOne({
        $or: [{ user_id: u._id }, { customer_email: u.email }],
        provider_customer_id: { $ne: '' },
      }).lean();
      customerId = sub?.provider_customer_id || '';
    }
    if (!customerId) {
      const ord = await Order.findOne({
        $or: [{ user_id: u._id }, { customer_email: u.email }],
        provider_customer_id: { $ne: '' },
      }).lean();
      customerId = ord?.provider_customer_id || '';
    }
    if (!customerId) {
      sendJson(res, 404, { error: 'No billing profile found yet for this account.' });
      return true;
    }
    const site = getSite();
    const domain = (siteBaseUrl || site.domain).replace(/\/+$/, '');
    try {
      const portal = await createDodoPortalSession({
        customerId,
        returnUrl: `${domain}/profile/`,
        cfg: dodoConfig,
        fetchImpl,
      });
      sendJson(res, 200, { url: portal.link });
    } catch (err) {
      sendJson(res, 502, { error: err.message || 'Unable to open billing portal.' });
    }
    return true;
  }

  // ---- Verified Download & 1-Click SE Link Minting ----
  const dlMatch = pathname.match(/^\/api\/billing\/downloads\/([a-z0-9][a-z0-9_-]{0,63})$/);
  if (dlMatch && req.method === 'GET') {
    if (!dbReady) {
      sendJson(res, 503, { error: 'Database unavailable' });
      return true;
    }
    const ctxSession = await getSessionContext(req);
    if (!ctxSession) {
      sendJson(res, 401, { error: 'Sign in to access your downloads.' });
      return true;
    }
    const slug = dlMatch[1];
    const u = ctxSession.user;
    const ownsDirect = Array.isArray(u.owned_product_slugs) && u.owned_product_slugs.includes(slug);
    let authorized = ownsDirect;
    if (!authorized) {
      const paidOrder = await Order.findOne({
        $or: [{ user_id: u._id }, { customer_email: u.email }],
        status: 'paid',
        'items.slug': slug,
      }).lean();
      authorized = Boolean(paidOrder);
    }
    if (!authorized) {
      const activeSub = await Subscription.findOne({
        $or: [{ user_id: u._id }, { customer_email: u.email }],
        status: { $in: [...ACTIVE_SUB_STATUSES] },
      }).lean();
      authorized = Boolean(activeSub);
    }
    if (!authorized) {
      sendJson(res, 403, { error: 'You do not own this product or have an active StreamMochi Club subscription.' });
      return true;
    }

    const allProducts = await getAllRaw();
    const item = allProducts.find((p) => p.slug === slug);
    if (!item) {
      sendJson(res, 404, { error: 'Product not found.' });
      return true;
    }
    const expiresUnix = Math.floor(Date.now() / 1000) + 15 * 60;
    const downloadUrl = downloadSecret
      ? `/api/download/${encodeURIComponent(slug)}?token=${signDownloadToken(slug, expiresUnix, downloadSecret)}`
      : null;

    sendJson(res, 200, {
      slug,
      name: item.name,
      setup_url: `/p/${slug}/setup/`,
      has_private_zip: Boolean(item.private_zip_storage),
      streamelements_share_url: item.streamelements_share_url || null,
      drive_zip_url: item.drive_zip_url || null,
      download_url: downloadUrl,
      expires_at: downloadUrl ? new Date(expiresUnix * 1000).toISOString() : null,
    });
    return true;
  }

  // ---- Admin: Orders, Subscriptions & Revenue Summary ----
  if (pathname === '/api/admin/billing/orders' && req.method === 'GET') {
    const auth = await authorizeAdminOrBearer(req, { publishToken, permission: 'users:read', dbReady });
    if (!auth.ok) {
      sendJson(res, auth.status, { error: auth.error });
      return true;
    }
    if (!dbReady) {
      sendJson(res, 503, { error: 'Database unavailable' });
      return true;
    }
    const [orders, subscriptions] = await Promise.all([
      Order.find().sort({ createdAt: -1 }).limit(100).lean(),
      Subscription.find().sort({ updatedAt: -1 }).limit(100).lean(),
    ]);
    const paidOrders = orders.filter((o) => o.status === 'paid');
    const revenue = paidOrders.reduce((s, o) => s + Number(o.total_usd || 0), 0);
    const activeSubs = subscriptions.filter((s) => ACTIVE_SUB_STATUSES.has(s.status)).length;

    sendJson(res, 200, {
      stats: {
        total_orders: orders.length,
        paid_orders: paidOrders.length,
        paid_revenue_usd: Number(revenue.toFixed(2)),
        active_subscriptions: activeSubs,
      },
      orders: orders.map((o) => ({
        order_ref: o.order_ref,
        customer_email: o.customer_email,
        status: o.status,
        total_usd: o.total_usd,
        discount_usd: o.discount_usd,
        items: o.items,
        created_at: o.createdAt,
        paid_at: o.paid_at,
      })),
      subscriptions: subscriptions.map((s) => ({
        provider_subscription_id: s.provider_subscription_id,
        customer_email: s.customer_email,
        plan_name: s.plan_name,
        status: s.status,
        current_period_end: s.current_period_end,
      })),
    });
    return true;
  }

  // ---- Admin: Map Dodo Product IDs per product ----
  const mapMatch = pathname.match(/^\/api\/admin\/billing\/products\/([a-z0-9][a-z0-9_-]{0,63})$/);
  if (mapMatch && req.method === 'PUT') {
    const auth = await authorizeAdminOrBearer(req, { publishToken, permission: 'catalog:write', dbReady });
    if (!auth.ok) {
      sendJson(res, auth.status, { error: auth.error });
      return true;
    }
    if (!dbReady) {
      sendJson(res, 503, { error: 'Database unavailable' });
      return true;
    }
    let body;
    try {
      body = await readJsonBody(req);
    } catch (err) {
      sendJson(res, err.statusCode || 400, { error: err.message });
      return true;
    }
    const slug = mapMatch[1];
    const dodoProductId = String(body.dodo_product_id || '').trim();
    const dodoAddonId = String(body.dodo_addon_product_id || '').trim();
    const updated = await Product.findOneAndUpdate(
      { slug },
      { $set: { dodo_product_id: dodoProductId, dodo_addon_product_id: dodoAddonId } },
      { returnDocument: 'after' },
    ).lean();
    if (!updated) {
      sendJson(res, 404, { error: 'Product not found' });
      return true;
    }
    if (typeof invalidateCache === 'function') invalidateCache();
    await logAuditEvent({
      actor: auth.user,
      action: 'billing.map_product_id',
      targetType: 'product',
      targetId: slug,
      details: { dodo_product_id: dodoProductId, dodo_addon_product_id: dodoAddonId },
      req,
    });
    sendJson(res, 200, {
      slug,
      dodo_product_id: updated.dodo_product_id,
      dodo_addon_product_id: updated.dodo_addon_product_id,
    });
    return true;
  }

  // ---- Admin: Manually Grant/Revoke product ownership (e.g. Etsy buyer sync) ----
  if (pathname === '/api/admin/billing/grant' && req.method === 'POST') {
    const auth = await authorizeAdminOrBearer(req, { publishToken, permission: 'users:manage', dbReady });
    if (!auth.ok) {
      sendJson(res, auth.status, { error: auth.error });
      return true;
    }
    if (!dbReady) {
      sendJson(res, 503, { error: 'Database unavailable' });
      return true;
    }
    let body;
    try {
      body = await readJsonBody(req);
    } catch (err) {
      sendJson(res, err.statusCode || 400, { error: err.message });
      return true;
    }
    const email = String(body.email || '').trim().toLowerCase();
    const slug = String(body.slug || '').trim();
    const action = body.action === 'revoke' ? 'revoke' : 'grant';
    if (!EMAIL_RE.test(email) || !SLUG_RE.test(slug)) {
      sendJson(res, 400, { error: 'Valid email and product slug are required.' });
      return true;
    }
    const update =
      action === 'revoke'
        ? { $pull: { owned_product_slugs: slug } }
        : { $addToSet: { owned_product_slugs: slug } };
    const updatedUser = await User.findOneAndUpdate({ email }, update, { returnDocument: 'after' }).lean();
    if (!updatedUser) {
      sendJson(res, 404, { error: `No user found with email ${email}.` });
      return true;
    }
    await logAuditEvent({
      actor: auth.user,
      action: `billing.manual_${action}`,
      targetType: 'user',
      targetId: String(updatedUser._id),
      details: { email, slug },
      req,
    });
    sendJson(res, 200, {
      email,
      action,
      slug,
      owned_product_slugs: updatedUser.owned_product_slugs,
    });
    return true;
  }

  return false;
}
