/* API do painel de gestão (exige login) */
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { db, now, id, DATA_DIR, hydrateResponse, parse } = require('./db');
const { json, send, HttpError, urlOf, rateLimit, clientIp } = require('./http');
const Auth = require('./auth');
const { RESERVED, SLUG_RE, uniqueSlug, loadForm } = require('./forms');
const Templates = require('./templates');
const Engine = require('../shared/engine');
const Int = require('./integrations');

const ok = (res, body) => send(res, 200, body || { ok: true });

function formSummary(f) {
  const s = db.prepare(`SELECT COUNT(*) total, SUM(is_lead) leads, SUM(is_qualified AND is_lead) qualified,
      SUM(status='completed') completed, SUM(scheduled_at IS NOT NULL) scheduled,
      MAX(created_at) last_response FROM responses WHERE form_id=?`).get(f.id);
  const v = db.prepare('SELECT COALESCE(SUM(views),0) views FROM form_stats WHERE form_id=?').get(f.id);
  const cfg = parse(f.config, {});
  return {
    id: f.id, slug: f.slug, name: f.name, status: f.status, created_at: f.created_at, updated_at: f.updated_at,
    published_at: f.published_at, hasDraft: f.published !== f.config, bg: (cfg.theme || {}).bgImage || '', primary: (cfg.theme || {}).primary,
    stats: { views: v.views, starts: s.total || 0, leads: s.leads || 0, qualified: s.qualified || 0, completed: s.completed || 0, scheduled: s.scheduled || 0, last_response: s.last_response }
  };
}

function getFormOr404(fid) {
  const f = loadForm(fid);
  if (!f) throw new HttpError(404, 'Formulário não encontrado');
  return f;
}

function responseFilters(q, formId) {
  const where = ['form_id = ?']; const args = [formId];
  const st = q.get('status');
  if (st === 'completed') where.push(`status='completed'`);
  else if (st === 'in_progress') where.push(`status!='completed'`);
  else if (st === 'lead') where.push('is_lead=1');
  else if (st === 'partial_lead') where.push(`is_lead=1 AND status!='completed'`);
  else if (st === 'qualified') where.push('is_qualified=1 AND is_lead=1');
  else if (st === 'not_qualified') where.push('is_qualified=0 AND is_lead=1');
  else if (st === 'scheduled') where.push('scheduled_at IS NOT NULL');
  else if (st === 'no_contact') where.push('is_lead=0');
  const from = q.get('from'), to = q.get('to');
  if (from) { where.push('created_at >= ?'); args.push(from); }
  if (to) { where.push('created_at <= ?'); args.push(to + 'T23:59:59.999Z'); }
  const term = (q.get('q') || '').trim();
  if (term) {
    where.push('(name LIKE ? OR email LIKE ? OR phone LIKE ? OR phone_e164 LIKE ? OR id = ?)');
    const like = `%${term}%`; const digits = term.replace(/\D/g, '');
    args.push(like, like, like, digits ? `%${digits}%` : like, term);
  }
  for (const k of ['utm_source', 'utm_campaign', 'utm_content', 'utm_term', 'utm_medium']) {
    const v = q.get(k);
    if (v) { where.push(`json_extract(tracking, '$.${k}') = ?`); args.push(v); }
  }
  const cls = q.get('classification');
  if (cls) { where.push('classification = ?'); args.push(cls); }
  return { where: where.join(' AND '), args };
}

function rowSummary(r, cfg) {
  const q = (cfg.questions || []).find((x) => x.id === r.last_question_id);
  return {
    id: r.id, created_at: r.created_at, updated_at: r.updated_at, status: r.status, is_lead: !!r.is_lead, is_qualified: !!r.is_qualified,
    score: r.score, classification: r.classification, name: r.name, email: r.email, phone: r.phone, phone_e164: r.phone_e164, state: r.state,
    scheduled_at: r.scheduled_at, ending_id: r.ending_id, last_question: q ? q.title : null,
    progress: (cfg.questions || []).length ? Math.round((parse(r.path, []).length / cfg.questions.length) * 100) : 0,
    utm_source: parse(r.tracking, {}).utm_source || '', utm_campaign: parse(r.tracking, {}).utm_campaign || '', utm_content: parse(r.tracking, {}).utm_content || ''
  };
}

