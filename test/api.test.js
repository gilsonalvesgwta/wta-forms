/* Teste ponta a ponta: sobe o servidor, publica o modelo, simula um lead e confere webhooks */
const test = require('node:test');
const assert = require('node:assert');
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

const PORT = 3900 + Math.floor(Math.random() * 90);
const HOOK = PORT + 100;
const BASE = `http://127.0.0.1:${PORT}`;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wtaf-'));
const received = [];
let srv, hook, cookie = '';

const call = async (method, url, body, admin = true) => {
  const headers = { 'Content-Type': 'application/json' };
  if (admin) { headers['X-Requested-With'] = 'wta-forms'; headers.Cookie = cookie; }
  const r = await fetch(BASE + url, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const sc = r.headers.get('set-cookie'); if (sc) cookie = sc.split(';')[0];
  const txt = await r.text();
  try { return { status: r.status, body: JSON.parse(txt) }; } catch { return { status: r.status, body: txt }; }
};
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
async function waitFor(fn, ms = 8000) { const t = Date.now(); while (Date.now() - t < ms) { if (fn()) return true; await wait(100); } return false; }

test.before(async () => {
  hook = http.createServer((req, res) => { let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => { received.push(JSON.parse(b)); res.end('ok'); }); }).listen(HOOK);
  srv = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', path.join(__dirname, '..', 'server', 'index.js')], {
    env: { ...process.env, PORT, DATA_DIR: dir, ADMIN_EMAIL: 'a@a.com', ADMIN_PASSWORD: 'senha12345', QUEUE_MS: '300', SWEEP_MS: '500' }, stdio: 'pipe'
  });
  await waitFor(() => false, 0);
  for (let i = 0; i < 50; i++) { try { await fetch(BASE + '/health'); break; } catch { await wait(100); } }
});
test.after(() => { srv.kill(); hook.close(); fs.rmSync(dir, { recursive: true, force: true }); });

test('fluxo completo do lead', async () => {
  assert.equal((await call('POST', '/api/auth/login', { email: 'a@a.com', password: 'senha12345' })).status, 200);
  const forms = (await call('GET', '/api/forms')).body;
  const f = forms[0];
  const full = (await call('GET', `/api/forms/${f.id}`)).body;
  full.config.integrations.webhooks = [{ id: 'w1', name: 'teste', url: `http://127.0.0.1:${HOOK}/`, events: ['lead.created', 'lead.qualified', 'response.completed', 'lead.abandoned', 'meeting.scheduled'], headers: [], active: true }];
  full.config.integrations.abandonMinutes = 2;
  assert.equal((await call('PUT', `/api/forms/${f.id}`, { config: full.config })).status, 200);
  assert.equal((await call('GET', `/${f.slug}`, null, false)).status, 404, 'rascunho não abre');
  assert.equal((await call('POST', `/api/forms/${f.id}/publish`)).status, 200);
  const page = await call('GET', `/${f.slug}`, null, false);
  assert.equal(page.status, 200);
  assert.ok(!page.body.includes('w1'), 'webhooks não vazam para a página pública');

  // CSRF: sem cabeçalho, alteração é bloqueada
  const blocked = await fetch(BASE + `/api/forms/${f.id}/publish`, { method: 'POST', headers: { Cookie: cookie } });
  assert.equal(blocked.status, 403);

  const tracking = { utm_source: 'facebook', utm_content: 'P2-A', fbclid: 'abc' };
  const a = { q_objetivo: 'o_casa', q_prazo: 'p_agora' };
  const c1 = await call('POST', `/api/p/${f.id}/responses`, { answers: a, last: 'q_patrimonio', tracking }, false);
  assert.equal(c1.status, 201);
  const { id, token } = c1.body;
  assert.equal((await call('PATCH', `/api/p/responses/${id}`, { token: 'errado', answers: a }, false)).status, 404);

  Object.assign(a, { q_patrimonio: 'v_1m', q_parcela: 'pa_4', q_reserva: 'r_nao' });
  let r = await call('PATCH', `/api/p/responses/${id}`, { token, answers: a, last: 'q_contato' }, false);
  assert.equal(r.body.isLead, false);
  a.q_contato = { nome: 'Maria Teste', whatsapp: '(48) 98888-7777', estado: 'SC', email: 'maria@teste.com' };
  r = await call('PATCH', `/api/p/responses/${id}`, { token, answers: a, last: 'q_consorcio' }, false);
  assert.equal(r.body.isLead, true);
  assert.equal(r.body.qualified, true);
  assert.ok(await waitFor(() => received.some((x) => x.event === 'lead.qualified')), 'webhook de qualificado chegou');
  const evs = received.map((x) => x.event);
  assert.deepEqual(evs.slice(0, 2), ['lead.created', 'lead.qualified'], 'ordem dos eventos');
  const lead = received[0];
  assert.equal(lead.phone_e164, '+5548988887777');
  assert.equal(lead.utm_content, 'P2-A');
  assert.equal(lead.answers.parcela, 'R$2.000 a R$4.000');

  // resposta parcial aparece no painel
  const list = (await call('GET', `/api/forms/${f.id}/responses?status=partial_lead`)).body;
  assert.equal(list.total, 1);

  Object.assign(a, { q_consorcio: 'c_nunca', q_decisor: 'd_conjuge' });
  r = await call('PATCH', `/api/p/responses/${id}`, { token, answers: a, last: null, final: true }, false);
  assert.equal(r.body.completed, true);
  assert.equal(r.body.ending, 'e_agenda');
  const s = await call('POST', `/api/p/responses/${id}/scheduled`, { token, provider: 'google' }, false);
  assert.equal(s.status, 200);
  assert.ok(await waitFor(() => received.some((x) => x.event === 'meeting.scheduled')));
  assert.equal(received.filter((x) => x.event === 'lead.created').length, 1, 'lead não duplica');

  // abandono: lead que parou no meio
  const b = { ...a }; delete b.q_consorcio; delete b.q_decisor;
  b.q_contato = { nome: 'José Parado', whatsapp: '(11) 97777-6666', estado: 'SP' };
  const c2 = await call('POST', `/api/p/${f.id}/responses`, { answers: b, last: 'q_consorcio', tracking }, false);
  assert.equal(c2.body.isLead, true);
  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync(path.join(dir, 'forms.db'));
  db.prepare('UPDATE responses SET updated_at=? WHERE id=?').run(new Date(Date.now() - 10 * 60000).toISOString(), c2.body.id);
  db.close();
  assert.ok(await waitFor(() => received.some((x) => x.event === 'lead.abandoned' && x.name === 'José Parado')), 'evento de abandono');

  // exportação e análise
  const csv = await fetch(BASE + `/api/forms/${f.id}/export.csv`, { headers: { Cookie: cookie } }).then((x) => x.text());
  assert.ok(csv.includes('Maria Teste') && csv.includes('José Parado'));
  const an = (await call('GET', `/api/forms/${f.id}/analytics`)).body;
  assert.equal(an.totals.leads, 2);
  assert.equal(an.dimensions.utm_content[0].value, 'P2-A');
});
