/* Forms on pages, as they work on the canvas, in Design and in Play:

   - <form data-fil-form="contact"> with named fields. Inside it,
     [data-fil-sent] shows once it's sent (it starts hidden),
     [data-fil-error] says why it wasn't, and the form carries
     data-fil-state="sending" | "sent" | "error" for styles.
   - window.FilForms.send(name, data) from a page's own script, for a form
     it draws itself.

   A preview sends nothing: the form shows what it says once it's sent. On
   the site you host, give the form your own action, or send it from a
   script of yours. */

export const FORM_NAME = /^[a-z0-9][a-z0-9_-]{0,47}$/;

/** A form's name as Fil keeps it ("Contact us" → "contact-us"), or null. */
export function formName(s) {
  const n = String(s ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^[-_]+|[-_]+$/g, '')
    .slice(0, 48);
  return FORM_NAME.test(n) ? n : null;
}

/** What a file field's picker offers. */
export const FILE_ACCEPT =
  'image/png,image/jpeg,image/webp,image/gif,application/pdf';

// Runs in the page.
function filForms() {
  if (window.FilForms) return;
  function fields(f) {
    var o = {};
    Array.prototype.forEach.call(f.elements, function (el) {
      var k = el.name;
      if (!k || el.disabled) return;
      var t = (el.type || '').toLowerCase();
      if (/^(submit|button|reset|image|file|password)$/.test(t)) return;
      if (t === 'checkbox') {
        var group = f.querySelectorAll(
          'input[type="checkbox"][name="' + k.replace(/["\\]/g, '\\$&') + '"]',
        );
        if (group.length > 1) {
          o[k] = o[k] || [];
          if (el.checked) o[k].push(el.value);
        } else
          o[k] = el.checked
            ? el.value && el.value !== 'on'
              ? el.value
              : true
            : false;
        return;
      }
      if (t === 'radio') {
        if (el.checked) o[k] = el.value;
        else if (!(k in o)) o[k] = '';
        return;
      }
      if (el.tagName === 'SELECT' && el.multiple) {
        o[k] = Array.prototype.map.call(el.selectedOptions, function (x) {
          return x.value;
        });
        return;
      }
      o[k] = el.value;
    });
    return o;
  }
  function send(name, data) {
    return new Promise(function (ok) {
      setTimeout(function () {
        ok({ ok: true, preview: true, name: name, data: data });
      }, 450);
    });
  }
  // A file's answer is its name.
  function files(f, data) {
    Array.prototype.forEach.call(f.elements, function (c) {
      if (c.type === 'file' && c.name && !c.disabled && c.files && c.files[0])
        data[c.name] = c.files[0].name;
    });
  }
  function state(f, s, msg) {
    f.setAttribute('data-fil-state', s);
    Array.prototype.forEach.call(
      f.querySelectorAll('[type="submit"], button:not([type])'),
      function (b) {
        b.disabled = s === 'sending';
      },
    );
    Array.prototype.forEach.call(
      f.querySelectorAll('[data-fil-sent]'),
      function (x) {
        x.hidden = s !== 'sent';
      },
    );
    Array.prototype.forEach.call(
      f.querySelectorAll('[data-fil-error]'),
      function (x) {
        x.hidden = s !== 'error';
        if (s === 'error') x.textContent = msg;
      },
    );
  }
  // A form in steps: one shows at a time, and Next asks what that step asks.
  function steps(f) {
    return [].slice.call(f.querySelectorAll('[data-fil-step]'));
  }
  function showStep(f, n) {
    steps(f).forEach(function (s, i) {
      s.hidden = i !== n;
    });
    f.setAttribute('data-fil-at', String(n));
  }
  function startSteps() {
    [].forEach.call(
      document.querySelectorAll('form[data-fil-form]'),
      function (f) {
        if (steps(f).length > 1 && !f.hasAttribute('data-fil-at'))
          showStep(f, 0);
      },
    );
  }
  if (document.readyState === 'loading')
    document.addEventListener('DOMContentLoaded', startSteps);
  else startSteps();
  document.addEventListener('click', function (e) {
    var b =
      e.target &&
      e.target.closest &&
      e.target.closest('[data-fil-next],[data-fil-back]');
    var f = b && b.closest('form[data-fil-form]');
    if (!f) return;
    e.preventDefault();
    var at = +f.getAttribute('data-fil-at') || 0;
    var list = steps(f);
    if (b.hasAttribute('data-fil-back'))
      return showStep(f, Math.max(0, at - 1));
    var bad = [].filter.call(
      list[at].querySelectorAll('input, select, textarea'),
      function (c) {
        return !c.checkValidity();
      },
    )[0];
    if (bad) return bad.reportValidity();
    showStep(f, Math.min(list.length - 1, at + 1));
  });
  window.FilForms = { preview: true, send: send, fields: fields };
  document.addEventListener(
    'submit',
    function (e) {
      var f = e.target;
      if (!f || !f.matches || !f.matches('form[data-fil-form]')) return;
      e.preventDefault();
      if (f.getAttribute('data-fil-state') === 'sending') return;
      state(f, 'sending');
      var name = f.getAttribute('data-fil-form');
      var data = fields(f);
      files(f, data);
      send(name, data).then(
        function (j) {
          state(f, 'sent');
          f.dispatchEvent(
            new CustomEvent('fil:sent', { bubbles: true, detail: j }),
          );
        },
        function (err) {
          state(f, 'error', err.message);
          f.dispatchEvent(
            new CustomEvent('fil:error', {
              bubbles: true,
              detail: err.message,
            }),
          );
        },
      );
    },
    true,
  );
}

/** The script a preview with a form carries. */
export const PREVIEW_FORMS = `<script data-fil-forms>(${filForms.toString()})();</script>`;
