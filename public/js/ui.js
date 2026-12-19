/* Shared UI helpers: formatting, icons, the bottom sheet that replaces
   prompt/confirm/alert, toasts, and loading/empty/error states. */

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
));

export const money = (cents) => {
  const sign = cents < 0 ? '-' : '';
  return sign + '$' + (Math.abs(cents) / 100).toLocaleString('en-AU', {
    minimumFractionDigits: 2, maximumFractionDigits: 2,
  });
};

/** Compact money for tight spaces: whole dollars drop the cents ("-$25"). */
export const moneyShort = (cents) => {
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(cents);
  return sign + '$' + (abs % 100 === 0 ? (abs / 100).toString() : (abs / 100).toFixed(2));
};

/** Big tile figure: dollars large, cents small. */
export const moneyTile = (cents) => {
  const sign = cents < 0 ? '-' : '';
  const abs = Math.abs(cents);
  const dollars = Math.floor(abs / 100).toLocaleString('en-AU');
  const c = String(abs % 100).padStart(2, '0');
  return `${sign}$${dollars}<small>.${c}</small>`;
};

export const fmtDate = (iso) => {
  if (!iso) return '';
  const d = new Date(iso + (iso.length === 10 ? 'T12:00:00' : ''));
  return d.toLocaleDateString('en-AU', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
};
export const fmtShort = (iso) => {
  if (!iso) return '';
  const d = new Date(iso + (iso.length === 10 ? 'T12:00:00' : ''));
  return d.toLocaleDateString('en-AU', { day: 'numeric', month: 'short' });
};
export const fmtDateTime = (iso) => (iso ? new Date(iso).toLocaleString('en-AU', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '');
export const pad2 = (n) => String(n).padStart(2, '0');

/** ISO date of the next Thursday on or after today (draws are Thursdays). */
export const nextThursdayIso = (from = new Date()) => {
  const d = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  d.setDate(d.getDate() + ((4 - d.getDay() + 7) % 7));
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

export const icon = (name, cls = '') => `<svg class="ic${cls ? ' ' + cls : ''}" aria-hidden="true"><use href="#i-${name}"/></svg>`;

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------- page pieces ----------

export const masthead = (edition = '') => `
  <header class="masthead">
    <div class="t">Work Lotto<em>Thursday Powerball</em></div>
    ${edition ? `<div class="edition">${edition}</div>` : ''}
  </header>`;

/** Grey bars while a view loads. */
export const skeleton = (kind = 'page') => {
  const lines = (n) => Array.from({ length: n }, (_, i) => `<div class="sk" style="width:${[70, 90, 55, 80][i % 4]}%"></div>`).join('');
  if (kind === 'list') return `<div class="card">${lines(6)}</div>`;
  return `
    <div class="tiles"><div class="tile"><div class="sk" style="width:40%"></div><div class="sk tall" style="width:70%"></div></div>
    <div class="tile"><div class="sk" style="width:50%"></div><div class="sk tall" style="width:60%"></div></div></div>
    <div class="card">${lines(3)}</div>
    <div class="card">${lines(5)}</div>`;
};

export const emptyCard = ({ icon: ic = 'ticket', title, text, action }) => `
  <div class="card empty">
    ${icon(ic)}
    <h3>${esc(title)}</h3>
    ${text ? `<p>${esc(text)}</p>` : ''}
    ${action ? `<button type="button" class="btn ghost" data-action="${esc(action.id)}">${esc(action.label)}</button>` : ''}
  </div>`;

export const errorCard = (message, { retry = true } = {}) => `
  <div class="card error-card">
    <h2>Something went wrong</h2>
    <p class="msg error">${esc(message)}</p>
    ${retry ? `<button type="button" class="btn ghost" data-retry>${icon('refresh')} Try again</button>` : ''}
  </div>`;

// ---------- toast ----------

let toastTimer = 0;
export function toast(text, { error = false, ms = 3000 } = {}) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = text;
  el.classList.toggle('error', error);
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), ms);
}

// ---------- bottom sheet ----------
// One <dialog> for every confirm, prompt and small form. Resolves with the
// form values on OK, or null on cancel / backdrop tap / Escape.

const dialog = () => document.getElementById('sheet');

function fieldMarkup(f) {
  const id = `sf-${f.name}`;
  const label = `<label for="${id}">${esc(f.label || '')}${f.hint ? `<span class="hint">${esc(f.hint)}</span>` : ''}</label>`;
  if (f.type === 'toggle') {
    return `<div class="field-row">
      <div><div class="p">${esc(f.label)}</div>${f.hint ? `<div class="s">${esc(f.hint)}</div>` : ''}</div>
      <span class="toggle"><input type="checkbox" id="${id}" name="${esc(f.name)}" ${f.value ? 'checked' : ''}><span class="track"></span></span>
    </div>`;
  }
  if (f.type === 'textarea') {
    return label + `<textarea id="${id}" name="${esc(f.name)}" rows="${f.rows || 4}" class="${f.mono ? 'mono' : ''}" placeholder="${esc(f.placeholder || '')}">${esc(f.value ?? '')}</textarea>`;
  }
  if (f.type === 'copy') {
    return label + `<div class="copy-row"><input id="${id}" name="${esc(f.name)}" readonly value="${esc(f.value ?? '')}"><button type="button" class="btn small ghost" data-copy="${id}">${icon('copy')} Copy</button></div>`;
  }
  const attrs = [
    `type="${esc(f.type || 'text')}"`, `id="${id}"`, `name="${esc(f.name)}"`,
    f.placeholder ? `placeholder="${esc(f.placeholder)}"` : '',
    f.inputmode ? `inputmode="${esc(f.inputmode)}"` : '',
    f.step ? `step="${esc(f.step)}"` : '', f.min != null ? `min="${esc(f.min)}"` : '', f.max != null ? `max="${esc(f.max)}"` : '',
    f.autocomplete ? `autocomplete="${esc(f.autocomplete)}"` : '',
    f.mono ? 'class="mono"' : '',
    f.required ? 'required' : '',
  ].filter(Boolean).join(' ');
  return label + `<input ${attrs} value="${esc(f.value ?? '')}">`;
}

