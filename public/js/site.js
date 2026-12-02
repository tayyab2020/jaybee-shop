(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var gbp = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' });
  var money = function (p) { return gbp.format(p / 100); };

  // ---------- Mobile menu ----------
  var nav = $('#main-nav');
  var scrim = $('.nav-scrim');
  var openBtn = $('[data-menu-open]');
  function setMenu(open) {
    if (!nav) return;
    nav.classList.toggle('open', open);
    scrim && scrim.classList.toggle('open', open);
    openBtn && openBtn.setAttribute('aria-expanded', String(open));
    document.body.style.overflow = open ? 'hidden' : '';
  }
  openBtn && openBtn.addEventListener('click', function () { setMenu(true); });
  $$('[data-menu-close]').forEach(function (el) { el.addEventListener('click', function () { setMenu(false); }); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') setMenu(false); });

  // ---------- Filters ----------
  $$('form[data-auto-submit]').forEach(function (form) {
    $$('[data-js-hide]', form).forEach(function (el) { el.hidden = true; });
    form.addEventListener('change', function () { form.submit(); });
  });
  var ft = $('[data-filter-toggle]');
  ft && ft.addEventListener('click', function () {
    var f = $('#filters');
    var open = !f.classList.contains('open');
    f.classList.toggle('open', open);
    ft.setAttribute('aria-expanded', String(open));
  });

  // ---------- Toast ----------
  var toast = $('[data-toast]');
  var toastTimer;
  function showToast(msg, isError) {
    if (!toast) return alert(msg);
    toast.hidden = false;
    $('[data-toast-msg]', toast).textContent = msg;
    toast.classList.toggle('error', !!isError);
    $('.t-actions', toast).style.display = isError ? 'none' : '';
    requestAnimationFrame(function () { toast.classList.add('show'); });
    clearTimeout(toastTimer);
    toastTimer = setTimeout(hideToast, isError ? 5000 : 6000);
  }
  function hideToast() { toast && toast.classList.remove('show'); }
  var tc = $('[data-toast-close]');
  tc && tc.addEventListener('click', hideToast);

  function setCartCount(n) {
    $$('[data-cart-count]').forEach(function (el) { el.textContent = n; el.setAttribute('data-count', n); });
  }

  // ---------- Quantity steppers ----------
  $$('[data-qty]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var input = btn.parentNode.querySelector('input');
      var v = Math.max(1, Math.min(50, (parseInt(input.value, 10) || 1) + parseInt(btn.getAttribute('data-qty'), 10)));
      input.value = v;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
  });

  // Cart page: quantity changes submit their row's form.
  $$('form[data-cart-qty]').forEach(function (form) {
    form.addEventListener('change', function () { form.submit(); });
  });

  // ---------- Product page ----------
  var dataEl = $('#product-data');
  if (dataEl) initProduct(JSON.parse(dataEl.textContent));

  function initProduct(P) {
    var form = $('[data-add-form]');
    var variantInput = $('[data-variant-input]');
    var addBtn = $('[data-add-btn]');
    var priceEl = $('[data-price]');
    var wasEl = $('[data-was]');
    var saveEl = $('[data-save]');
    var stockEl = $('[data-stock]');
    var mainImg = $('[data-main-image]');
    var thumbs = $('[data-thumbs]');
    var stickyBar = $('[data-sticky-buy]');
    var stickyPrice = $('[data-sticky-price]');
    var groups = $$('[data-option]');
    var colourIdx = P.optionNames.findIndex(function (n) { return /colou?r/i.test(n); });
    var selected = P.optionNames.map(function () { return null; });

    // Pre-select options with a single value, the default colour, and the first in-stock size.
    groups.forEach(function (g) {
      var i = +g.getAttribute('data-option');
      var btns = $$('button[data-value]', g);
      if (btns.length === 1) selected[i] = btns[0].getAttribute('data-value');
    });
    if (colourIdx >= 0 && P.defaultColour) selected[colourIdx] = P.defaultColour;

    function matches(v, sel) {
      return sel.every(function (s, i) { return s == null || v.o[i] === s; });
    }
    function exact() {
      if (selected.some(function (s) { return s == null; })) return null;
      return P.variants.find(function (v) { return matches(v, selected); }) || null;
    }

    function render() {
      // Availability for each button given the other selections.
      groups.forEach(function (g) {
        var i = +g.getAttribute('data-option');
        $$('button[data-value]', g).forEach(function (b) {
          var val = b.getAttribute('data-value');
          var trial = selected.slice(); trial[i] = val;
          var ok = P.variants.some(function (v) { return matches(v, trial) && v.stock > 0; });
          var exists = P.variants.some(function (v) { return matches(v, trial); });
          b.classList.toggle('unavailable', !ok);
          b.title = val + (!exists ? ' (not available in this combination)' : !ok ? ' (out of stock)' : '');
          b.setAttribute('aria-pressed', String(selected[i] === val));
        });
        var label = $('[data-option-label]', g);
        if (label) label.textContent = selected[i] || 'Choose';
      });

      var v = exact();
      var candidates = P.variants.filter(function (x) { return matches(x, selected); });
      if (v) {
        priceEl.textContent = money(v.price);
        stickyPrice && (stickyPrice.textContent = money(v.price));
        if (v.was && v.was > v.price) {
          wasEl.hidden = false; wasEl.textContent = money(v.was);
          saveEl.hidden = false; saveEl.textContent = 'Save ' + money(v.was - v.price);
        } else { wasEl.hidden = true; saveEl.hidden = true; }
        variantInput.value = v.id;
        stockEl.hidden = false;
        stockEl.className = 'stock' + (v.stock <= 0 ? ' out' : v.stock <= 5 ? ' low' : '');
        stockEl.textContent = v.stock <= 0 ? 'Out of stock' : v.stock <= 5 ? 'Only ' + v.stock + ' left' : 'In stock, ready to dispatch';
        setButton(v.stock > 0 ? 'Add to basket' : 'Out of stock', v.stock <= 0);
      } else {
        var prices = candidates.map(function (x) { return x.price; });
        if (prices.length) {
          var min = Math.min.apply(null, prices), max = Math.max.apply(null, prices);
          priceEl.textContent = (min !== max ? 'From ' : '') + money(min);
          stickyPrice && (stickyPrice.textContent = priceEl.textContent);
        }
        wasEl.hidden = true; saveEl.hidden = true;
        variantInput.value = '';
        if (candidates.length) {
          stockEl.hidden = true;
          var missing = P.optionNames.filter(function (n, i) { return selected[i] == null; });
          setButton('Choose ' + missing.join(' & ').toLowerCase(), false);
        } else {
          stockEl.hidden = false; stockEl.className = 'stock out'; stockEl.textContent = 'This combination isn’t available';
          setButton('Not available', true);
        }
      }
      renderGallery();
    }

    function setButton(text, disabled) {
      addBtn.textContent = text;
      addBtn.disabled = !!disabled;
    }

    var lastGalleryKey = null;
    function renderGallery() {
      var colour = colourIdx >= 0 ? selected[colourIdx] : null;
      var key = colour || '_';
      if (key === lastGalleryKey) return;
      lastGalleryKey = key;
      var imgs = P.images.filter(function (im) { return !im.colour || im.colour === colour; });
      // Put this colour's own photos first.
      imgs.sort(function (a, b) { return (b.colour === colour) - (a.colour === colour); });
      var list = imgs.map(function (im) { return { url: im.url, thumb: im.thumb, alt: im.alt }; });
      if (!list.length) {
        var ph = (colour && P.placeholders[colour]) || P.placeholders._default || P.placeholders[P.defaultColour];
        list = [{ url: ph, thumb: ph, alt: '' }];
      }
      mainImg.src = list[0].url;
      thumbs.innerHTML = '';
      if (list.length < 2) return;
      list.forEach(function (im, i) {
        var b = document.createElement('button');
        b.type = 'button';
        b.setAttribute('aria-label', 'Show image ' + (i + 1));
        b.setAttribute('aria-current', String(i === 0));
        var t = document.createElement('img');
        t.src = im.thumb; t.alt = ''; t.loading = 'lazy';
        b.appendChild(t);
        b.addEventListener('click', function () {
          mainImg.src = im.url;
          $$('button', thumbs).forEach(function (x) { x.setAttribute('aria-current', 'false'); });
          b.setAttribute('aria-current', 'true');
        });
        thumbs.appendChild(b);
      });
    }

    groups.forEach(function (g) {
      var i = +g.getAttribute('data-option');
      g.addEventListener('click', function (e) {
        var b = e.target.closest('button[data-value]');
        if (!b) return;
        var val = b.getAttribute('data-value');
        selected[i] = selected[i] === val && $$('button[data-value]', g).length > 1 ? null : val;
        render();
      });
    });

    form.addEventListener('submit', function (e) {
      e.preventDefault();
      if (!variantInput.value) {
        var firstMissing = groups.find(function (g) { return selected[+g.getAttribute('data-option')] == null; });
        if (firstMissing) {
          firstMissing.scrollIntoView({ behavior: 'smooth', block: 'center' });
          var fb = $('button[data-value]', firstMissing); fb && fb.focus();
        }
        return;
      }
      addBtn.disabled = true;
      var prev = addBtn.textContent;
      addBtn.textContent = 'Adding…';
      fetch(form.action, { method: 'POST', headers: { 'Accept': 'application/json', 'X-Requested-With': 'XMLHttpRequest' }, body: new URLSearchParams(new FormData(form)), credentials: 'same-origin' })
        .then(function (r) { return r.json().then(function (j) { return { ok: r.ok, j: j }; }); })
        .then(function (res) {
          if (!res.ok) throw new Error(res.j.error || 'Could not add to basket');
          setCartCount(res.j.count);
          showToast(res.j.message || 'Added to your basket');
        })
        .catch(function (err) { showToast(err.message, true); })
        .then(function () { addBtn.textContent = prev; addBtn.disabled = false; render(); });
    });

    var sg = $('[data-open-size-guide]');
    sg && sg.addEventListener('click', function () { var d = $('#size-guide'); if (d) d.open = true; });

    // Sticky add-to-basket bar on mobile once the main button scrolls away.
    if (stickyBar && 'IntersectionObserver' in window) {
      new IntersectionObserver(function (entries) {
        stickyBar.classList.toggle('show', !entries[0].isIntersecting && entries[0].boundingClientRect.top < 0);
      }).observe(addBtn);
      $('[data-sticky-add]').addEventListener('click', function () {
        if (variantInput.value) form.requestSubmit ? form.requestSubmit() : form.dispatchEvent(new Event('submit'));
        else addBtn.scrollIntoView({ behavior: 'smooth', block: 'center' });
      });
    }

    render();
  }
})();
