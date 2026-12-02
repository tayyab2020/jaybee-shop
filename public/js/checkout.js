(function () {
  var el = document.getElementById('ship-data');
  if (!el) return;
  var data = JSON.parse(el.textContent);
  var gbp = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' });
  var cost = document.querySelector('[data-ship-cost]');
  var total = document.querySelector('[data-total]');
  document.querySelectorAll('input[name="shipping"]').forEach(function (r) {
    r.addEventListener('change', function () {
      var o = data.options.find(function (x) { return x.id === r.value; });
      if (!o) return;
      cost.textContent = o.pence === 0 ? 'Free' : gbp.format(o.pence / 100);
      total.textContent = gbp.format((data.subtotal + o.pence) / 100);
    });
  });
  // Prevent double submission.
  var form = document.querySelector('form.checkout-layout');
  form && form.addEventListener('submit', function () {
    var b = form.querySelector('button[type="submit"]');
    setTimeout(function () { b.disabled = true; b.textContent = 'Taking you to payment…'; }, 0);
  });
})();