let sheetBusy = null;

/**
 * Open the sheet.
 * @param {{title:string, text?:string|string[], fields?:object[], ok?:string, cancel?:string|null, danger?:boolean}} o
 * @returns {Promise<object|null>} field values keyed by name, {} for a plain confirm, null if dismissed
 */
export function sheet(o) {
  const dlg = dialog();
  if (!dlg) return Promise.resolve(null);
  if (sheetBusy) sheetBusy(null); // a new sheet replaces a forgotten one
  const texts = Array.isArray(o.text) ? o.text : o.text ? [o.text] : [];
  const fields = o.fields || [];
  dlg.innerHTML = `
    <form method="dialog">
      <div class="grab" aria-hidden="true"></div>
      <div class="sheet-body">
        <h2 id="sheetTitle">${esc(o.title)}</h2>
        ${texts.map((t) => `<p class="text">${t}</p>`).join('')}
        ${fields.map(fieldMarkup).join('')}
        <p class="msg error" data-sheet-msg></p>
      </div>
      <div class="actions">
        <button type="submit" class="btn${o.danger ? ' red' : ''}" value="ok">${esc(o.ok || 'OK')}</button>
        ${o.cancel === null ? '' : `<button type="button" class="btn ghost" value="cancel">${esc(o.cancel || 'Cancel')}</button>`}
      </div>
    </form>`;
  const form = dlg.querySelector('form');
  const msgEl = dlg.querySelector('[data-sheet-msg]');

  return new Promise((resolve) => {
    let settled = false;
    const finish = (val) => {
      if (settled) return;
      settled = true;
      sheetBusy = null;
      if (dlg.open) dlg.close();
      resolve(val);
    };
    sheetBusy = finish;
    const values = () => {
      const out = {};
      for (const f of fields) {
        const el = form.elements[f.name];
        if (!el) continue;
        out[f.name] = f.type === 'toggle' ? el.checked : el.value;
      }
      return out;
    };
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const v = values();
      if (o.validate) {
        const err = o.validate(v);
        if (err) { msgEl.textContent = err; return; }
      }
      finish(v);
    });
    dlg.querySelector('[value="cancel"]')?.addEventListener('click', () => finish(null));
    dlg.querySelectorAll('[data-copy]').forEach((b) => b.addEventListener('click', async () => {
      const input = document.getElementById(b.dataset.copy);
      try { await navigator.clipboard.writeText(input.value); toast('Copied'); }
      catch { input.select(); toast('Press and hold to copy', { error: true }); }
    }));
    dlg.addEventListener('cancel', (e) => { e.preventDefault(); finish(null); }, { once: true });
    dlg.addEventListener('click', (e) => { if (e.target === dlg) finish(null); });
    dlg.addEventListener('close', () => finish(null), { once: true });
    if (typeof dlg.showModal === 'function') dlg.showModal(); else dlg.setAttribute('open', '');
    const first = dlg.querySelector('input:not([type=checkbox]):not([readonly]), textarea');
    if (first) { first.focus(); if (first.select && first.value) first.select(); }
  });
}

export const confirmSheet = (title, text, { ok = 'OK', cancel = 'Cancel', danger = false } = {}) =>
  sheet({ title, text, ok, cancel, danger }).then((v) => v !== null);

export const alertSheet = (title, text, { ok = 'OK' } = {}) =>
  sheet({ title, text, ok, cancel: null }).then(() => undefined);

/** Ask for one value. Resolves with the string, or null when cancelled. */
export const promptSheet = (title, field, { text, ok = 'OK', cancel = 'Cancel', validate } = {}) =>
  sheet({ title, text, ok, cancel, fields: [{ name: 'v', ...field }], validate: validate ? (v) => validate(v.v) : undefined })
    .then((v) => (v === null ? null : v.v));

/** Lock a button while its async handler runs so a double tap never fires twice. */
export function onTap(el, fn) {
  if (!el) return;
  el.addEventListener('click', async (e) => {
    if (el.disabled) return;
    el.disabled = true;
    try { await fn(e); } finally { el.disabled = false; }
  });
}

/** Set an inline status line. */
export function setMsg(el, text, ok) {
  if (!el) return;
  el.textContent = text || '';
  el.className = 'msg' + (text ? (ok ? ' ok' : ' error') : '');
}

/**
 * Render the first `page` rows now and the rest behind a "Show more" button.
 * Call bindMore(container) after the HTML is in the DOM.
 */
export function pagedRows(rows, { page = 12, label = 'Show more' } = {}) {
  const id = 'pg' + Math.random().toString(36).slice(2, 8);
  const rest = rows.slice(page);
  return `<div data-paged="${id}">${rows.slice(0, page).join('')}</div>` +
    (rest.length ? `<template data-paged-rest="${id}">${rest.join('')}</template>
      <button type="button" class="btn ghost small" data-paged-more="${id}" style="margin-top:12px">${esc(label)} (${rest.length})</button>` : '');
}
export function bindMore(root) {
  root.querySelectorAll('[data-paged-more]').forEach((btn) => btn.addEventListener('click', () => {
    const id = btn.dataset.pagedMore;
    const tpl = root.querySelector(`template[data-paged-rest="${id}"]`);
    root.querySelector(`[data-paged="${id}"]`).insertAdjacentHTML('beforeend', tpl.innerHTML);
    tpl.remove(); btn.remove();
  }));
}
