/* Waitlist stored only in this browser. */
(function () {
  'use strict';

  var KEY = 'repairrelay.waitlist.v1';
  var form = document.getElementById('waitlist-form');
  var success = document.getElementById('waitlist-success');
  var toggle = document.getElementById('nav-toggle');
  var header = document.querySelector('.site-header');

  if (toggle && header) {
    toggle.addEventListener('click', function () {
      var open = header.classList.toggle('is-open');
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    header.addEventListener('click', function (event) {
      if (event.target.closest('.site-nav a')) {
        header.classList.remove('is-open');
        toggle.setAttribute('aria-expanded', 'false');
      }
    });
  }

  function readList() {
    try {
      var parsed = JSON.parse(localStorage.getItem(KEY) || '[]');
      return Array.isArray(parsed) ? parsed : [];
    } catch (error) {
      return [];
    }
  }

  function writeList(list) {
    localStorage.setItem(KEY, JSON.stringify(list));
  }

  function showSuccess(entry) {
    if (!success || !form) return;
    success.hidden = false;
    form.hidden = true;
    var name = success.querySelector('[data-success-name]');
    var role = success.querySelector('[data-success-role]');
    if (name) name.textContent = entry.name;
    if (role) {
      role.textContent = entry.role + ' · ' + entry.units + ' units';
    }
  }

  if (success) {
    var existing = readList();
    if (existing.length) showSuccess(existing[existing.length - 1]);
    var edit = document.getElementById('waitlist-edit');
    if (edit) {
      edit.addEventListener('click', function () {
        success.hidden = true;
        form.hidden = false;
        var email = form.querySelector('[name="email"]');
        if (email) email.focus();
      });
    }
  }

  if (!form) return;

  function fieldError(name, message) {
    var field = form.querySelector('[data-field="' + name + '"]');
    var input = form.querySelector('[name="' + name + '"]');
    var slot = field ? field.querySelector('.field-error') : null;
    if (slot) slot.textContent = message || '';
    if (input) input.setAttribute('aria-invalid', message ? 'true' : 'false');
  }

  function validEmail(value) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
  }

  form.addEventListener('submit', function (event) {
    event.preventDefault();
    var data = {
      name: form.name.value.trim(),
      email: form.email.value.trim(),
      role: form.role.value,
      units: form.units.value
    };
    var errors = {};
    if (data.name.length < 2) errors.name = 'Enter your name.';
    if (!validEmail(data.email)) errors.email = 'Enter a valid email address.';
    if (!data.role) errors.role = 'Choose the role that fits you.';
    if (!data.units) errors.units = 'Choose a unit range.';

    ['name', 'email', 'role', 'units'].forEach(function (key) {
      fieldError(key, errors[key] || '');
    });

    var summary = document.getElementById('form-summary');
    var keys = Object.keys(errors);
    if (keys.length) {
      if (summary) {
        summary.hidden = false;
        summary.textContent = 'Check the highlighted fields. Nothing was saved.';
      }
      var first = form.querySelector('[name="' + keys[0] + '"]');
      if (first) first.focus();
      return;
    }
    if (summary) summary.hidden = true;

    var list = readList();
    var previous = list.filter(function (item) {
      return item.email.toLowerCase() === data.email.toLowerCase();
    })[0];
    var entry = {
      name: data.name,
      email: data.email,
      role: data.role,
      units: data.units,
      at: new Date().toISOString()
    };
    var next = list.filter(function (item) {
      return item.email.toLowerCase() !== data.email.toLowerCase();
    });
    next.push(entry);
    try {
      writeList(next);
    } catch (error) {
      if (summary) {
        summary.hidden = false;
        summary.textContent = 'This browser blocked local storage, so the form could not be saved.';
      }
      return;
    }
    showSuccess(entry);
    var note = success.querySelector('[data-success-note]');
    if (note) {
      note.textContent = previous
        ? 'You were already on the list on this device. Your details are refreshed. Nothing was emailed.'
        : 'Saved on this device only. There is no mailing server behind this form.';
    }
  });
})();
