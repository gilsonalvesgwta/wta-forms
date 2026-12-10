/*
 * WTA Forms — formulários de qualificação de leads
 * Servidor HTTP sem dependências externas (Node 22+, SQLite embutido).
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const { Router, HttpError, send, urlOf } = require('./http');
const { db, DATA_DIR, backup } = require('./db');
const Auth = require('./auth');
const { loadForm, loadBySlug, uniqueSlug } = require('./forms');
const { renderForm, renderMessage } = require('./render');
const Int = require('./integrations');
const Templates = require('./templates');

const PORT = Number(process.env.PORT || 3000);
const PUBLIC_URL = (process.env.PUBLIC_URL || '').replace(/\/$/, '');
const VERSION = require('../package.json').version + '-' + Date.now().toString(36);
const ROOT = path.join(__dirname, '..');

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
  '.gif': 'image/gif', '.avif': 'image/avif', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.mp4': 'video/mp4', '.woff2': 'font/woff2'
};

const STATIC = [
  ['/assets/', path.join(ROOT, 'public', 'form')],
  ['/admin/assets/', path.join(ROOT, 'public', 'admin')],
  ['/shared/', path.join(ROOT, 'shared')],
  ['/uploads/', path.join(DATA_DIR, 'uploads')]
];

function serveStatic(req, res, pathname) {
  for (const [prefix, dir] of STATIC) {
    if (!pathname.startsWith(prefix)) continue;
    const rel = decodeURIComponent(pathname.slice(prefix.length));
    const file = path.normalize(path.join(dir, rel));
    if (!file.startsWith(dir + path.sep)) return false;
    let st; try { st = fs.statSync(file); } catch { return false; }
    if (!st.isFile()) return false;
    const ext = path.extname(file).toLowerCase();
    const isUpload = prefix === '/uploads/';
    const headers = {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': isUpload ? 'public, max-age=31536000, immutable' : 'public, max-age=300',
      'Content-Length': st.size
    };
    if (isUpload) headers['Content-Security-Policy'] = "default-src 'none'; img-src 'self'; media-src 'self'";
    res.writeHead(200, headers);
    if (req.method === 'HEAD') return res.end(), true;
    fs.createReadStream(file).pipe(res);
    return true;
  }
  return false;
}

function baseUrl(req) {
  if (PUBLIC_URL) return PUBLIC_URL;
  const proto = req.headers['x-forwarded-proto'] || 'http';
  return `${proto}://${req.headers['x-forwarded-host'] || req.headers.host}`;
}

const router = new Router();
require('./public-api').register(router);
require('./admin-api').register(router);

router.get('/health', async (req, res) => send(res, 200, { ok: true, version: VERSION }));

function adminShell(res) {
  const html = fs.readFileSync(path.join(ROOT, 'public', 'admin', 'index.html'), 'utf8').replace(/__V__/g, VERSION);
  send(res, 200, html, { 'Content-Type': 'text/html; charset=utf-8', 'X-Frame-Options': 'DENY', 'Cache-Control': 'no-store' });
}
router.get('/admin', async (req, res) => adminShell(res));
router.get('/', async (req, res) => { res.writeHead(302, { Location: '/admin' }); res.end(); });

router.get('/preview/:id', async (req, res, { params }) => {
  if (!Auth.currentUser(req)) { res.writeHead(302, { Location: '/admin' }); return res.end(); }
  const f = loadForm(params.id);
  if (!f) return send(res, 404, renderMessage('Não encontrado', 'Formulário inexistente.'), { 'Content-Type': 'text/html; charset=utf-8' });
  send(res, 200, renderForm(f, f.config, { preview: true, version: VERSION, baseUrl: baseUrl(req) }), { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
});

function publicPage(req, res, slug) {
  const f = loadBySlug(slug);
  const html = (t, m, s) => send(res, s, renderMessage(t, m), { 'Content-Type': 'text/html; charset=utf-8' });
  if (!f || !f.published || f.status === 'archived') return html('Formulário não encontrado', 'Confira se o link está correto.', 404);
  const base = baseUrl(req);
  send(res, 200, renderForm(f, f.published, { version: VERSION, baseUrl: base, url: `${base}/${f.slug}` }),
    { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' });
}
router.get('/f/:slug', async (req, res, { params }) => publicPage(req, res, params.slug));
router.get('/:slug', async (req, res, { params }) => publicPage(req, res, params.slug));

const server = http.createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  try {
    const { pathname } = urlOf(req);
    if ((req.method === 'GET' || req.method === 'HEAD') && serveStatic(req, res, pathname)) return;
    if (pathname === '/robots.txt') return send(res, 200, 'User-agent: *\nDisallow: /admin\nDisallow: /api\nDisallow: /preview\n');
    if (pathname === '/favicon.ico') { res.writeHead(204); return res.end(); }
    const m = router.match(req.method === 'HEAD' ? 'GET' : req.method, pathname);
    if (!m) return send(res, 404, pathname.startsWith('/api/') ? { error: 'Rota não encontrada' } : renderMessage('Página não encontrada', 'Confira o endereço.'),
      pathname.startsWith('/api/') ? {} : { 'Content-Type': 'text/html; charset=utf-8' });
    await m.handler(req, res, { params: m.params });
  } catch (e) {
    const status = e instanceof HttpError ? e.status : 500;
    if (status === 500) console.error('[erro]', req.method, req.url, e);
    send(res, status, { error: status === 500 ? 'Erro interno. Tente novamente.' : e.message });
  }
});

/* ---------- inicialização ---------- */
Auth.ensureAdminFromEnv();
if (!require('./db').getSetting('mig_2026_12_10')) {
  for (const f of db.prepare('SELECT id, config, published FROM forms').all()) {
    const fix = (s) => (s ? JSON.stringify(Templates.migrateConfig(JSON.parse(s), f.id)) : s);
    db.prepare('UPDATE forms SET config=?, published=? WHERE id=?').run(fix(f.config), fix(f.published), f.id);
  }
  require('./db').setSetting('mig_2026_12_10', '1');
  console.log('[init] ajuste 2026-12-10 aplicado (contato no início, lead.updated)');
}
if (!require('./db').getSetting('mig_2026_12_10b')) {
  for (const f of db.prepare('SELECT id, config, published FROM forms').all()) {
    const fix = (s) => (s ? JSON.stringify(Templates.migrateConfigState(JSON.parse(s), f.id)) : s);
    db.prepare('UPDATE forms SET config=?, published=? WHERE id=?').run(fix(f.config), fix(f.published), f.id);
  }
  require('./db').setSetting('mig_2026_12_10b', '1');
  console.log('[init] ajuste 2026-12-10b aplicado (pergunta de estado)');
}
if (db.prepare('SELECT COUNT(*) n FROM forms').get().n === 0) {
  const cfg = Templates.consorcio();
  db.prepare('INSERT INTO forms(id, slug, name, status, config) VALUES(?,?,?,?,?)')
    .run('f_consorcio', uniqueSlug('consultoria-consorcio'), 'Consultoria de Consórcio — Servocar', 'draft', JSON.stringify(cfg));
  console.log('[init] formulário modelo "Consultoria de Consórcio" criado (rascunho)');
}

setInterval(() => Int.processQueue(), Number(process.env.QUEUE_MS || 15000)).unref();
setInterval(() => { try { Int.sweepAbandoned(loadForm); } catch (e) { console.error('[abandono]', e); } }, Number(process.env.SWEEP_MS || 60000)).unref();
setInterval(() => { try { backup(); } catch (e) { console.error('[backup]', e); } }, 3600000).unref();
setTimeout(() => { try { backup(); } catch (e) { console.error('[backup]', e); } }, 10000).unref();

server.listen(PORT, () => console.log(`[wta-forms] rodando na porta ${PORT}  ·  painel: ${PUBLIC_URL || 'http://localhost:' + PORT}/admin`));

const shutdown = () => { server.close(() => { try { db.close(); } catch {} process.exit(0); }); setTimeout(() => process.exit(0), 5000).unref(); };
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
