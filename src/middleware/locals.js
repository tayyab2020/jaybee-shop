const { getSettings } = require('../lib/settings');
const catalog = require('../lib/catalog');
const cart = require('../lib/cart');
const util = require('../lib/util');
const { swatch, isLight } = require('../lib/colours');
const config = require('../config');
const mailer = require('../lib/mailer');
const integrations = require('../lib/integrations');

module.exports = async function locals(req, res, next) {
  try {
    await integrations.refresh();
    res.locals.settings = await getSettings();
    res.locals.nav = req.path.startsWith('/admin') ? [] : await catalog.categoryTree();
    res.locals.cartCount = req.session ? cart.count(req) : 0;
    res.locals.currentPath = req.path;
    res.locals.query = req.query;
    res.locals.mailEnabled = mailer.enabled();
    res.locals.siteUrl = config.siteUrl;
    res.locals.money = util.money;
    res.locals.moneyShort = util.moneyShort;
    res.locals.formatDate = util.formatDate;
    res.locals.swatch = swatch;
    res.locals.isLight = isLight;
    res.locals.brand = {
      logo: res.locals.settings.logo_url || '/static/img/brand/logo-horizontal.png',
      icon: res.locals.settings.icon_url || '/static/img/brand/icon-512.png',
      customIcon: !!res.locals.settings.icon_url,
    };
    res.locals.themeClass = res.locals.settings.theme === 'global' ? 'theme-global' : '';
    res.locals.themeColour = res.locals.settings.theme === 'global' ? '#1c272b' : '#0b2b66';
    res.locals.title = '';
    res.locals.metaDescription = '';
    res.locals.canonical = config.siteUrl + req.path;
    res.locals.flash = req.session ? req.session.flash || null : null;
    if (req.session) delete req.session.flash;
    next();
  } catch (err) {
    next(err);
  }
};
