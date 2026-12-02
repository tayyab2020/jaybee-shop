const path = require('path');
const express = require('express');
const session = require('express-session');
const PgSession = require('connect-pg-simple')(session);
const helmet = require('helmet');
const compression = require('compression');
const morgan = require('morgan');
const layouts = require('express-ejs-layouts');

const config = require('./config');
const db = require('./db');
const csrf = require('./lib/csrf');
const locals = require('./middleware/locals');

const app = express();
app.set('trust proxy', 1);
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, '..', 'views'));
app.set('layout', 'layouts/shop');
app.disable('x-powered-by');

app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com'],
        imgSrc: ["'self'", 'data:', 'blob:'],
        connectSrc: ["'self'"],
        // Checkout forms post to us, then redirect to the payment provider; browsers apply form-action to that redirect.
        formAction: ["'self'", 'https://checkout.stripe.com', 'https://www.paypal.com', 'https://www.sandbox.paypal.com'],
        frameAncestors: ["'self'"],
        upgradeInsecureRequests: config.isProd ? [] : null,
      },
    },
    crossOriginEmbedderPolicy: false,
  })
);
app.use(compression());
app.use(morgan(config.isProd ? 'combined' : 'dev', { skip: (req) => req.path.startsWith('/static') || req.path.startsWith('/ph/') }));

// Stripe webhooks need the raw body, so this goes before the body parsers.
app.post('/webhooks/stripe', express.raw({ type: 'application/json', limit: '1mb' }), require('./routes/webhooks').stripe);

app.use('/static', express.static(path.join(__dirname, '..', 'public'), { maxAge: config.isProd ? '7d' : 0 }));
app.use('/uploads', express.static(path.join(__dirname, '..', 'public', 'uploads'), { maxAge: '30d', fallthrough: false }));
app.get('/favicon.ico', async (req, res, next) => {
  try {
    const { icon_url: icon } = await require('./lib/settings').getSettings();
    if (icon) return res.redirect(302, icon);
    res.sendFile(path.join(__dirname, '..', 'public', 'img', 'brand', 'favicon.ico'), { maxAge: '1d' });
  } catch (e) {
    next(e);
  }
});

app.use(express.urlencoded({ extended: false, limit: '4mb', parameterLimit: 50000 }));
app.use(express.json({ limit: '1mb' }));

app.use(
  session({
    store: new PgSession({ pool: db.pool, tableName: 'session', createTableIfMissing: false, pruneSessionInterval: 3600 }),
    name: 'jb.sid',
    secret: config.sessionSecret,
    resave: false,
    saveUninitialized: false,
    rolling: true,
    cookie: { httpOnly: true, sameSite: 'lax', secure: config.isProd, maxAge: 1000 * 60 * 60 * 24 * 30 },
  })
);

app.use(layouts);
app.use(locals);

// Multipart admin forms (image uploads) are parsed by multer inside the route, then checked for CSRF there.
app.use((req, res, next) => (req.is('multipart/form-data') ? next() : csrf(req, res, next)));

app.use('/admin', require('./routes/admin'));
app.use('/cart', require('./routes/cart'));
app.use('/checkout', require('./routes/checkout'));
app.use('/', require('./routes/shop'));

app.use((req, res) => {
  res.status(404).render('error', { title: 'Page not found', status: 404, message: "We couldn't find that page. It may have moved, or the link may be out of date." });
});

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  const status = err.status || 500;
  if (status >= 500) console.error(err);
  const message = status >= 500 ? 'Something went wrong on our side. Please try again in a moment.' : err.message;
  if (req.xhr || req.accepts(['html', 'json']) === 'json') return res.status(status).json({ error: message });
  res.status(status).render('error', { title: status === 403 ? 'Please try again' : 'Something went wrong', status, message, layout: req.originalUrl.startsWith('/admin') && req.session && req.session.adminId ? 'layouts/admin' : 'layouts/shop' });
});

if (require.main === module) {
  app.listen(config.port, '127.0.0.1', () => console.log(`Jaybee Shop listening on http://127.0.0.1:${config.port}`));
}

module.exports = app;
