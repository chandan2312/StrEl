#!/usr/bin/env bash
set -euo pipefail

# Streamochi One-Shot Ubuntu/Debian VPS Bootstrap Script
# Usage: sudo bash vps-setup.sh streamochi.com
# Safe to re-run for updates! Never overwrites an existing .env file.

DOMAIN="${1:-streamochi.com}"
APP_DIR="/var/www/streamochi"
PORT="${PORT:-4173}"

if [[ "$(id -u)" -ne 0 ]]; then
  echo "Please run as root or with sudo: sudo bash $0 $DOMAIN"
  exit 1
fi

echo "==> [1/5] Installing Node.js 22, Caddy, and PM2..."
apt-get update -y
apt-get install -y curl ca-certificates gnupg debian-keyring debian-archive-keyring apt-transport-https git

if ! command -v node >/dev/null 2>&1 || [[ "$(node -v | cut -d. -f1 | tr -d v)" -lt 20 ]]; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
fi

if ! command -v pm2 >/dev/null 2>&1; then
  npm install -g pm2
fi

if ! command -v caddy >/dev/null 2>&1; then
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | tee /etc/apt/sources.list.d/caddy-stable.list >/dev/null
  apt-get update -y
  apt-get install -y caddy
fi

echo "==> [2/5] Preparing $APP_DIR..."
mkdir -p "$APP_DIR"
if [[ ! -f "$APP_DIR/package.json" ]]; then
  echo "ERROR: $APP_DIR/package.json not found."
  echo "Clone the repo into $APP_DIR first (see DEPLOY.md), then re-run this script."
  exit 1
fi

echo "==> [3/5] Installing dependencies & building /dist..."
cd "$APP_DIR"
npm ci --omit=dev
npm run build

if [[ ! -f "$APP_DIR/.env" ]]; then
  cp "$APP_DIR/.env.example" "$APP_DIR/.env"
  PUB_TOK="$(node -e "console.log(require('crypto').randomBytes(32).toString('hex'))")"
  DL_SEC="$(node -e "console.log(require('crypto').randomBytes(32).toString('hex'))")"
  sed -i "s|^STREAMMOCHI_PUBLISH_TOKEN=.*|STREAMMOCHI_PUBLISH_TOKEN=${PUB_TOK}|" "$APP_DIR/.env"
  sed -i "s|^STREAMMOCHI_DOWNLOAD_SECRET=.*|STREAMMOCHI_DOWNLOAD_SECRET=${DL_SEC}|" "$APP_DIR/.env"
  echo "NOTE: Created $APP_DIR/.env with fresh random tokens."
  echo "      Add your rotated MONGODB_URI in $APP_DIR/.env and run: pm2 restart streamochi"
fi

echo "==> [4/5] Starting Streamochi with PM2..."
pm2 startOrRestart "$APP_DIR/ecosystem.config.cjs" --update-env
pm2 save
pm2 startup systemd -u root --hp /root >/dev/null 2>&1 || true

echo "==> [5/5] Configuring Caddy auto-HTTPS for $DOMAIN..."
cat > /etc/caddy/Caddyfile <<EOF
${DOMAIN} {
    reverse_proxy 127.0.0.1:${PORT}
    encode gzip zstd
}

www.${DOMAIN} {
    redir https://${DOMAIN}{uri} permanent
}
EOF

if command -v ufw >/dev/null 2>&1 && ufw status | grep -q "Status: active"; then
  ufw allow 80/tcp >/dev/null
  ufw allow 443/tcp >/dev/null
fi

caddy validate --config /etc/caddy/Caddyfile
systemctl enable --now caddy
systemctl reload caddy

sleep 2
echo "==> Health check:"
curl -fsS "http://127.0.0.1:${PORT}/api/health" || true
echo ""
echo "DONE! Once DNS A records point to this VPS, https://${DOMAIN}/ will serve live SSL automatically."
