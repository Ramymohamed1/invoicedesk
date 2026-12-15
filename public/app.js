// Small progressive-enhancement script for the dashboard.
// Every form still works with JavaScript disabled.
(function () {
  'use strict';

  function formatMoney(cents, currency) {
    try {
      return new Intl.NumberFormat('en-US', { style: 'currency', currency: currency }).format(cents / 100);
    } catch (error) {
      return (cents / 100).toFixed(2) + ' ' + currency;
    }
  }

  /* ---------------- Invoice line items ---------------- */
  var form = document.getElementById('invoice-form');

  if (form) {
    var currency = form.getAttribute('data-currency') || 'USD';
    var body = document.getElementById('items-body');
    var template = document.getElementById('item-row-template');
    var addButton = document.getElementById('add-item');
    var taxInput = document.getElementById('taxRate');
    var subtotalEl = form.querySelector('[data-subtotal]');
    var taxEl = form.querySelector('[data-tax]');
    var totalEl = form.querySelector('[data-total]');

    function rows() {
      return Array.prototype.slice.call(body.querySelectorAll('.item-row'));
    }

    function recalc() {
      var subtotalCents = 0;

      rows().forEach(function (row) {
        var quantity = parseFloat(row.querySelector('input[name$="[quantity]"]').value) || 0;
        var price = parseFloat(row.querySelector('input[name$="[unitPrice]"]').value) || 0;
        var amountCents = Math.round(quantity * price * 100);
        subtotalCents += amountCents;
        row.querySelector('[data-amount]').textContent = formatMoney(amountCents, currency);
      });

      var taxRate = parseFloat(taxInput && taxInput.value) || 0;
      var taxCents = Math.round((subtotalCents * taxRate) / 100);

      subtotalEl.textContent = formatMoney(subtotalCents, currency);
      taxEl.textContent = formatMoney(taxCents, currency);
      totalEl.textContent = formatMoney(subtotalCents + taxCents, currency);
    }

    function reindex() {
      rows().forEach(function (row, index) {
        row.querySelectorAll('input').forEach(function (input) {
          input.name = input.name.replace(/items\[[^\]]*\]/, 'items[' + index + ']');
        });
      });
    }

    function addRow() {
      var index = rows().length;
      var html = template.innerHTML.replace(/__INDEX__/g, String(index));
      var wrapper = document.createElement('tbody');
      wrapper.innerHTML = html.trim();
      var row = wrapper.querySelector('.item-row');
      body.appendChild(row);
      bindRow(row);
      recalc();
      var description = row.querySelector('input[name$="[description]"]');
      if (description) description.focus();
    }

    function bindRow(row) {
      var removeButton = row.querySelector('[data-remove-item]');
      if (removeButton) {
        removeButton.addEventListener('click', function () {
          if (rows().length === 1) {
            row.querySelectorAll('input').forEach(function (input) { input.value = input.name.indexOf('[quantity]') > -1 ? '1' : ''; });
          } else {
            row.remove();
          }
          reindex();
          recalc();
        });
      }
      row.querySelectorAll('input').forEach(function (input) {
        input.addEventListener('input', recalc);
      });
    }

    rows().forEach(bindRow);
    if (addButton) addButton.addEventListener('click', addRow);
    if (taxInput) taxInput.addEventListener('input', recalc);
    recalc();
  }

  /* ---------------- Copy to clipboard ---------------- */
  document.querySelectorAll('[data-copy-target]').forEach(function (button) {
    button.addEventListener('click', function () {
      var input = document.getElementById(button.getAttribute('data-copy-target'));
      if (!input) return;
      input.select();
      var done = function () {
        var original = button.textContent;
        button.textContent = 'Copied';
        setTimeout(function () { button.textContent = original; }, 1600);
      };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(input.value).then(done, done);
      } else {
        document.execCommand('copy');
        done();
      }
    });
  });

  /* ---------------- Logo upload ----------------
   * The file never leaves the browser as a file: it is read into a data URL and
   * posted in a hidden field, so the server needs no multipart parser. */
  var logoInput = document.querySelector('[data-logo-input]');
  if (logoInput) {
    var logoField = document.getElementById('logo-data-url');
    var logoSubmit = document.getElementById('logo-submit');
    var logoPreview = document.getElementById('logo-preview');
    var LOGO_MAX = 300 * 1024;
    var ALLOWED = ['image/png', 'image/jpeg', 'image/webp'];

    logoInput.addEventListener('change', function () {
      var file = logoInput.files && logoInput.files[0];
      if (!file) return;

      if (ALLOWED.indexOf(file.type) === -1) {
        window.alert('Upload a PNG, JPEG or WebP image.');
        logoInput.value = '';
        return;
      }
      if (file.size > LOGO_MAX) {
        window.alert('Keep the logo under 300 KB.');
        logoInput.value = '';
        return;
      }

      var reader = new FileReader();
      reader.onload = function () {
        var dataUrl = String(reader.result || '');
        if (logoField) logoField.value = dataUrl;
        if (logoPreview) logoPreview.innerHTML = '<img alt="Selected logo" src="' + dataUrl + '" />';
        if (logoSubmit) logoSubmit.disabled = false;
      };
      reader.readAsDataURL(file);
    });
  }

  /* ---------------- Destructive actions ---------------- */
  document.querySelectorAll('form[data-confirm]').forEach(function (formEl) {
    formEl.addEventListener('submit', function (event) {
      if (!window.confirm(formEl.getAttribute('data-confirm'))) event.preventDefault();
    });
  });
})();
