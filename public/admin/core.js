/* WTA Forms — painel: núcleo (helpers, API, rotas, login, lista de formulários, configurações) */
(function () {
  'use strict';
  const A = (window.A = {});
  const E = window.FormEngine;
  // append() ignorando null/false (facilita montar telas com partes opcionais)
  const nativeAppend = Element.prototype.append;
  Element.prototype.append = function (...nodes) { return nativeAppend.apply(this, nodes.flat(Infinity).filter((n) => n != null && n !== false)); };

  /* ---------- DOM ---------- */
  function h(tag, props, ...kids) {
    const el = document.createElement(tag);
    if (props) for (const k in props) {
      const v = props[k];
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k === 'style' && typeof v === 'object') Object.assign(el.style, v);
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2).toLowerCase(), v);
      else if (k === 'html') el.innerHTML = v;
      else if (k === 'value' || k === 'checked' || k === 'selected' || k === 'disabled') el[k] = v;
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const c of kids.flat(Infinity)) { if (c == null || c === false) continue; el.append(c instanceof Node ? c : document.createTextNode(String(c))); }
    return el;
  }
  const svg = (inner, cls) => { const s = h('span', { class: cls || '', style: { display: 'contents' } }); s.innerHTML = inner; return s.firstChild; };
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const uid = (p) => (p || '') + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-3);
  const clone = (o) => JSON.parse(JSON.stringify(o));
  Object.assign(A, { h, svg, esc, uid, clone, E });

  /* ---------- ícones ---------- */
  const P = (d, extra) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" ${extra || ''}>${d}</svg>`;
  const IC = {
    forms: P('<rect x="4" y="3" width="16" height="18" rx="2.5"/><path d="M8 8h8M8 12h8M8 16h5"/>'),
    settings: P('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z"/>'),
    logout: P('<path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4M16 17l5-5-5-5M21 12H9"/>'),
    plus: P('<path d="M12 5v14M5 12h14"/>'),
    back: P('<path d="M15 18l-6-6 6-6"/>'),
    dots: P('<circle cx="12" cy="5" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="12" cy="19" r="1.2"/>'),
    ext: P('<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 01-1 1H5a1 1 0 01-1-1V7a1 1 0 011-1h5"/>'),
    copy: P('<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a1 1 0 011-1h10"/>'),
    trash: P('<path d="M4 7h16M10 11v6M14 11v6M5 7l1 12a2 2 0 002 2h8a2 2 0 002-2l1-12M9 7V4h6v3"/>'),
    dup: P('<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 00-1-1H5a1 1 0 00-1 1v10a1 1 0 001 1h3"/>'),
    archive: P('<rect x="3" y="4" width="18" height="5" rx="1"/><path d="M5 9v10a1 1 0 001 1h12a1 1 0 001-1V9M10 13h4"/>'),
    edit: P('<path d="M4 20h4L19 9l-4-4L4 16v4zM14 6l4 4"/>'),
    eye: P('<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>'),
    build: P('<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><path d="M17.5 14v7M14 17.5h7"/>'),
    target: P('<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/>'),
    flag: P('<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>'),
    palette: P('<path d="M12 3a9 9 0 100 18c1.1 0 1.6-.8 1.6-1.6 0-.5-.2-.9-.5-1.2-.3-.3-.5-.7-.5-1.2 0-.9.7-1.6 1.6-1.6h1.9A4.9 4.9 0 0021 10.5C21 6.4 17 3 12 3z"/><circle cx="7.5" cy="11" r="1" fill="currentColor"/><circle cx="10.5" cy="7" r="1" fill="currentColor"/><circle cx="15" cy="7.5" r="1" fill="currentColor"/>'),
    pixel: P('<path d="M3 12h3l3-8 4 16 3-8h5"/>'),
    plug: P('<path d="M9 2v6M15 2v6M7 8h10v4a5 5 0 01-10 0V8zM12 17v5"/>'),
    share: P('<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="M8.6 13.5l6.8 4M15.4 6.5l-6.8 4"/>'),
    inbox: P('<path d="M22 12h-6l-2 3h-4l-2-3H2"/><path d="M5.5 5.1L2 12v6a2 2 0 002 2h16a2 2 0 002-2v-6l-3.5-6.9A2 2 0 0016.7 4H7.3a2 2 0 00-1.8 1.1z"/>'),
    chart: P('<path d="M3 3v18h18"/><path d="M7 15l4-4 3 3 6-7"/>'),
    check: P('<path d="M5 12.5l4.5 4.5L19 7.5"/>'),
    x: P('<path d="M18 6L6 18M6 6l12 12"/>'),
    info: P('<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>'),
    bolt: P('<path d="M13 2L4 14h7l-1 8 9-12h-7l1-8z"/>'),
    branch: P('<circle cx="6" cy="5" r="2.2"/><circle cx="6" cy="19" r="2.2"/><circle cx="18" cy="8" r="2.2"/><path d="M6 7.2v9.6M18 10.2c0 4-6 3-11 6.5"/>'),
    drag: P('<circle cx="9" cy="6" r="1.2" fill="currentColor"/><circle cx="15" cy="6" r="1.2" fill="currentColor"/><circle cx="9" cy="12" r="1.2" fill="currentColor"/><circle cx="15" cy="12" r="1.2" fill="currentColor"/><circle cx="9" cy="18" r="1.2" fill="currentColor"/><circle cx="15" cy="18" r="1.2" fill="currentColor"/>', 'stroke="none"'),
    desktop: P('<rect x="2" y="4" width="20" height="13" rx="2"/><path d="M8 21h8M12 17v4"/>'),
    mobile: P('<rect x="6" y="2" width="12" height="20" rx="2.5"/><path d="M11 18h2"/>'),
    refresh: P('<path d="M21 12a9 9 0 01-15.5 6.2M3 12A9 9 0 0118.5 5.8M21 4v5h-5M3 20v-5h5"/>'),
    download: P('<path d="M12 3v12M7 10l5 5 5-5M5 21h14"/>'),
    upload: P('<path d="M12 21V9M7 14l5-5 5 5M5 3h14"/>'),
    image: P('<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-9 9"/>'),
    whats: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 2a10 10 0 00-8.6 15.1L2 22l5-1.3A10 10 0 1012 2zm5.3 14.1c-.2.6-1.3 1.2-1.8 1.2-.5.1-1 .2-3.3-.7-2.8-1.1-4.6-4-4.7-4.2-.1-.2-1.1-1.5-1.1-2.9s.7-2 1-2.3c.2-.3.5-.3.7-.3h.5c.2 0 .4 0 .6.5l.9 2.1c.1.2.1.4 0 .5l-.3.5-.4.4c-.1.1-.3.3-.1.6.2.3.8 1.3 1.7 2.1 1.1 1 2.1 1.3 2.4 1.5.3.1.5.1.6-.1l.9-1.1c.2-.3.4-.2.7-.1l2 1c.3.1.5.2.5.3.1.2.1.7-.1 1.3z"/></svg>',
    send: P('<path d="M22 2L11 13M22 2l-7 20-4-9-9-4 20-7z"/>'),
    star: P('<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>'),
    calendar: P('<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>'),
    link: P('<path d="M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1"/>'),
    welcome: P('<path d="M4 5h16v11H8l-4 4V5z"/>'),
    up: P('<path d="M12 19V5M5 12l7-7 7 7"/>'), down: P('<path d="M12 5v14M19 12l-7 7-7-7"/>'),
    user: P('<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4-6 8-6s7 2 8 6"/>')
  };
  const TYPE_UI = {
    single: ['#6D5EF5', P('<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3.5" fill="currentColor"/>')],
    multiple: ['#7C3AED', P('<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8 12l3 3 5-6"/>')],
    yesno: ['#0EA5E9', P('<path d="M7 11v9H4v-9h3zM7 11l4-8c1.5 0 2.5 1 2.5 2.5V9h5a2 2 0 012 2.3l-1.2 7A2 2 0 0117.3 20H7"/>')],
    dropdown: ['#0891B2', P('<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="M15 11l2 2 2-2M6 12h6"/>')],
    state: ['#059669', P('<path d="M12 21s-7-6.2-7-11.5a7 7 0 0114 0C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>')],
    contact: ['#B98A36', P('<rect x="3" y="5" width="18" height="14" rx="2.5"/><circle cx="9" cy="11" r="2.3"/><path d="M5.5 16.5c.6-1.8 2-2.7 3.5-2.7s2.9.9 3.5 2.7M14.5 10h4M14.5 13.5h3"/>')],
    name: ['#D97706', P('<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4-6 8-6s7 2 8 6"/>')],
    phone: ['#16A34A', P('<path d="M5 4h4l2 5-2.5 1.5a11 11 0 005 5L15 13l5 2v4a2 2 0 01-2 2A16 16 0 013 6a2 2 0 012-2"/>')],
    email: ['#2563EB', P('<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>')],
    text: ['#475569', P('<path d="M5 6h14M12 6v13M9 19h6"/>')],
    textarea: ['#64748B', P('<path d="M4 6h16M4 10h16M4 14h16M4 18h10"/>')],
    number: ['#9333EA', P('<path d="M9 4L7 20M17 4l-2 16M4 9h17M3 15h17"/>')],
    money: ['#15803D', P('<path d="M12 3v18M16.5 7.5c0-1.7-2-3-4.5-3s-4.5 1.3-4.5 3S9.5 10.5 12 11s4.5 1.3 4.5 3.3-2 3.2-4.5 3.2-4.5-1.3-4.5-3"/>')],
    rating: ['#EAB308', P('<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z"/>')],
    nps: ['#F97316', P('<path d="M4 15a8 8 0 0116 0M12 15l4-5"/><circle cx="12" cy="15" r="1.3" fill="currentColor"/>')],
    date: ['#DB2777', P('<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>')],
    cpf: ['#78716C', P('<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7 10h4M7 14h7M16 10h1"/>')],
    cep: ['#0D9488', P('<path d="M12 21s-7-6.2-7-11.5a7 7 0 0114 0C19 14.8 12 21 12 21z"/><path d="M9.5 9.5h5"/>')],
    statement: ['#1F2937', P('<path d="M7 7h4v4H7c0 3 1 4 3 5M14 7h4v4h-4c0 3 1 4 3 5"/>')]
  };
  A.IC = IC; A.TYPE_UI = TYPE_UI;
  A.typeIcon = (type, cls) => { const t = TYPE_UI[type] || TYPE_UI.text; const s = h('span', { class: cls || 'ico', style: { background: t[0] } }); s.innerHTML = t[1]; return s; };
  A.icon = (name) => { const s = h('span', { style: { display: 'contents' } }); s.innerHTML = IC[name] || ''; return s.firstChild; };

  /* ---------- API ---------- */
  async function api(method, url, body) {
    const opt = { method, headers: { 'X-Requested-With': 'wta-forms' } };
    if (body !== undefined) { opt.headers['Content-Type'] = 'application/json'; opt.body = JSON.stringify(body); }
    const r = await fetch(url, opt);
    if (r.status === 401 && !url.startsWith('/api/auth')) { A.go('#/login'); throw new Error('Sessão expirada'); }
    const data = r.headers.get('content-type')?.includes('json') ? await r.json() : await r.text();
    if (!r.ok) throw new Error((data && data.error) || 'Erro ' + r.status);
    return data;
  }
  A.api = api;

  /* ---------- feedback ---------- */
  A.toast = (msg, kind) => {
    const t = h('div', { class: 'toast ' + (kind || 'ok') }, kind === 'bad' ? A.icon('info') : A.icon('check'), msg);
    document.getElementById('toasts').append(t);
    setTimeout(() => { t.style.transition = '.3s'; t.style.opacity = '0'; setTimeout(() => t.remove(), 300); }, kind === 'bad' ? 5000 : 2600);
  };
  A.copy = async (text, msg) => {
    try { await navigator.clipboard.writeText(text); } catch { const ta = h('textarea', { value: text }); document.body.append(ta); ta.select(); document.execCommand('copy'); ta.remove(); }
    A.toast(msg || 'Copiado!');
  };
  A.modal = ({ title, body, foot, wide, onClose }) => {
    const ov = h('div', { class: 'overlay' });
    const close = () => { ov.remove(); m.remove(); document.removeEventListener('keydown', onKey); onClose && onClose(); };
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    const m = h('div', { class: 'modal' + (wide ? ' wide' : '') },
      h('div', { class: 'modal-head' }, h('h3', null, title), h('div', { class: 'spacer' }), h('button', { class: 'btn ghost icon sm', onclick: close }, A.icon('x'))),
      h('div', { class: 'modal-body' }, body), foot ? h('div', { class: 'modal-foot' }, typeof foot === 'function' ? foot(close) : foot) : null);
    ov.addEventListener('click', close);
    document.addEventListener('keydown', onKey);
    document.body.append(ov, m);
    return close;
  };
  A.confirm = (title, text, okLabel, danger) => new Promise((resolve) => {
    let done = false;
    const close = A.modal({
      title, body: h('p', { style: { margin: 0, color: 'var(--ink2)' } }, text),
      foot: (c) => [h('button', { class: 'btn', onclick: () => c() }, 'Cancelar'),
        h('button', { class: 'btn ' + (danger ? 'danger' : 'primary'), onclick: () => { done = true; c(); resolve(true); } }, okLabel || 'Confirmar')],
      onClose: () => { if (!done) resolve(false); }
    });
  });
  A.menu = (anchor, items) => {
    document.querySelectorAll('.menu').forEach((m) => m.remove());
    const m = h('div', { class: 'menu' }, items.map((it) => it === '-' ? h('hr') : h('button', { class: it.danger ? 'danger' : '', onclick: (e) => { e.stopPropagation(); m.remove(); it.onClick(); } }, it.icon ? A.icon(it.icon) : null, it.label)));
    document.body.append(m);
    const r = anchor.getBoundingClientRect();
    const left = Math.min(r.left, innerWidth - m.offsetWidth - 10);
    const top = r.bottom + 6 + m.offsetHeight > innerHeight ? r.top - m.offsetHeight - 6 : r.bottom + 6;
    Object.assign(m.style, { left: left + 'px', top: top + 'px' });
    setTimeout(() => document.addEventListener('click', function off() { m.remove(); document.removeEventListener('click', off); }), 0);
  };
  A.drawer = (build) => {
    const ov = h('div', { class: 'overlay' });
    const d = h('div', { class: 'drawer' });
    const close = () => { ov.remove(); d.remove(); document.removeEventListener('keydown', onKey); };
    const onKey = (e) => { if (e.key === 'Escape') close(); };
    ov.addEventListener('click', close); document.addEventListener('keydown', onKey);
    document.body.append(ov, d);
    build(d, close);
    return close;
  };

  /* ---------- controles ligados a objetos ---------- */
  A.changed = () => {};
  const fire = (opts) => { A.changed(opts && opts.refresh); if (opts && opts.onChange) opts.onChange(); };
  A.input = (obj, key, opts = {}) => {
    const el = h('input', { class: 'in ' + (opts.cls || ''), type: opts.type === 'number' ? 'number' : opts.type || 'text', placeholder: opts.placeholder || '', value: obj[key] == null ? '' : obj[key], step: opts.step, min: opts.min, max: opts.max, maxlength: opts.maxlength, spellcheck: opts.mono ? 'false' : null });
    if (opts.mono) el.classList.add('mono');
    el.addEventListener('input', () => {
      let v = el.value;
      if (opts.type === 'number') v = v === '' ? '' : Number(v);
      if (opts.trim) v = v.trim();
      obj[key] = v; fire(opts);
    });
    return el;
  };
  A.area = (obj, key, opts = {}) => {
    const el = h('textarea', { class: 'in ' + (opts.cls || ''), placeholder: opts.placeholder || '', rows: opts.rows || 3, spellcheck: opts.mono ? 'false' : null });
    el.value = obj[key] || '';
    if (opts.mono) el.classList.add('mono');
    el.addEventListener('input', () => { obj[key] = el.value; fire(opts); });
    return el;
  };
  A.select = (obj, key, options, opts = {}) => {
    const el = h('select', { class: 'in ' + (opts.cls || '') }, options.map(([v, l]) => h('option', { value: v, selected: String(obj[key] == null ? '' : obj[key]) === String(v) }, l)));
    el.addEventListener('change', () => { obj[key] = opts.number ? Number(el.value) : el.value; fire(opts); });
    return el;
  };
  A.toggle = (obj, key, label, help, opts = {}) => {
    const cb = h('input', { type: 'checkbox', checked: opts.invert ? !obj[key] : !!obj[key] });
    cb.addEventListener('change', () => { obj[key] = opts.invert ? !cb.checked : cb.checked; fire(opts); });
    return h('label', { class: 'tg' }, cb, h('span', { class: 'sw' }), h('span', { class: 't' }, label, help ? h('small', null, help) : null));
  };
  A.field = (label, control, help, opts = {}) => h('div', { class: 'f ' + (opts.cls || '') }, label ? h('label', null, label, opts.tag ? h('span', { class: 'badge' }, opts.tag) : null) : null, control, help ? h('div', { class: 'help', html: help }) : null);
  A.color = (obj, key, opts = {}) => {
    const c = h('input', { type: 'color', value: /^#[\da-f]{6}$/i.test(obj[key] || '') ? obj[key] : '#000000' });
    const t = h('input', { type: 'text', value: obj[key] || '', spellcheck: 'false' });
    c.addEventListener('input', () => { obj[key] = c.value; t.value = c.value; fire(opts); });
    t.addEventListener('input', () => { if (/^#[\da-f]{6}$/i.test(t.value)) { obj[key] = t.value; c.value = t.value; fire(opts); } });
    return h('div', { class: 'color' }, c, t);
  };
  A.range = (obj, key, min, max, step, fmt, opts = {}) => {
    const out = h('span', { class: 'badge' }, fmt(obj[key] != null ? obj[key] : min));
    const r = h('input', { type: 'range', min, max, step, value: obj[key] != null ? obj[key] : min });
    r.addEventListener('input', () => { obj[key] = Number(r.value); out.textContent = fmt(obj[key]); fire(opts); });
    return h('div', { class: 'row' }, r, out);
  };
  A.upload = (obj, key, opts = {}) => {
    const thumb = h('div', { class: 'thumb' });
    const url = A.input(obj, key, { placeholder: opts.placeholder || 'Cole um link ou envie um arquivo', onChange: () => paint(), cls: 'sm' });
    const file = h('input', { type: 'file', accept: opts.accept || 'image/*', style: { display: 'none' } });
    const paint = () => {
      const v = obj[key];
      thumb.innerHTML = '';
      if (v && !/\.mp4/i.test(v)) thumb.style.backgroundImage = `url("${v}")`; else { thumb.style.backgroundImage = ''; thumb.append(A.icon(v ? 'check' : 'image')); }
    };
    paint();
    file.addEventListener('change', async () => {
      const f = file.files[0]; if (!f) return;
      if (f.size > 12 * 1024 * 1024) return A.toast('Arquivo maior que 12 MB', 'bad');
      const data = await new Promise((ok) => { const r = new FileReader(); r.onload = () => ok(r.result); r.readAsDataURL(f); });
      try {
        A.toast('Enviando arquivo...');
        const res = await api('POST', '/api/uploads', { name: f.name, data });
        obj[key] = res.url; url.value = res.url; paint(); fire(opts); A.toast('Arquivo enviado');
      } catch (e) { A.toast(e.message, 'bad'); }
      file.value = '';
    });
    return h('div', { class: 'upload' }, thumb, h('div', { class: 'grow' }, url),
      h('button', { class: 'btn sm', type: 'button', onclick: () => file.click() }, A.icon('upload'), 'Enviar'),
      obj[key] ? h('button', { class: 'btn sm ghost icon', type: 'button', title: 'Remover', onclick: (e) => { obj[key] = ''; url.value = ''; paint(); fire(opts); e.currentTarget.remove(); } }, A.icon('x')) : null, file);
  };
  A.seg = (items, value, onPick) => {
    const box = h('div', { class: 'seg' });
    items.forEach(([v, label, icon]) => box.append(h('button', { type: 'button', class: v === value ? 'on' : '', onclick: () => { box.querySelectorAll('button').forEach((b) => b.classList.remove('on')); box.querySelector(`[data-v="${v}"]`).classList.add('on'); onPick(v); }, 'data-v': v }, icon ? A.icon(icon) : null, label)));
    return box;
  };
  A.callout = (html, kind, icon) => h('div', { class: 'callout ' + (kind || '') }, A.icon(icon || 'info'), h('div', { html }));
  A.fmtDate = (iso, withTime = true) => iso ? new Date(iso).toLocaleString('pt-BR', withTime ? { day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' } : { day: '2-digit', month: '2-digit', year: 'numeric' }) : '—';
  A.ago = (iso) => {
    if (!iso) return '—';
    const s = (Date.now() - new Date(iso).getTime()) / 1000;
    if (s < 60) return 'agora'; if (s < 3600) return Math.floor(s / 60) + ' min'; if (s < 86400) return Math.floor(s / 3600) + ' h';
    if (s < 86400 * 30) return Math.floor(s / 86400) + ' d'; return A.fmtDate(iso, false);
  };
  A.pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : 0) + '%';
  A.publicUrl = (slug) => `${location.origin}/${slug}`;

  /* ---------- rotas ---------- */
  const root = document.getElementById('root');
  A.root = root;
  A.go = (hash) => { if (location.hash === hash) route(); else location.hash = hash; };
  A.me = null;

  async function route() {
    const hash = location.hash || '#/';
    if (A.beforeLeave && !A.beforeLeave(hash)) return;
    if (!A.me) {
      try { const r = await api('GET', '/api/auth/me'); A.me = r.user; A.needsSetup = r.needsSetup; } catch { A.me = null; }
    }
    if (!A.me) return renderAuth();
    const m = hash.match(/^#\/form\/([\w-]+)(?:\/(\w+))?/);
    if (m) return A.openWorkspace(m[1], m[2] || 'build');
    A.closeWorkspace && A.closeWorkspace();
    if (hash.startsWith('#/settings')) return shell('settings', renderSettings);
    return shell('forms', renderForms);
  }
  window.addEventListener('hashchange', route);
  A.route = route;

  function shell(active, render) {
    const main = h('div', { class: 'main' });
    root.innerHTML = '';
    root.append(h('div', { class: 'shell' },
      h('aside', { class: 'side' },
        h('div', { class: 'brand' }, h('div', { class: 'brand-mark', html: '<svg viewBox="0 0 24 24" fill="none" stroke="#E8C77A" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7l3.5 11L12 9l5.5 9L21 7"/></svg>' }), h('div', null, 'WTA Forms', h('small', null, 'Qualificação de leads'))),
        h('nav', { class: 'nav' },
          h('a', { href: '#/', class: active === 'forms' ? 'on' : '' }, A.icon('forms'), 'Formulários'),
          h('a', { href: '#/settings', class: active === 'settings' ? 'on' : '' }, A.icon('settings'), 'Configurações')),
        h('div', { class: 'user' }, h('div', { class: 'avatar' }, (A.me.name || A.me.email || '?')[0].toUpperCase()),
          h('div', { class: 'grow ellipsis' }, h('div', { class: 'ellipsis', style: { fontWeight: 600 } }, A.me.name || 'Administrador'), h('div', { class: 'ellipsis', style: { color: '#8D8C88', fontSize: '11.5px' } }, A.me.email)),
          h('button', { title: 'Sair', onclick: logout }, A.icon('logout')))),
      main));
    render(main);
  }
  async function logout() { await api('POST', '/api/auth/logout'); A.me = null; A.go('#/login'); }

  /* ---------- login / primeiro acesso ---------- */
  function renderAuth() {
    const setup = A.needsSetup;
    const st = { name: '', email: '', password: '' };
    const err = h('p', { class: 'err-msg' });
    const btn = h('button', { class: 'btn primary', type: 'submit' }, setup ? 'Criar conta e entrar' : 'Entrar');
    const formEl = h('form', { onsubmit: async (e) => {
      e.preventDefault(); err.textContent = ''; btn.disabled = true;
      try {
        await api('POST', setup ? '/api/auth/setup' : '/api/auth/login', st);
        const r = await api('GET', '/api/auth/me'); A.me = r.user; A.needsSetup = false;
        if (location.hash.startsWith('#/login') || !location.hash) location.hash = '#/'; else route();
      } catch (ex) { err.textContent = ex.message; } finally { btn.disabled = false; }
    } },
    setup ? A.field('Seu nome', A.input(st, 'name', { placeholder: 'Ex.: Rhus Moreira' })) : null,
    A.field('E-mail', A.input(st, 'email', { type: 'email', placeholder: 'voce@empresa.com' })),
    A.field('Senha', A.input(st, 'password', { type: 'password', placeholder: setup ? 'Mínimo 8 caracteres' : '••••••••' })),
    err, btn);
    root.innerHTML = '';
    root.append(h('div', { class: 'auth' }, h('div', { class: 'card' },
      h('div', { class: 'brand-mark', style: { width: '44px', height: '44px', borderRadius: '12px', background: '#111' }, html: '<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="#E8C77A" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7l3.5 11L12 9l5.5 9L21 7"/></svg>' }),
      h('h1', null, setup ? 'Bem-vindo ao WTA Forms' : 'Entrar no painel'),
      h('p', null, setup ? 'Crie a conta de administrador para começar.' : 'Gerencie seus formulários de qualificação.'),
      formEl)));
    setTimeout(() => formEl.querySelector('input')?.focus(), 50);
  }

  /* ---------- lista de formulários ---------- */
  async function renderForms(main) {
    const page = h('div', { class: 'page' });
    main.append(page);
    page.append(h('div', { class: 'page-head' }, h('div', null, h('h1', null, 'Formulários'), h('p', null, 'Cada formulário tem link, design, perguntas, regras e integrações próprios.')),
      h('div', { class: 'spacer' }), h('button', { class: 'btn primary', onclick: newForm }, A.icon('plus'), 'Novo formulário')));
    const grid = h('div', { class: 'forms-grid' });
    page.append(grid);
    let forms;
    try { forms = await api('GET', '/api/forms'); } catch (e) { return A.toast(e.message, 'bad'); }
    const totals = forms.reduce((t, f) => { for (const k of ['views', 'starts', 'leads', 'qualified', 'scheduled']) t[k] += f.stats[k]; return t; }, { views: 0, starts: 0, leads: 0, qualified: 0, scheduled: 0 });
    if (forms.length) page.insertBefore(h('div', { class: 'kpis' },
      kpi('Visitas', totals.views), kpi('Iniciaram', totals.starts, A.pct(totals.starts, totals.views) + ' das visitas'),
      kpi('Leads', totals.leads, A.pct(totals.leads, totals.starts) + ' de quem iniciou'), kpi('Qualificados', totals.qualified, A.pct(totals.qualified, totals.leads) + ' dos leads'),
      kpi('Agendados', totals.scheduled, A.pct(totals.scheduled, totals.qualified) + ' dos qualificados')), grid);
    for (const f of forms) grid.append(formCard(f));
    grid.append(h('button', { class: 'card new-card', onclick: newForm }, h('div', null, A.icon('plus'), h('div', null, 'Criar formulário'))));
  }
  function kpi(label, value, sub) { return h('div', { class: 'card kpi' }, h('span', null, label), h('b', null, Number(value).toLocaleString('pt-BR')), sub ? h('small', null, sub) : null); }
  A.kpi = kpi;

  function formCard(f) {
    const status = f.status === 'archived' ? h('span', { class: 'badge' }, 'Arquivado') : f.status === 'published' ? h('span', { class: 'badge ok dot' }, 'Publicado') : h('span', { class: 'badge warn dot' }, 'Rascunho');
    const menuBtn = h('button', { class: 'menu-btn', onclick: (e) => { e.stopPropagation(); A.menu(menuBtn, formMenu(f)); } }, A.icon('dots'));
    return h('div', { class: 'card fcard', onclick: () => A.go(`#/form/${f.id}/build`) },
      h('div', { class: 'thumb', style: { backgroundImage: f.bg ? `url("${f.bg}")` : `linear-gradient(135deg, ${f.primary || '#C9A45C'}33, #111 70%)` } }, status, h('h3', null, f.name)), menuBtn,
      h('div', { class: 'body' },
        h('div', { class: 'link row' }, A.icon('link'), h('span', { class: 'ellipsis grow mono' }, `/${f.slug}`), f.status === 'published' && f.hasDraft ? h('span', { class: 'badge gold' }, 'Alterações não publicadas') : null),
        h('div', { class: 'fstats' },
          h('div', null, h('b', null, f.stats.views), h('span', null, 'Visitas')),
          h('div', null, h('b', null, f.stats.leads), h('span', null, 'Leads')),
          h('div', null, h('b', null, f.stats.qualified), h('span', null, 'Qualificados')),
          h('div', null, h('b', null, f.stats.scheduled), h('span', null, 'Agendados'))),
        h('div', { class: 'small muted', style: { marginTop: '10px' } }, f.stats.last_response ? `Última resposta há ${A.ago(f.stats.last_response)}` : 'Nenhuma resposta ainda')));
  }
  function formMenu(f) {
    return [
      { label: 'Editar', icon: 'edit', onClick: () => A.go(`#/form/${f.id}/build`) },
      { label: 'Ver respostas', icon: 'inbox', onClick: () => A.go(`#/form/${f.id}/responses`) },
      { label: 'Análise', icon: 'chart', onClick: () => A.go(`#/form/${f.id}/analytics`) },
      { label: 'Copiar link', icon: 'copy', onClick: () => A.copy(A.publicUrl(f.slug), 'Link copiado') },
      { label: 'Abrir formulário', icon: 'ext', onClick: () => window.open(A.publicUrl(f.slug), '_blank') },
      '-',
      { label: 'Duplicar', icon: 'dup', onClick: async () => { const r = await api('POST', `/api/forms/${f.id}/duplicate`); A.toast('Formulário duplicado'); A.go(`#/form/${r.id}/build`); } },
      { label: f.status === 'archived' ? 'Desarquivar' : 'Arquivar', icon: 'archive', onClick: async () => { await api('POST', `/api/forms/${f.id}/archive`, { archived: f.status !== 'archived' }); route(); } },
      { label: 'Excluir', icon: 'trash', danger: true, onClick: async () => {
        if (await A.confirm('Excluir formulário?', `"${f.name}" e todas as ${f.stats.starts} respostas serão apagados para sempre. Se quiser só tirar do ar, use Arquivar.`, 'Excluir para sempre', true)) {
          await api('DELETE', `/api/forms/${f.id}`); A.toast('Formulário excluído'); route();
        } } }
    ];
  }
  A.formMenu = formMenu;

  function newForm() {
    const st = { name: '', template: 'blank' };
    const opt = (v, title, desc, icon) => h('button', { type: 'button', class: 'type-opt', 'data-v': v, style: { alignItems: 'flex-start', padding: '14px' }, onclick: (e) => {
      st.template = v; e.currentTarget.parentElement.querySelectorAll('.type-opt').forEach((b) => { b.style.borderColor = ''; b.style.boxShadow = ''; });
      e.currentTarget.style.borderColor = 'var(--accent)'; e.currentTarget.style.boxShadow = '0 0 0 3px var(--accent-soft)';
    } }, h('span', { class: 'ico', style: { background: v === 'blank' ? '#111' : '#B98A36' } }, A.icon(icon)), h('div', null, h('div', null, title), h('div', { class: 'small muted', style: { fontWeight: 400, marginTop: '2px' } }, desc)));
    const choices = h('div', { class: 'grid2' }, opt('blank', 'Em branco', 'Comece do zero com uma pergunta e a tela de contato.', 'plus'), opt('consorcio', 'Consultoria de Consórcio', '8 perguntas, pontuação, qualificação e agendamento (modelo Servocar).', 'star'));
    setTimeout(() => choices.firstChild.click(), 0);
    A.modal({
      title: 'Novo formulário', body: h('div', null, A.field('Nome interno', A.input(st, 'name', { placeholder: 'Ex.: Consultoria — Promessa 2' }), 'Só você vê este nome. O link pode ser ajustado depois.'), h('div', { class: 'lbl' }, 'Começar com'), choices),
      foot: (close) => [h('button', { class: 'btn', onclick: close }, 'Cancelar'), h('button', { class: 'btn primary', onclick: async () => {
        try { const r = await api('POST', '/api/forms', st); close(); A.go(`#/form/${r.id}/build`); } catch (e) { A.toast(e.message, 'bad'); }
      } }, 'Criar formulário')]
    });
  }

  /* ---------- configurações ---------- */
  async function renderSettings(main) {
    const page = h('div', { class: 'page', style: { maxWidth: '880px' } });
    main.append(page);
    page.append(h('div', { class: 'page-head' }, h('div', null, h('h1', null, 'Configurações'), h('p', null, 'Usuários do painel e segurança.'))));
    const users = await api('GET', '/api/users');
    const list = h('table', { class: 't' }, h('tr', null, h('th', null, 'Nome'), h('th', null, 'E-mail'), h('th', null, 'Desde'), h('th', null, '')),
      users.map((u) => h('tr', null, h('td', null, u.name || '—'), h('td', null, u.email), h('td', null, A.fmtDate(u.created_at, false)),
        h('td', { class: 'num' }, u.id !== A.me.id ? h('button', { class: 'btn xs danger', onclick: async () => { if (await A.confirm('Remover usuário?', `${u.email} perderá o acesso ao painel.`, 'Remover', true)) { await api('DELETE', '/api/users/' + u.id); route(); } } }, 'Remover') : h('span', { class: 'badge' }, 'Você')))));
    const nu = { name: '', email: '', password: '' };
    const pw = { current: '', password: '' };
    page.append(
      h('div', { class: 'card', style: { marginBottom: '16px' } }, h('div', { class: 'card-head' }, h('h3', null, 'Usuários'), h('div', { class: 'spacer' })), h('div', { class: 'table-wrap' }, list),
        h('div', { class: 'card-pad', style: { borderTop: '1px solid var(--line2)' } }, h('div', { class: 'lbl' }, 'Adicionar usuário'),
          h('div', { class: 'grid3' }, A.input(nu, 'name', { placeholder: 'Nome' }), A.input(nu, 'email', { placeholder: 'E-mail' }), A.input(nu, 'password', { type: 'password', placeholder: 'Senha (mín. 8)' })),
          h('button', { class: 'btn primary sm', style: { marginTop: '10px' }, onclick: async () => { try { await api('POST', '/api/users', nu); A.toast('Usuário adicionado'); route(); } catch (e) { A.toast(e.message, 'bad'); } } }, A.icon('plus'), 'Adicionar'))),
      h('div', { class: 'card card-pad' }, h('h3', { style: { marginBottom: '12px' } }, 'Trocar minha senha'),
        h('div', { class: 'grid2' }, A.field('Senha atual', A.input(pw, 'current', { type: 'password' })), A.field('Nova senha', A.input(pw, 'password', { type: 'password', placeholder: 'Mínimo 8 caracteres' }))),
        h('button', { class: 'btn primary sm', onclick: async () => { try { await api('POST', '/api/auth/password', pw); A.toast('Senha alterada'); } catch (e) { A.toast(e.message, 'bad'); } } }, 'Salvar nova senha')),
      h('div', { class: 'callout', style: { marginTop: '16px' } }, A.icon('info'), h('div', { html: 'Backups automáticos do banco são gerados todo dia na pasta <b>data/backups</b> do servidor (últimos 14 dias).' })));
  }

})();
