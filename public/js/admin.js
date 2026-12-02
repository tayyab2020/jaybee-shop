(function () {
  'use strict';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };

  // Sidebar on mobile
  var side = $('[data-side]');
  var st = $('[data-side-toggle]');
  st && st.addEventListener('click', function () { side.classList.toggle('open'); });

  // Clickable table rows
  $$('tr[data-href]').forEach(function (tr) {
    tr.addEventListener('click', function (e) {
      if (e.target.closest('a, button, input, select, label')) return;
      window.location = tr.getAttribute('data-href');
    });
  });

  // Confirmations (forms and individual submit buttons)
  document.addEventListener('submit', function (e) {
    var btn = e.submitter;
    var msg = (btn && btn.getAttribute('data-confirm')) || e.target.getAttribute('data-confirm');
    if (msg && !window.confirm(msg)) e.preventDefault();
  });

  $$('select[data-auto-submit]').forEach(function (s) { s.addEventListener('change', function () { s.form.submit(); }); });
  $$('[data-print]').forEach(function (b) { b.addEventListener('click', function () { window.print(); }); });

  // Inventory: highlight edits and only submit rows that changed
  $$('form[data-track-changes]').forEach(function (form) {
    var counter = $('[data-change-count]', form);
    function update() {
      var rows = $$('tbody tr', form).filter(function (tr) { return $$('input.changed', tr).length; });
      if (counter) counter.textContent = rows.length ? rows.length + ' row' + (rows.length > 1 ? 's' : '') + ' changed' : '';
    }
    $$('tbody input', form).forEach(function (inp) {
      inp.dataset.orig = inp.value;
      inp.addEventListener('input', function () { inp.classList.toggle('changed', inp.value !== inp.dataset.orig); update(); });
    });
    form.addEventListener('submit', function () {
      $$('tbody tr', form).forEach(function (tr) {
        if (!$$('input.changed', tr).length) $$('input', tr).forEach(function (i) { i.disabled = true; });
      });
    });
    window.addEventListener('beforeunload', function (e) {
      if (form.dataset.submitting) return;
      if ($$('input.changed', form).length) { e.preventDefault(); e.returnValue = ''; }
    });
    form.addEventListener('submit', function () { form.dataset.submitting = '1'; });
  });

  // ---------- Product editor ----------
  var table = $('[data-variant-table]');
  if (!table) return;
  var tbody = $('tbody', table);
  var form = $('#product-form');

  function optionCount() {
    return $$('[data-option-name]').filter(function (i) { return i.value.trim(); }).length;
  }
  function refreshColumns() {
    $$('[data-option-name]').forEach(function (inp) {
      var i = +inp.getAttribute('data-option-name');
      var name = inp.value.trim();
      var show = !!name || i === 0;
      $$('[data-opt-col="' + i + '"]', table).forEach(function (cell) { cell.style.display = show ? '' : 'none'; });
      var th = $('th[data-opt-col="' + i + '"]', table);
      if (th) th.textContent = name || 'Option ' + (i + 1);
    });
    var bulkSel = $('[data-bulk-option]');
    if (bulkSel) {
      var cur = bulkSel.value;
      bulkSel.innerHTML = '';
      $$('[data-option-name]').forEach(function (inp) {
        if (!inp.value.trim()) return;
        var o = document.createElement('option');
        o.value = +inp.getAttribute('data-option-name') + 1;
        o.textContent = inp.value.trim();
        bulkSel.appendChild(o);
      });
      if (cur) bulkSel.value = cur;
      refreshBulkValues();
    }
  }
  function refreshBulkValues() {
    var sel = $('[data-bulk-option]');
    var dl = $('#bulk-values');
    if (!sel || !dl) return;
    var seen = {};
    dl.innerHTML = '';
    $$('input[name="v_option' + sel.value + '"]', tbody).forEach(function (i) {
      if (i.value && !seen[i.value]) { seen[i.value] = 1; var o = document.createElement('option'); o.value = i.value; dl.appendChild(o); }
    });
  }
  $$('[data-option-name]').forEach(function (i) { i.addEventListener('input', refreshColumns); });
  var bs = $('[data-bulk-option]');
  bs && bs.addEventListener('change', refreshBulkValues);

  function bindRow(tr) {
    var active = $('[data-active]', tr);
    active && active.addEventListener('change', function () { $('input[name="v_active"]', tr).value = active.checked ? '1' : '0'; });
    var rm = $('[data-remove-row]', tr);
    rm && rm.addEventListener('click', function () {
      var id = $('input[name="v_id"]', tr).value;
      if (!id) { tr.remove(); return; }
      var flag = $('input[name="v_remove"]', tr);
      var removing = flag.value !== '1';
      flag.value = removing ? '1' : '0';
      tr.classList.toggle('removed', removing);
      rm.textContent = removing ? '↺' : '✕';
      rm.title = removing ? 'Undo remove' : 'Remove variant';
    });
  }
  $$('tr', tbody).forEach(bindRow);

  function blankRow(values, price) {
    var tpl = $('tr', tbody);
    var tr = tpl.cloneNode(true);
    tr.classList.remove('removed');
    $$('input', tr).forEach(function (i) {
      if (i.type === 'checkbox') { i.checked = true; return; }
      if (i.name === 'v_active') i.value = '1';
      else if (i.name === 'v_remove') i.value = '0';
      else if (i.name === 'v_stock') i.value = '0';
      else if (i.name === 'v_low') i.value = '5';
      else i.value = '';
    });
    $('[data-remove-row]', tr).textContent = '✕';
    (values || []).forEach(function (v, k) { $('input[name="v_option' + (k + 1) + '"]', tr).value = v; });
    if (price) $('input[name="v_price"]', tr).value = price;
    if (values && values.length) $('input[name="v_sku"]', tr).value = suggestSku(values);
    tbody.appendChild(tr);
    bindRow(tr);
    return tr;
  }

  function suggestSku(values) {
    var existing = $('input[name="v_sku"]', tbody);
    var prefix = existing && existing.value ? existing.value.split('-')[0] : 'JB';
    return [prefix].concat(values.map(function (v) { return v.replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 4); })).join('-');
  }

  var addBtn = $('[data-add-row]');
  addBtn && addBtn.addEventListener('click', function () { blankRow(); refreshColumns(); });

  var gen = $('[data-gen]');
  gen && gen.addEventListener('click', function () {
    var raw = $('[data-gen-values]').value.trim();
    if (!raw) return alert('Enter the values for each option, e.g. "Single, Double, King | White, Navy"');
    var lists = raw.split('|').map(function (part) { return part.split(',').map(function (s) { return s.trim(); }).filter(Boolean); }).filter(function (l) { return l.length; });
    var n = optionCount();
    if (lists.length !== n) return alert('You have ' + n + ' option name(s) but entered ' + lists.length + ' value list(s). Separate each option\'s values with |');
    var combos = lists.reduce(function (acc, values) { var out = []; acc.forEach(function (c) { values.forEach(function (v) { out.push(c.concat([v])); }); }); return out; }, [[]]);
    var existing = {};
    $$('tr', tbody).forEach(function (tr) {
      var key = [1, 2, 3].map(function (k) { var i = $('input[name="v_option' + k + '"]', tr); return i ? i.value : ''; }).slice(0, n).join('|');
      existing[key] = tr;
    });
    // Reuse a single empty starter row if present.
    var rows = $$('tr', tbody);
    if (rows.length === 1 && !$('input[name="v_sku"]', rows[0]).value && !$('input[name="v_id"]', rows[0]).value) { rows[0].dataset.starter = '1'; }
    var price = $('[data-gen-price]').value.trim();
    var added = 0;
    combos.forEach(function (c) {
      if (existing[c.join('|')]) return;
      blankRow(c, price); added++;
    });
    var starter = $('tr[data-starter]', tbody);
    if (starter && added) starter.remove();
    refreshColumns();
    alert(added ? 'Added ' + added + ' row(s). Check the SKUs and prices, then save.' : 'All those combinations already exist.');
  });

  var bulk = $('[data-bulk]');
  bulk && bulk.addEventListener('click', function () {
    var k = $('[data-bulk-option]').value;
    var val = $('[data-bulk-value]').value.trim();
    var price = $('[data-bulk-price]').value.trim();
    if (!val || !/^\d+(\.\d{1,2})?$/.test(price)) return alert('Choose a value and enter a price like 12.99');
    var n = 0;
    $$('tr', tbody).forEach(function (tr) {
      var o = $('input[name="v_option' + k + '"]', tr);
      if (o && o.value.toLowerCase() === val.toLowerCase()) { $('input[name="v_price"]', tr).value = price; n++; }
    });
    alert(n ? 'Updated ' + n + ' row(s). Remember to save.' : 'No rows matched "' + val + '".');
  });

  // Warn before leaving with unsaved edits.
  var dirty = false;
  form.addEventListener('input', function () { dirty = true; });
  form.addEventListener('submit', function () { dirty = false; });
  window.addEventListener('beforeunload', function (e) { if (dirty) { e.preventDefault(); e.returnValue = ''; } });

  refreshColumns();
})();
