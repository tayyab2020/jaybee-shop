require('dotenv').config();

const env = process.env;

const config = {
  env: env.NODE_ENV || 'development',
  isProd: env.NODE_ENV === 'production',
  port: Number(env.PORT) || 3000,
  siteUrl: (env.SITE_URL || 'http://localhost:3000').replace(/\/$/, ''),
  databaseUrl: env.DATABASE_URL || 'postgres://localhost/jaybee_shop',
  sessionSecret: env.SESSION_SECRET || 'dev-only-secret',
  stripe: {
    secretKey: env.STRIPE_SECRET_KEY || '',
    webhookSecret: env.STRIPE_WEBHOOK_SECRET || '',
  },
  paypal: {
    clientId: env.PAYPAL_CLIENT_ID || '',
    clientSecret: env.PAYPAL_CLIENT_SECRET || '',
    mode: env.PAYPAL_MODE === 'live' ? 'live' : 'sandbox',
  },
  smtp: {
    host: env.SMTP_HOST || '',
    port: Number(env.SMTP_PORT) || 587,
    user: env.SMTP_USER || '',
    pass: env.SMTP_PASS || '',
    from: env.MAIL_FROM || 'Jaybee Shop <orders@jaybeeshop.co.uk>',
  },
  adminNotifyEmail: env.ADMIN_NOTIFY_EMAIL || '',
  enableTestPayment: env.ENABLE_TEST_PAYMENT === 'true',
};

if (config.isProd && config.sessionSecret === 'dev-only-secret') {
  throw new Error('SESSION_SECRET must be set in production');
}

module.exports = config;
