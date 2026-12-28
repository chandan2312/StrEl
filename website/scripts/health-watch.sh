#!/usr/bin/env bash
set -euo pipefail

# Lightweight VPS Health Watchdog (add to crontab: */5 * * * * /var/www/streamochi/scripts/health-watch.sh)
HEALTH_URL="${HEALTH_URL:-http://127.0.0.1:4173/api/health}"
LOG_FILE="${LOG_FILE:-/var/log/streamochi-health.log}"

if ! curl -fsS --max-time 6 "$HEALTH_URL" >/dev/null 2>&1; then
  echo "$(date -u +%Y-%m-%dT%H:%M:%SZ) WARN health check failed -> restarting pm2 streamochi" >> "$LOG_FILE" 2>&1 || true
  pm2 restart streamochi >/dev/null 2>&1 || true
fi
