-- Jaybee Shop schema. Idempotent: safe to run on every deploy.
-- All money is stored in pence (integers). Selling prices include VAT; cost prices exclude VAT.

CREATE TABLE IF NOT EXISTS categories (
  id            SERIAL PRIMARY KEY,
  parent_id     INTEGER REFERENCES categories(id) ON DELETE SET NULL,
  name          TEXT NOT NULL,
  slug          TEXT NOT NULL UNIQUE,
  description   TEXT NOT NULL DEFAULT '',
  image_url     TEXT,
  sort_order    INTEGER NOT NULL DEFAULT 0,
  is_active     BOOLEAN NOT NULL DEFAULT TRUE,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS products (
  id               SERIAL PRIMARY KEY,
  category_id      INTEGER REFERENCES categories(id) ON DELETE SET NULL,
  name             TEXT NOT NULL,
  slug             TEXT NOT NULL UNIQUE,
  subtitle         TEXT NOT NULL DEFAULT '',
  description      TEXT NOT NULL DEFAULT '',
  features         JSONB NOT NULL DEFAULT '[]',
  whats_included   TEXT NOT NULL DEFAULT '',
  size_guide       JSONB NOT NULL DEFAULT '[]',
  care             TEXT NOT NULL DEFAULT '',
  option_names     JSONB NOT NULL DEFAULT '[]',
  placeholder_kind TEXT NOT NULL DEFAULT 'folded',
  is_active        BOOLEAN NOT NULL DEFAULT TRUE,
  is_featured      BOOLEAN NOT NULL DEFAULT FALSE,
  meta_title       TEXT NOT NULL DEFAULT '',
  meta_description TEXT NOT NULL DEFAULT '',
  sort_order       INTEGER NOT NULL DEFAULT 0,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS products_category_idx ON products(category_id);

CREATE TABLE IF NOT EXISTS product_images (
  id          SERIAL PRIMARY KEY,
  product_id  INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  url         TEXT NOT NULL,
  thumb_url   TEXT NOT NULL,
  alt         TEXT NOT NULL DEFAULT '',
  colour      TEXT,            -- optional: show this image when this colour is selected
  sort_order  INTEGER NOT NULL DEFAULT 0,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS product_images_product_idx ON product_images(product_id);

CREATE TABLE IF NOT EXISTS variants (
  id                   SERIAL PRIMARY KEY,
  product_id           INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  sku                  TEXT NOT NULL UNIQUE,
  option1              TEXT,
  option2              TEXT,
  option3              TEXT,
  price_pence          INTEGER NOT NULL CHECK (price_pence >= 0),
  compare_at_pence     INTEGER CHECK (compare_at_pence >= 0),
  cost_pence           INTEGER CHECK (cost_pence >= 0),
  stock                INTEGER NOT NULL DEFAULT 0,
  low_stock_threshold  INTEGER NOT NULL DEFAULT 5,
  weight_grams         INTEGER,
  is_active            BOOLEAN NOT NULL DEFAULT TRUE,
  sort_order           INTEGER NOT NULL DEFAULT 0,
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS variants_product_idx ON variants(product_id);

CREATE TABLE IF NOT EXISTS admins (
  id             SERIAL PRIMARY KEY,
  email          TEXT NOT NULL UNIQUE,
  name           TEXT NOT NULL DEFAULT '',
  password_hash  TEXT NOT NULL,
  last_login_at  TIMESTAMPTZ,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS orders (
  id               SERIAL PRIMARY KEY,
  order_number     TEXT NOT NULL UNIQUE,
  access_key       TEXT NOT NULL,
  status           TEXT NOT NULL DEFAULT 'pending',
    -- pending | processing | dispatched | delivered | cancelled | refunded
  payment_status   TEXT NOT NULL DEFAULT 'unpaid',
    -- unpaid | paid | refunded | failed
  payment_method   TEXT NOT NULL DEFAULT '',
  payment_ref      TEXT,
  email            TEXT NOT NULL,
  phone            TEXT NOT NULL DEFAULT '',
  first_name       TEXT NOT NULL,
  last_name        TEXT NOT NULL,
  address1         TEXT NOT NULL,
  address2         TEXT NOT NULL DEFAULT '',
  city             TEXT NOT NULL,
  county           TEXT NOT NULL DEFAULT '',
  postcode         TEXT NOT NULL,
  country          TEXT NOT NULL DEFAULT 'GB',
  shipping_method  TEXT NOT NULL DEFAULT 'standard',
  shipping_label   TEXT NOT NULL DEFAULT '',
  subtotal_pence   INTEGER NOT NULL,
  shipping_pence   INTEGER NOT NULL DEFAULT 0,
  total_pence      INTEGER NOT NULL,
  customer_note    TEXT NOT NULL DEFAULT '',
  admin_note       TEXT NOT NULL DEFAULT '',
  carrier          TEXT NOT NULL DEFAULT '',
  tracking_number  TEXT NOT NULL DEFAULT '',
  stock_deducted   BOOLEAN NOT NULL DEFAULT FALSE,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  paid_at          TIMESTAMPTZ,
  dispatched_at    TIMESTAMPTZ,
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS orders_status_idx ON orders(status);
CREATE INDEX IF NOT EXISTS orders_created_idx ON orders(created_at DESC);
CREATE INDEX IF NOT EXISTS orders_email_idx ON orders(lower(email));

CREATE TABLE IF NOT EXISTS order_items (
  id                SERIAL PRIMARY KEY,
  order_id          INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id        INTEGER REFERENCES products(id) ON DELETE SET NULL,
  variant_id        INTEGER REFERENCES variants(id) ON DELETE SET NULL,
  product_name      TEXT NOT NULL,
  variant_label     TEXT NOT NULL DEFAULT '',
  sku               TEXT NOT NULL DEFAULT '',
  unit_price_pence  INTEGER NOT NULL,
  quantity          INTEGER NOT NULL CHECK (quantity > 0),
  line_total_pence  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS order_items_order_idx ON order_items(order_id);

CREATE TABLE IF NOT EXISTS order_events (
  id          SERIAL PRIMARY KEY,
  order_id    INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  message     TEXT NOT NULL,
  admin_id    INTEGER REFERENCES admins(id) ON DELETE SET NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS order_events_order_idx ON order_events(order_id);

CREATE TABLE IF NOT EXISTS stock_movements (
  id           SERIAL PRIMARY KEY,
  variant_id   INTEGER NOT NULL REFERENCES variants(id) ON DELETE CASCADE,
  change       INTEGER NOT NULL,
  stock_after  INTEGER NOT NULL,
  reason       TEXT NOT NULL,
  order_id     INTEGER REFERENCES orders(id) ON DELETE SET NULL,
  admin_id     INTEGER REFERENCES admins(id) ON DELETE SET NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS stock_movements_variant_idx ON stock_movements(variant_id, created_at DESC);

CREATE TABLE IF NOT EXISTS settings (
  key    TEXT PRIMARY KEY,
  value  JSONB NOT NULL
);

CREATE TABLE IF NOT EXISTS contact_messages (
  id          SERIAL PRIMARY KEY,
  name        TEXT NOT NULL,
  email       TEXT NOT NULL,
  order_number TEXT NOT NULL DEFAULT '',
  message     TEXT NOT NULL,
  is_read     BOOLEAN NOT NULL DEFAULT FALSE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS session (
  sid     VARCHAR NOT NULL PRIMARY KEY,
  sess    JSON NOT NULL,
  expire  TIMESTAMP(6) NOT NULL
);
CREATE INDEX IF NOT EXISTS session_expire_idx ON session(expire);
