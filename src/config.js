require('dotenv').config();

const env = process.env;

const config = {
  env: env.NODE_ENV || 'development',
  isProd: env.NODE_ENV === 'production',
  port: Number(env.PORT) || 3000,
  siteUrl: (env.SITE_URL || 'http://localhost:3000').replace(/\/$/, ''),
  databaseUrl: env.DATABASE_URL || 'postgres://localhost/jaybee_shop',
  sessionSecret: env.SESSION_SECRET || 'dev-only-secret',
  // Payment keys and SMTP settings (STRIPE_*, PAYPAL_*, SMTP_*, MAIL_FROM, ADMIN_NOTIFY_EMAIL,
  // ENABLE_TEST_PAYMENT) are read by src/lib/integrations.js, where admin can override them.
};

if (config.isProd && config.sessionSecret === 'dev-only-secret') {
  throw new Error('SESSION_SECRET must be set in production');
}

module.exports = config;
