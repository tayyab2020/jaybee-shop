// Per-session CSRF token, checked on every state-changing request.
const { randomToken, safeEqual } = require('./util');

function csrf(req, res, next) {
  if (!req.session.csrf) req.session.csrf = randomToken(24);
  res.locals.csrfToken = req.session.csrf;
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const sent = (req.body && req.body._csrf) || req.get('x-csrf-token') || '';
  if (sent && safeEqual(sent, req.session.csrf)) return next();
  const err = new Error('Your session expired. Please go back, refresh the page and try again.');
  err.status = 403;
  return next(err);
}

module.exports = csrf;
