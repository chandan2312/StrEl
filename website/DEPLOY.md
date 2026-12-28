# Deploying `streamochi.com` to Your VPS (Fast Live Launch for Dodo Payments)

Streamochi runs as a single lightweight Node.js ESM server (`scripts/serve.mjs`) with live MongoDB Atlas SSR, zero-rebuild updates, legal pages, SEO feeds, and Dodo Payments billing.

## 1. Point DNS to Your VPS
In your DNS provider (Cloudflare, Namecheap, GoDaddy, etc.):
- `A` record `@` → `<YOUR_VPS_IP>`
- `A` record `www` → `<YOUR_VPS_IP>` (or `CNAME` → `streamochi.com`)

## 2. Copy Project & Create `.env` on VPS
Upload the contents of `r:\StrEl\website` to `/var/www/streamochi` (never commit `.env`!), then create `/var/www/streamochi/.env`:

```env
NODE_ENV=production
HOST=127.0.0.1
PORT=4173

# MongoDB Atlas (rotate the password shared in chat before going live!)
MONGODB_URI=mongodb+srv://<NEW_USER>:<NEW_PASS>@<CLUSTER>.mongodb.net/Streamochi

# Strong random secrets (generate with: node -e "console.log(require('crypto').randomBytes(32).toString('hex'))")
STREAMMOCHI_PUBLISH_TOKEN=<random-64-hex>
STREAMMOCHI_DOWNLOAD_SECRET=<random-64-hex>

# Add once Dodo Payments approves your application (use test first, then live)
DODO_PAYMENTS_ENV=test
DODO_PAYMENTS_API_KEY=
DODO_PAYMENTS_WEBHOOK_KEY=
DODO_CLUB_PRODUCT_ID=
DODO_RETURN_URL=https://streamochi.com/profile/?checkout=success

# Cloudflare R2 (optional now; fill when switching images to cdn.streamochi.com)
R2_ACCOUNT_ID=
R2_ACCESS_KEY_ID=
R2_SECRET_ACCESS_KEY=
R2_BUCKET=streamochi-media
R2_PRIVATE_BUCKET=
R2_PUBLIC_BASE_URL=https://cdn.streamochi.com
```

> Make sure MongoDB Atlas **Network Access** allows your VPS's outbound IP address.

## 3A. Run with PM2 (Fastest on Ubuntu/Debian VPS — ~2 minutes)

```bash
cd /var/www/streamochi
npm ci --omit=dev
npm run build
npm install -g pm2
pm2 start ecosystem.config.cjs
pm2 save
pm2 startup
```

Verify locally on the VPS:
```bash
curl http://127.0.0.1:4173/api/health
```

## 3B. Or Run with Docker

```bash
cd /var/www/streamochi
docker build -t streamochi .
docker run -d --name streamochi --restart unless-stopped \
  --env-file .env \
  -p 127.0.0.1:4173:4173 \
  streamochi
```

## 4. Instant HTTPS with Caddy (Recommended — Auto SSL in 10 Seconds)

```caddyfile
streamochi.com {
    reverse_proxy 127.0.0.1:4173
    encode gzip zstd
}

www.streamochi.com {
    redir https://streamochi.com{uri} permanent
}
```

Reload Caddy: `sudo systemctl reload caddy`

*(Or Nginx + Certbot: `proxy_pass http://127.0.0.1:4173; proxy_set_header Host $host; proxy_set_header X-Forwarded-Proto $scheme; proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;`)*

## 5. Create Your Owner Admin Account

```bash
cd /var/www/streamochi
npm run admin:create -- hello@streamochi.com "YourStrongPassword123!" "Streamochi Owner"
```

## 6. Dodo Payments Verification Checklist (Confirm All HTTP 200)
- `https://streamochi.com/`
- `https://streamochi.com/p/clover/`
- `https://streamochi.com/privacy/`
- `https://streamochi.com/terms/`
- `https://streamochi.com/refunds/`
- `https://streamochi.com/license/`
- `https://streamochi.com/contact/`
- `https://streamochi.com/api/health`
- Email forwarding active for `hello@streamochi.com` (e.g., Cloudflare Email Routing for free)

## 7. After Dodo Approval
1. Paste `DODO_PAYMENTS_API_KEY`, `DODO_PAYMENTS_WEBHOOK_KEY`, and set `DODO_PAYMENTS_ENV=live` in `.env`, then `pm2 restart streamochi`.
2. Add webhook URL `https://streamochi.com/api/webhooks/dodo` in Dodo Dashboard (`payment.*`, `refund.succeeded`, `subscription.*`).
3. Open `https://streamochi.com/admin/` → **Billing & Dodo** and map each product's `pdt_...` ID.
