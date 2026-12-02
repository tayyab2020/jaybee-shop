#!/usr/bin/env bash
# Deploys the latest code from GitHub to this server. Run as root on either server:
#
#   bash /var/www/jaybee-shop/deploy/deploy.sh          # deploy main
#   bash /var/www/jaybee-shop/deploy/deploy.sh my-branch
#
# Site-specific things are NOT in the repo and are left untouched:
#   .env (domain, database, payment keys), public/uploads (images), the database
#   (products, settings, logo, colour theme) and the Nginx/SSL config.
set -euo pipefail

# Everything runs inside main() so bash has read the whole script before
# `git reset` replaces this file with the new version.
main() {
  local APP_DIR=/var/www/jaybee-shop
  local BRANCH="${1:-main}"
  local AS="sudo -u jaybee -H"

  cd "$APP_DIR"
  chown -R jaybee:jaybee "$APP_DIR"

  echo "==> Fetching $BRANCH from GitHub"
  $AS git -C "$APP_DIR" fetch --quiet origin "$BRANCH"
  local before after
  before=$($AS git -C "$APP_DIR" rev-parse --short HEAD 2>/dev/null || echo none)
  $AS git -C "$APP_DIR" reset --quiet --hard FETCH_HEAD
  after=$($AS git -C "$APP_DIR" rev-parse --short HEAD)
  echo "    $before -> $after ($($AS git -C "$APP_DIR" log -1 --format=%s))"

  echo "==> Installing dependencies and migrating the database"
  $AS bash -lc "cd $APP_DIR && mkdir -p logs public/uploads && npm ci --omit=dev --no-audit --no-fund --loglevel=error && npm run migrate --silent"

  echo "==> Restarting the app"
  $AS bash -lc "cd $APP_DIR && (pm2 describe jaybee-shop >/dev/null 2>&1 && pm2 reload ecosystem.config.js --update-env || pm2 start ecosystem.config.js) >/dev/null && pm2 save >/dev/null"

  sleep 2
  local code
  code=$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:3000/ || true)
  if [ "$code" = "200" ]; then echo "DEPLOY_DONE $after (health check OK)"; else echo "DEPLOY_WARNING: health check returned $code - see: sudo -u jaybee pm2 logs jaybee-shop"; exit 1; fi
}

main "$@"
exit