const csvCell = (v) => {
  const s = v == null ? '' : String(v);
  return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

function sampleRow(form, cfg) {
  const last = db.prepare(`SELECT * FROM responses WHERE form_id=? AND is_lead=1 ORDER BY created_at DESC LIMIT 1`).get(form.id);
  if (last) {
    const r = hydrateResponse(last);
    const ev = Engine.evaluate(cfg, r.answers);
    return Object.assign(r, { answers: ev.answers, contact: ev.contact });
  }
  const answers = {};
  for (const q of cfg.questions || []) {
    if (Engine.hasOptions(q) && q.options && q.options.length) answers[q.id] = q.type === 'multiple' ? [q.options[0].id] : q.options[q.options.length - 1].id;
    else if (q.type === 'contact') { answers[q.id] = {}; for (const f of q.fields || []) answers[q.id][f.key] = { name: 'Maria Teste', phone: '(48) 99999-0000', email: 'maria@exemplo.com', state: 'SC' }[f.type || f.key] || 'Teste'; }
    else if (q.type === 'state') answers[q.id] = 'SC';
    else if (q.type !== 'statement') answers[q.id] = 'Resposta de teste';
  }
  const ev = Engine.evaluate(cfg, answers);
  return { id: 'r_teste', status: 'completed', is_lead: 1, is_qualified: ev.qualified ? 1 : 0, score: ev.score, classification: ev.classification,
    answers: ev.answers, contact: ev.contact, created_at: now(), tracking: { utm_source: 'facebook', utm_medium: 'paid', utm_campaign: 'Campanha Teste', utm_content: 'Promessa 1 - A', utm_term: 'Publico Aberto' } };
}

function register(router) {
  /* ---------- autenticação ---------- */
  router.get('/api/auth/me', async (req, res) => {
    const u = Auth.currentUser(req);
    send(res, 200, { user: u, needsSetup: Auth.userCount() === 0 });
  });
  router.post('/api/auth/setup', async (req, res) => {
    if (Auth.userCount() > 0) throw new HttpError(403, 'Já existe um administrador');
    const b = await json(req);
    if (!b.email || !b.password || String(b.password).length < 8) throw new HttpError(400, 'Informe e-mail e uma senha com pelo menos 8 caracteres');
    const r = db.prepare('INSERT INTO users(email, name, password_hash) VALUES(?,?,?)').run(String(b.email).toLowerCase().trim(), b.name || 'Administrador', Auth.hashPassword(b.password));
    send(res, 200, { ok: true }, { 'Set-Cookie': Auth.createSessionCookie(r.lastInsertRowid, req.headers['x-forwarded-proto'] === 'https') });
  });
  router.post('/api/auth/login', async (req, res) => {
    rateLimit('login:' + clientIp(req), 10, 5 * 60000);
    const b = await json(req);
    const u = db.prepare('SELECT * FROM users WHERE email = ?').get(String(b.email || '').toLowerCase().trim());
    const pw = String(b.password || '');
    if (!u || !(Auth.verifyPassword(pw, u.password_hash) || (pw.trim() !== pw && Auth.verifyPassword(pw.trim(), u.password_hash)))) throw new HttpError(401, 'E-mail ou senha incorretos');
    send(res, 200, { ok: true }, { 'Set-Cookie': Auth.createSessionCookie(u.id, req.headers['x-forwarded-proto'] === 'https') });
  });
  router.post('/api/auth/logout', async (req, res) => send(res, 200, { ok: true }, { 'Set-Cookie': Auth.clearCookie() }));
  router.post('/api/auth/password', async (req, res) => {
    const u = Auth.requireUser(req); const b = await json(req);
    const full = db.prepare('SELECT * FROM users WHERE id=?').get(u.id);
    if (!Auth.verifyPassword(b.current || '', full.password_hash)) throw new HttpError(400, 'Senha atual incorreta');
    if (!b.password || String(b.password).length < 8) throw new HttpError(400, 'A nova senha precisa ter pelo menos 8 caracteres');
    db.prepare('UPDATE users SET password_hash=? WHERE id=?').run(Auth.hashPassword(b.password), u.id);
    ok(res);
  });

  /* ---------- usuários ---------- */
  router.get('/api/users', async (req, res) => { Auth.requireUser(req); ok(res, db.prepare('SELECT id, email, name, role, created_at FROM users ORDER BY id').all()); });
  router.post('/api/users', async (req, res) => {
    Auth.requireUser(req); const b = await json(req);
    if (!b.email || !b.password || String(b.password).length < 8) throw new HttpError(400, 'Informe e-mail e senha (mínimo 8 caracteres)');
    try { db.prepare('INSERT INTO users(email, name, password_hash) VALUES(?,?,?)').run(String(b.email).toLowerCase().trim(), b.name || '', Auth.hashPassword(b.password)); }
    catch { throw new HttpError(400, 'Este e-mail já está cadastrado'); }
    ok(res);
  });
  router.delete('/api/users/:id', async (req, res, { params }) => {
    const u = Auth.requireUser(req);
    if (Number(params.id) === u.id) throw new HttpError(400, 'Você não pode remover a si mesmo');
    db.prepare('DELETE FROM users WHERE id=?').run(Number(params.id)); ok(res);
  });

  /* ---------- formulários ---------- */
  router.get('/api/forms', async (req, res) => {
    Auth.requireUser(req);
    const rows = db.prepare(`SELECT * FROM forms ORDER BY CASE status WHEN 'archived' THEN 1 ELSE 0 END, updated_at DESC`).all();
    ok(res, rows.map(formSummary));
  });
  router.post('/api/forms', async (req, res) => {
    Auth.requireUser(req); const b = await json(req);
    const tpl = b.template === 'consorcio' ? Templates.consorcio() : Templates.blank();
    const name = String(b.name || (b.template === 'consorcio' ? 'Consultoria de Consórcio' : 'Novo formulário')).slice(0, 120);
    const fid = id('f_'); const slug = uniqueSlug(b.slug || name);
    const cfg = JSON.stringify(tpl);
    db.prepare('INSERT INTO forms(id, slug, name, status, config) VALUES(?,?,?,?,?)').run(fid, slug, name, 'draft', cfg);
    ok(res, { id: fid, slug });
  });
  router.get('/api/forms/:id', async (req, res, { params }) => {
    Auth.requireUser(req);
    const f = getFormOr404(params.id);
    ok(res, { id: f.id, slug: f.slug, name: f.name, status: f.status, config: f.config, published_at: f.published_at,
      hasDraft: JSON.stringify(f.config) !== JSON.stringify(f.published), isPublished: !!f.published, events: Int.EVENTS, defaultEvents: Int.DEFAULT_EVENTS });
  });
  router.put('/api/forms/:id', async (req, res, { params }) => {
    Auth.requireUser(req);
    const f = getFormOr404(params.id);
    const b = await json(req, 2 * 1024 * 1024);
    let slug = f.slug;
    if (b.slug !== undefined && b.slug !== f.slug) {
      slug = String(b.slug).toLowerCase().trim();
      if (!SLUG_RE.test(slug) || RESERVED.has(slug)) throw new HttpError(400, 'Link inválido: use letras minúsculas, números e hífen (mín. 2 caracteres)');
      if (db.prepare('SELECT id FROM forms WHERE slug=? AND id!=?').get(slug, f.id)) throw new HttpError(400, 'Esse link já está em uso por outro formulário');
    }
    const name = b.name !== undefined ? String(b.name).slice(0, 120) || f.name : f.name;
    const cfg = b.config ? JSON.stringify(b.config) : JSON.stringify(f.config);
    db.prepare('UPDATE forms SET name=?, slug=?, config=?, updated_at=? WHERE id=?').run(name, slug, cfg, now(), f.id);
    const fresh = loadForm(f.id);
    ok(res, { ok: true, slug, hasDraft: JSON.stringify(fresh.config) !== JSON.stringify(fresh.published) });
  });
  router.post('/api/forms/:id/publish', async (req, res, { params }) => {
    Auth.requireUser(req);
    const f = getFormOr404(params.id);
    const cfg = f.config;
    const problems = [];
    if (!(cfg.questions || []).length) problems.push('Adicione pelo menos uma pergunta.');
    if (!(cfg.endings || []).length) problems.push('Adicione pelo menos uma tela final.');
    for (const e of cfg.endings || []) if (e.type === 'calendar' && !(e.calendar || {}).url) problems.push(`A tela final "${e.name}" é de agendamento, mas está sem o link da agenda.`);
    const t = now();
    db.prepare(`UPDATE forms SET published=?, published_at=?, status=CASE WHEN status='archived' THEN 'archived' ELSE 'published' END, updated_at=? WHERE id=?`)
      .run(JSON.stringify(cfg), t, t, f.id);
    ok(res, { ok: true, published_at: t, warnings: problems });
  });
  router.post('/api/forms/:id/unpublish', async (req, res, { params }) => {
    Auth.requireUser(req); getFormOr404(params.id);
    db.prepare(`UPDATE forms SET published=NULL, status='draft', updated_at=? WHERE id=?`).run(now(), params.id); ok(res);
  });
  router.post('/api/forms/:id/discard', async (req, res, { params }) => {
    Auth.requireUser(req); const f = getFormOr404(params.id);
    if (!f.published) throw new HttpError(400, 'Este formulário ainda não foi publicado');
    db.prepare('UPDATE forms SET config=?, updated_at=? WHERE id=?').run(JSON.stringify(f.published), now(), f.id); ok(res);
  });
  router.post('/api/forms/:id/duplicate', async (req, res, { params }) => {
    Auth.requireUser(req); const f = getFormOr404(params.id);
    const fid = id('f_'); const name = f.name + ' (cópia)'; const slug = uniqueSlug(f.slug + '-copia');
    db.prepare('INSERT INTO forms(id, slug, name, status, config) VALUES(?,?,?,?,?)').run(fid, slug, name, 'draft', JSON.stringify(f.config));
    ok(res, { id: fid, slug });
  });
  router.post('/api/forms/:id/archive', async (req, res, { params }) => {
    Auth.requireUser(req); const f = getFormOr404(params.id); const b = await json(req);
    const status = b.archived ? 'archived' : (f.published ? 'published' : 'draft');
    db.prepare('UPDATE forms SET status=?, updated_at=? WHERE id=?').run(status, now(), f.id); ok(res, { status });
  });
  router.delete('/api/forms/:id', async (req, res, { params }) => {
    Auth.requireUser(req); getFormOr404(params.id);
    db.prepare('DELETE FROM deliveries WHERE form_id=?').run(params.id);
    db.prepare('DELETE FROM forms WHERE id=?').run(params.id); ok(res);
  });

  /* ---------- respostas ---------- */
  router.get('/api/forms/:id/responses', async (req, res, { params }) => {
    Auth.requireUser(req); const f = getFormOr404(params.id);
    const q = urlOf(req).searchParams;
    const { where, args } = responseFilters(q, f.id);
    const page = Math.max(1, Number(q.get('page')) || 1); const per = Math.min(200, Number(q.get('per')) || 50);
    const total = db.prepare(`SELECT COUNT(*) n FROM responses WHERE ${where}`).get(...args).n;
    const rows = db.prepare(`SELECT * FROM responses WHERE ${where} ORDER BY created_at DESC LIMIT ? OFFSET ?`).all(...args, per, (page - 1) * per);
    const counts = db.prepare(`SELECT COUNT(*) total, SUM(status='completed') completed, SUM(status!='completed') in_progress, SUM(is_lead) lead,
      SUM(is_lead=1 AND status!='completed') partial_lead, SUM(is_qualified=1 AND is_lead=1) qualified, SUM(is_qualified=0 AND is_lead=1) not_qualified,
      SUM(scheduled_at IS NOT NULL) scheduled, SUM(is_lead=0) no_contact FROM responses WHERE form_id=?`).get(f.id);
    ok(res, { total, page, per, counts, rows: rows.map((r) => rowSummary(r, f.liveConfig)) });
  });

  router.get('/api/responses/:id', async (req, res, { params }) => {
    Auth.requireUser(req);
    const r = hydrateResponse(db.prepare('SELECT * FROM responses WHERE id=?').get(params.id));
    if (!r) throw new HttpError(404, 'Resposta não encontrada');
    const f = loadForm(r.form_id); const cfg = f.liveConfig;
    const qa = [];
    for (const q of cfg.questions || []) {
      if (q.type === 'statement') continue;
      const v = r.answers[q.id];
      qa.push({ id: q.id, key: q.key, title: q.title, type: q.type, answered: Engine.isAnswered(v), answer: Engine.formatAnswer(q, v),
        extra: r.answers[q.id + ':extra'] || '', points: Engine.hasOptions(q) && Engine.isAnswered(v) ? (Array.isArray(v) ? v : [v]).reduce((s, oid) => s + (Number(((q.options || []).find((o) => o.id === oid) || {}).points) || 0), 0) : null,
        visited: r.path.includes(q.id) });
    }
    const events = db.prepare('SELECT type, data, created_at FROM response_events WHERE response_id=? ORDER BY id').all(r.id);
    const deliveries = db.prepare('SELECT id, kind, target_name, event, status, attempts, last_code, last_error, created_at, updated_at FROM deliveries WHERE response_id=? ORDER BY id DESC').all(r.id);
    const ending = (cfg.endings || []).find((e) => e.id === r.ending_id);
    delete r.token;
    ok(res, { response: r, qa, events, deliveries, ending: ending ? ending.name : null, form: { id: f.id, name: f.name } });
  });
  router.delete('/api/responses/:id', async (req, res, { params }) => {
    Auth.requireUser(req); db.prepare('DELETE FROM responses WHERE id=?').run(params.id); ok(res);
  });
  router.post('/api/responses/:id/resend', async (req, res, { params }) => {
    Auth.requireUser(req); const b = await json(req);
    const r = hydrateResponse(db.prepare('SELECT * FROM responses WHERE id=?').get(params.id));
    if (!r) throw new HttpError(404, 'Resposta não encontrada');
    const f = loadForm(r.form_id); const cfg = f.liveConfig; const ev = Engine.evaluate(cfg, r.answers);
    const event = Int.EVENTS[b.event] ? b.event : (r.status === 'completed' ? 'response.completed' : 'lead.created');
    Int.emit(event, f, cfg, Object.assign(r, { answers: ev.answers, contact: ev.contact, ending_name: ((cfg.endings || []).find((e) => e.id === r.ending_id) || {}).name }));
    ok(res, { ok: true, event });
  });

  router.get('/api/forms/:id/export.csv', async (req, res, { params }) => {
    Auth.requireUser(req); const f = getFormOr404(params.id); const cfg = f.liveConfig;
    const q = urlOf(req).searchParams; const { where, args } = responseFilters(q, f.id);
    const rows = db.prepare(`SELECT * FROM responses WHERE ${where} ORDER BY created_at DESC`).all(...args).map(hydrateResponse);
    const qs = (cfg.questions || []).filter((x) => x.type !== 'statement');
    const tkeys = [...new Set(rows.flatMap((r) => Object.keys(r.tracking || {})))].sort();
    const head = ['ID', 'Data', 'Status', 'Lead', 'Qualificado', 'Pontuação', 'Classificação', 'Nome', 'WhatsApp', 'WhatsApp (E.164)', 'E-mail', 'Estado',
      'Agendou em', 'Reunião', 'Tela final', 'Última pergunta', ...qs.flatMap((x) => (x.extra && x.extra.enabled ? [x.title, x.title + ' (complemento)'] : [x.title])), ...tkeys];
    const lines = [head.map(csvCell).join(';')];
    const fmt = (iso) => iso ? new Date(iso).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : '';
    for (const r of rows) {
      const lq = qs.find((x) => x.id === r.last_question_id);
      const ending = (cfg.endings || []).find((e) => e.id === r.ending_id);
      const line = [r.id, fmt(r.created_at), r.status === 'completed' ? 'Concluído' : 'Parcial', r.is_lead ? 'Sim' : 'Não', r.is_qualified ? 'Sim' : 'Não', r.score, r.classification || '',
        r.name || '', r.phone || '', r.phone_e164 || '', r.email || '', r.state || '', fmt(r.scheduled_at), r.meeting && r.meeting.start_time ? fmt(r.meeting.start_time) : '',
        ending ? ending.name : '', lq ? lq.title : '',
        ...qs.flatMap((x) => { const a = Engine.formatAnswer(x, r.answers[x.id]); return x.extra && x.extra.enabled ? [a, r.answers[x.id + ':extra'] || ''] : [a]; }),
        ...tkeys.map((k) => r.tracking[k] || '')];
      lines.push(line.map(csvCell).join(';'));
    }
    const fname = `respostas-${f.slug}-${new Date().toISOString().slice(0, 10)}.csv`;
    send(res, 200, '﻿' + lines.join('\r\n'), { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${fname}"` });
  });

  /* ---------- análise ---------- */
  router.get('/api/forms/:id/analytics', async (req, res, { params }) => {
    Auth.requireUser(req); const f = getFormOr404(params.id); const cfg = f.liveConfig;
    const q = urlOf(req).searchParams;
    const to = q.get('to') || new Date().toISOString().slice(0, 10);
    const from = q.get('from') || new Date(Date.now() - 29 * 86400000).toISOString().slice(0, 10);
    const rows = db.prepare(`SELECT id, status, is_lead, is_qualified, score, classification, scheduled_at, path, answers, tracking, meta, created_at, state
      FROM responses WHERE form_id=? AND created_at >= ? AND created_at <= ?`).all(f.id, from, to + 'T23:59:59.999Z');
    const stats = db.prepare('SELECT day, views, starts FROM form_stats WHERE form_id=? AND day >= ? AND day <= ? ORDER BY day').all(f.id, from, to);
    const views = stats.reduce((s, x) => s + x.views, 0);
    const days = {};
    for (let d = new Date(from + 'T12:00:00Z'); d <= new Date(to + 'T12:00:00Z'); d = new Date(d.getTime() + 86400000)) days[d.toISOString().slice(0, 10)] = { day: d.toISOString().slice(0, 10), views: 0, starts: 0, leads: 0, qualified: 0, scheduled: 0 };
    for (const s of stats) if (days[s.day]) { days[s.day].views = s.views; }
    const t = { views, starts: rows.length, leads: 0, qualified: 0, completed: 0, scheduled: 0, scoreSum: 0 };
    const reach = {}; const answeredCount = {}; const dims = {}; const dist = {}; const classes = {};
    const dimKeys = ['utm_source', 'utm_campaign', 'utm_content', 'utm_term', 'utm_medium', 'device', 'state'];
    for (const r of rows) {
      const path = parse(r.path, []); const ans = parse(r.answers, {}); const tr = parse(r.tracking, {}); const meta = parse(r.meta, {});
      const day = new Date(new Date(r.created_at).getTime() - 3 * 3600000).toISOString().slice(0, 10);
      if (days[day]) { days[day].starts++; if (r.is_lead) days[day].leads++; if (r.is_lead && r.is_qualified) days[day].qualified++; if (r.scheduled_at) days[day].scheduled++; }
      if (r.is_lead) t.leads++; if (r.is_lead && r.is_qualified) t.qualified++; if (r.status === 'completed') t.completed++; if (r.scheduled_at) t.scheduled++;
      t.scoreSum += r.score || 0;
      if (r.classification) classes[r.classification] = (classes[r.classification] || 0) + 1;
      for (const qid of path) reach[qid] = (reach[qid] || 0) + 1;
      for (const qq of cfg.questions || []) {
        const v = ans[qq.id];
        if (!Engine.isAnswered(v)) continue;
        answeredCount[qq.id] = (answeredCount[qq.id] || 0) + 1;
        if (Engine.hasOptions(qq)) { dist[qq.id] = dist[qq.id] || {}; for (const oid of (Array.isArray(v) ? v : [v])) dist[qq.id][oid] = (dist[qq.id][oid] || 0) + 1; }
        if (qq.type === 'state') { dist[qq.id] = dist[qq.id] || {}; dist[qq.id][v] = (dist[qq.id][v] || 0) + 1; }
      }
      for (const k of dimKeys) {
        const val = k === 'device' ? meta.device || '—' : k === 'state' ? r.state || '—' : tr[k] || '(sem valor)';
        dims[k] = dims[k] || {}; const d = dims[k][val] = dims[k][val] || { value: val, starts: 0, leads: 0, qualified: 0, completed: 0, scheduled: 0 };
        d.starts++; if (r.is_lead) d.leads++; if (r.is_lead && r.is_qualified) d.qualified++; if (r.status === 'completed') d.completed++; if (r.scheduled_at) d.scheduled++;
      }
    }
    const funnel = (cfg.questions || []).map((qq) => ({ id: qq.id, title: qq.title, type: qq.type, reached: reach[qq.id] || 0, answered: answeredCount[qq.id] || 0 }));
    const distribution = (cfg.questions || []).filter((qq) => dist[qq.id]).map((qq) => ({
      id: qq.id, title: qq.title,
      options: Engine.hasOptions(qq) ? (qq.options || []).map((o) => ({ label: o.label, count: dist[qq.id][o.id] || 0 }))
        : Object.entries(dist[qq.id]).sort((a, b) => b[1] - a[1]).map(([k, n]) => ({ label: k, count: n }))
    }));
    const dimensions = {};
    for (const k of dimKeys) dimensions[k] = Object.values(dims[k] || {}).sort((a, b) => b.qualified - a.qualified || b.leads - a.leads || b.starts - a.starts).slice(0, 50);
    ok(res, { from, to, totals: Object.assign(t, { avgScore: rows.length ? Math.round(t.scoreSum / rows.length) : 0 }), series: Object.values(days), funnel, distribution, dimensions, classes });
  });

  /* ---------- integrações ---------- */
  router.get('/api/forms/:id/deliveries', async (req, res, { params }) => {
    Auth.requireUser(req); getFormOr404(params.id);
    const st = urlOf(req).searchParams.get('status');
    const rows = db.prepare(`SELECT d.id, d.kind, d.target_name, d.event, d.status, d.attempts, d.last_code, d.last_error, d.last_body, d.created_at, d.updated_at, d.next_attempt_at,
      d.response_id, r.name FROM deliveries d LEFT JOIN responses r ON r.id = d.response_id WHERE d.form_id=? AND NOT (d.event='page_view' AND d.status='success') ${st ? 'AND d.status=?' : ''} ORDER BY d.id DESC LIMIT 200`)
      .all(...(st ? [params.id, st] : [params.id]));
    const counts = db.prepare(`SELECT status, COUNT(*) n FROM deliveries WHERE form_id=? GROUP BY status`).all(params.id);
    ok(res, { rows, counts: Object.fromEntries(counts.map((c) => [c.status, c.n])) });
  });
  router.get('/api/deliveries/:id', async (req, res, { params }) => {
    Auth.requireUser(req);
    const d = db.prepare('SELECT * FROM deliveries WHERE id=?').get(Number(params.id));
    if (!d) throw new HttpError(404, 'Envio não encontrado');
    d.url = d.kind === 'capi' ? d.url.replace(/access_token=[^&]+/, 'access_token=•••') : d.url;
    d.payload = parse(d.payload, {}); d.headers = Object.keys(parse(d.headers, {}));
    ok(res, d);
  });
  router.post('/api/deliveries/:id/retry', async (req, res, { params }) => { Auth.requireUser(req); Int.retry(Number(params.id)); ok(res); });
  router.post('/api/forms/:id/webhooks/test', async (req, res, { params }) => {
    Auth.requireUser(req); const f = getFormOr404(params.id); const b = await json(req);
    if (!/^https?:\/\//.test(b.url || '')) throw new HttpError(400, 'Informe uma URL começando com https://');
    const cfg = f.config;
    const row = sampleRow(f, cfg);
    const payload = Engine.buildPayload(cfg, f, row, { event: b.event || 'lead.created', event_id: 'teste-' + Date.now() });
    payload.test = true;
    const headers = {}; for (const h of b.headers || []) if (h && h.key) headers[h.key] = h.value || '';
    ok(res, Object.assign(await Int.testWebhook(b.url, headers, payload), { payload }));
  });
  router.get('/api/forms/:id/payload-sample', async (req, res, { params }) => {
    Auth.requireUser(req); const f = getFormOr404(params.id);
    ok(res, Engine.buildPayload(f.config, f, sampleRow(f, f.config), { event: 'lead.created', event_id: 'exemplo' }));
  });

  /* ---------- uploads ---------- */
  router.post('/api/uploads', async (req, res) => {
    Auth.requireUser(req);
    const b = await json(req, 16 * 1024 * 1024);
    const m = /^data:(image\/(png|jpe?g|webp|gif|avif)|video\/mp4);base64,(.+)$/s.exec(b.data || '');
    if (!m) throw new HttpError(400, 'Envie uma imagem (JPG, PNG, WEBP, GIF) ou vídeo MP4');
    const ext = m[1] === 'video/mp4' ? 'mp4' : m[2].replace('jpeg', 'jpg');
    const buf = Buffer.from(m[3], 'base64');
    if (buf.length > 12 * 1024 * 1024) throw new HttpError(413, 'Arquivo maior que 12 MB');
    const name = `${Date.now().toString(36)}-${crypto.randomBytes(5).toString('hex')}.${ext}`;
    fs.writeFileSync(path.join(DATA_DIR, 'uploads', name), buf);
    ok(res, { url: `/uploads/${name}` });
  });
}

module.exports = { register };
