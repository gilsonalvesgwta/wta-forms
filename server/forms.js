const { db, parse } = require('./db');

const RESERVED = new Set(['admin', 'api', 'assets', 'shared', 'uploads', 'f', 'preview', 'health', 'login', 'favicon.ico', 'robots.txt', 'sitemap.xml']);
const SLUG_RE = /^[a-z0-9][a-z0-9-]{1,60}$/;

function slugify(s) {
  return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'formulario';
}

function uniqueSlug(base, exceptId) {
  let s = slugify(base); if (RESERVED.has(s) || s.length < 2) s = 'form-' + s;
  let n = 1, cand = s;
  while (db.prepare('SELECT id FROM forms WHERE slug = ? AND id != ?').get(cand, exceptId || '')) cand = `${s}-${++n}`;
  return cand;
}

function hydrate(row) {
  if (!row) return null;
  row.config = parse(row.config, {});
  row.published = parse(row.published, null);
  row.liveConfig = row.published || row.config;
  return row;
}

const loadForm = (id) => hydrate(db.prepare('SELECT * FROM forms WHERE id = ?').get(id));
const loadBySlug = (slug) => hydrate(db.prepare('SELECT * FROM forms WHERE slug = ?').get(String(slug).toLowerCase()));

/** Remove segredos antes de mandar a configuração para o navegador do visitante */
function publicConfig(cfg) {
  const c = JSON.parse(JSON.stringify(cfg || {}));
  if (c.tracking) { delete c.tracking.metaCapiToken; delete c.tracking.metaTestCode; }
  delete c.integrations;
  return c;
}

module.exports = { RESERVED, SLUG_RE, slugify, uniqueSlug, loadForm, loadBySlug, publicConfig };
