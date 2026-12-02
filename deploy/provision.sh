#!/usr/bin/env bash
# One-time server setup for Jaybee Shop on Ubuntu 24.04.
# Installs Node.js 22, PostgreSQL, Nginx, PM2, Certbot and a firewall.
# Safe to re-run: each step checks whether it has already been done.
set -euo pipefail
export DEBIAN_FRONTEND=noninteractive

APP_USER=jaybee
APP_DIR=/var/www/jaybee-shop
DB_NAME=jaybee_shop
DB_USER=jaybee
SECRETS=/root/jaybee-secrets.env

echo "==> Base packages"
apt-get update -qq
apt-get install -y -qq curl ca-certificates gnupg git ufw nginx postgresql postgresql-contrib \
  certbot python3-certbot-nginx >/dev/null

echo "==> Node.js 22"
if ! command -v node >/dev/null || ! node -v | grep -q '^v22'; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash - >/dev/null
  apt-get install -y -qq nodejs >/dev/null
fi
node -v
command -v pm2 >/dev/null || npm install -g pm2 --silent

echo "==> App user"
id -u "$APP_USER" >/dev/null 2>&1 || useradd --system --create-home --shell /bin/bash "$APP_USER"
mkdir -p "$APP_DIR"
chown -R "$APP_USER:$APP_USER" "$APP_DIR"

echo "==> PostgreSQL"
systemctl enable --now postgresql >/dev/null
if [ ! -f "$SECRETS" ]; then
  DB_PASS=$(openssl rand -hex 24)
  SESSION_SECRET=$(openssl rand -hex 32)
  umask 077
  cat > "$SECRETS" <<EOF
DB_PASS=$DB_PASS
SESSION_SECRET=$SESSION_SECRET
EOF
fi
# shellcheck disable=SC1090
source "$SECRETS"
sudo -u postgres psql -tAc "SELECT 1 FROM pg_roles WHERE rolname='$DB_USER'" | grep -q 1 \
  || sudo -u postgres psql -qc "CREATE ROLE $DB_USER LOGIN PASSWORD '$DB_PASS'"
sudo -u postgres psql -tAc "SELECT 1 FROM pg_database WHERE datname='$DB_NAME'" | grep -q 1 \
  || sudo -u postgres createdb -O "$DB_USER" "$DB_NAME"

echo "==> PM2 startup on boot"
pm2 startup systemd -u "$APP_USER" --hp "/home/$APP_USER" >/dev/null

echo "==> Firewall"
ufw allow OpenSSH >/dev/null
ufw allow 'Nginx Full' >/dev/null
ufw --force enable >/dev/null
ufw status | head -1

echo "==> Nginx"
rm -f /etc/nginx/sites-enabled/default
systemctl enable --now nginx >/dev/null
echo "PROVISION_DONE"
