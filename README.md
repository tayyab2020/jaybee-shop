# Jaybee Shop

UK bedding and home textiles store built with Node.js (Express, EJS) and PostgreSQL. It includes the storefront, Stripe and PayPal checkout, and an admin panel for orders, products, inventory and settings.

One codebase runs two independent websites:

| Site | Server | Look |
|---|---|---|
| [jaybeeglobal.co.uk](https://jaybeeglobal.co.uk) | Hostinger VPS (SSH alias `jaybee-new`) | JayBee Global logo, charcoal/teal/gold theme |
| [jaybeeshop.co.uk](https://jaybeeshop.co.uk) | Original VPS (SSH alias `jaybee`) | Jaybee Shop logo, navy/orange theme |

Both sites deploy from this repository's `main` branch. Everything that differs between them is kept on each server, outside git:

- **`.env`:** the domain (`SITE_URL`), database password, session secret, payment keys and email settings.
- **Database:** products, prices, stock, orders, and the settings for store name, logo, site icon and colour theme.
- **`public/uploads/`:** product photos, the logo and the site icon.
- **Nginx and SSL:** each server's own config.

## Features

**Storefront**
- A category menu with sub-categories, filters for size and colour, sorting and search.
- Product pages with size, colour, tog or pack options. The price, stock and photos update for the selected option; colour-tagged photos follow the chosen colour; combinations that aren't sold are greyed out.
- Basket, one-page checkout, order confirmation and order tracking.
- Delivery, returns, size guide, FAQ, privacy and terms pages, plus a contact form.
- SEO: product schema markup, a sitemap, `robots.txt` and canonical URLs.

**Admin (`/admin`)**
- **Dashboard:** sales, orders to dispatch, low-stock alerts and setup status.
- **Orders:** filter by status and search. Mark orders paid, dispatched, delivered, cancelled or refunded, add a carrier and tracking number, print a packing slip and keep an internal note. Every change is logged.
- **Products:** All / Live / Hidden tabs with pagination. Edit details, options and a variant grid (SKU, price, was-price, cost, stock, low-stock level). Upload photos (auto-resized to WebP) and tag each with a colour.
- **Inventory:** edit stock and prices in bulk, with a stock movement history and a CSV export.
- **Settings:** store details, delivery prices, free-delivery threshold, homepage text and image, the **logo**, the **site icon** and the **colour theme**.
- **Categories and messages:** manage categories and read contact-form messages.

**Stock rules:** stock is deducted when payment is confirmed. It is returned automatically when an order is cancelled or refunded (this can be switched off per change).

## Deploying changes

1. Commit and push to `main`.
2. Deploy to each site:

```bash
ssh jaybee-new 'bash /var/www/jaybee-shop/deploy/deploy.sh'   # jaybeeglobal.co.uk
ssh jaybee     'bash /var/www/jaybee-shop/deploy/deploy.sh'   # jaybeeshop.co.uk
```

[deploy/deploy.sh](deploy/deploy.sh) pulls `main` from GitHub, installs dependencies, runs database migrations (which are safe to repeat), reloads the app and checks that it responds. To deploy another branch, pass its name: `deploy.sh my-branch`.

## Server layout (same on both servers)

| What | Where |
|---|---|
| App code (a git checkout of this repo) | `/var/www/jaybee-shop`, owned by the `jaybee` user |
| Site config and secrets | `/var/www/jaybee-shop/.env` |
| Process manager | PM2, running as `jaybee` (`sudo -u jaybee pm2 status`, `sudo -u jaybee pm2 logs jaybee-shop`) |
| Web server | Nginx at `/etc/nginx/sites-available/jaybee-shop`; HTTPS by Let's Encrypt, auto-renewed |
| Database | PostgreSQL database `jaybee_shop`, user `jaybee` |
| Uploaded images | `/var/www/jaybee-shop/public/uploads` |
| Database backups | `/var/backups/jaybee`, taken nightly and kept for 14 days |

## Setting up a new server

1. Point the domain's A record at the server.
2. As root, run [deploy/provision.sh](deploy/provision.sh). It installs Node.js 22, PostgreSQL, Nginx, PM2, Certbot and the firewall.
3. Clone this repo to `/var/www/jaybee-shop`.
4. Create `.env` from [.env.example](.env.example), using the database password and session secret from `/root/jaybee-secrets.env` and setting `SITE_URL` to the domain.
5. Set up Nginx: `sed 's/DOMAIN/example.co.uk/g' deploy/nginx-jaybee-shop.conf > /etc/nginx/sites-available/jaybee-shop`, link it into `sites-enabled`, then run `certbot --nginx -d example.co.uk -d www.example.co.uk --redirect`.
6. Run `bash deploy/deploy.sh`, then `sudo -u jaybee node src/scripts/create-admin.js you@example.com "Name"`.
7. Load products: `sudo -u jaybee node src/scripts/import-products.js data/amazon-import.json --hide-others`.

## Products

The live range comes from the supplier's Amazon storefront: 63 listings, grouped into 27 products with 192 options. The data is in [data/amazon-import.json](data/amazon-import.json). Prices are the Amazon prices on 2 December 2026, SKUs are the Amazon ASINs, and stock started at 20 per option.

The importer is [src/scripts/import-products.js](src/scripts/import-products.js). Run it on a server:

```bash
cd /var/www/jaybee-shop
sudo -u jaybee node src/scripts/import-products.js data/amazon-import.json [--hide-others] [--update] [--reimage] [--dry-run]
```

- By default it only adds products that don't exist yet, so edits made in admin are kept.
- `--update` refreshes text, options and prices and adds new options. It never changes stock.
- `--reimage` (used with `--update`) downloads every product's photos again.
- `--hide-others` hides products that aren't in the file. They're hidden, not deleted.

The original PDF catalogue products are in [src/data/catalog.js](src/data/catalog.js) (`npm run seed`). On both live sites they are hidden.

## Going live with payments

Edit `/var/www/jaybee-shop/.env` on each server, then restart with `sudo -u jaybee pm2 restart jaybee-shop --update-env`.

**Stripe**
1. In the Stripe dashboard, go to **Developers → API keys** and copy the secret key into `STRIPE_SECRET_KEY`. Use `sk_test_...` while testing and `sk_live_...` to go live.
2. Go to **Developers → Webhooks → Add endpoint**. Set the URL to `https://<domain>/webhooks/stripe`, select the events `checkout.session.completed` and `checkout.session.async_payment_succeeded`, then copy the signing secret into `STRIPE_WEBHOOK_SECRET`. Each site needs its own endpoint.
3. Stripe Checkout shows Apple Pay and Google Pay automatically on supported devices once they are enabled in **Settings → Payment methods**.

**PayPal**
1. At developer.paypal.com, go to **Apps & Credentials** and create an app.
2. Copy the Client ID and Secret into `PAYPAL_CLIENT_ID` and `PAYPAL_CLIENT_SECRET`.
3. Set `PAYPAL_MODE=sandbox` for testing, and `live` (with live credentials) to go live.

**Order emails (optional):** fill in the `SMTP_*` settings and set `ADMIN_NOTIFY_EMAIL` to get an email for each new order.

**Test payments:** `ENABLE_TEST_PAYMENT=true` adds a "Test payment (no charge)" option at checkout. Keep it set to `false` on live sites.

## Useful commands (on a server)

```bash
# Create an admin, or reset an admin's password (prints a new password)
cd /var/www/jaybee-shop && sudo -u jaybee node src/scripts/create-admin.js someone@example.com "Name"

# Logs
sudo -u jaybee pm2 logs jaybee-shop --lines 100

# Restore a database backup
sudo -u postgres pg_restore --clean --no-owner --role=jaybee -d jaybee_shop /var/backups/jaybee/<file>.dump
```

## Local development

```bash
cp .env.example .env    # set DATABASE_URL to a local PostgreSQL, NODE_ENV=development
npm install
npm run migrate && npm run seed
npm run create-admin -- you@example.com "Your Name"
npm run dev             # http://localhost:3000
```
