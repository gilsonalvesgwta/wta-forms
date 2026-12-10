/* API pública usada pelo formulário no navegador do visitante */
const crypto = require('crypto');
const { db, now, id, hydrateResponse } = require('./db');
const { json, send, clientIp, rateLimit, HttpError } = require('./http');
const { loadForm } = require('./forms');
const Engine = require('../shared/engine');
const Int = require('./integrations');

const today = () => new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10); // dia em horário de Brasília

function bump(formId, col) {
  db.prepare(`INSERT INTO form_stats(form_id, day, ${col}) VALUES(?, ?, 1)
              ON CONFLICT(form_id, day) DO UPDATE SET ${col} = ${col} + 1`).run(formId, today());
}

function cleanTracking(t) {
  const out = {};
  if (!t || typeof t !== 'object') return out;
  let n = 0;
  for (const k of Object.keys(t)) {
    if (n++ > 80) break;
    if (!/^[\w.-]{1,60}$/.test(k)) continue;
    const v = t[k];
    if (v == null) continue;
    out[k] = typeof v === 'object' ? JSON.stringify(v).slice(0, 1000) : String(v).slice(0, 1000);
  }
  return out;
}

function deviceOf(ua) {
  ua = ua || '';
  const device = /iPad|Tablet/i.test(ua) ? 'tablet' : /Mobi|Android|iPhone/i.test(ua) ? 'mobile' : 'desktop';
  const os = /Android/i.test(ua) ? 'Android' : /iPhone|iPad|iOS/i.test(ua) ? 'iOS' : /Windows/i.test(ua) ? 'Windows' : /Mac OS/i.test(ua) ? 'macOS' : /Linux/i.test(ua) ? 'Linux' : 'Outro';
  const browser = /FBAN|FBAV|FB_IAB/i.test(ua) ? 'Facebook (app)' : /Instagram/i.test(ua) ? 'Instagram (app)' : /Edg\//i.test(ua) ? 'Edge'
    : /SamsungBrowser/i.test(ua) ? 'Samsung' : /Chrome\//i.test(ua) ? 'Chrome' : /Safari\//i.test(ua) ? 'Safari' : /Firefox\//i.test(ua) ? 'Firefox' : 'Outro';
  return { device, os, browser };
}

function liveForm(formId) {
  const form = loadForm(formId);
  if (!form || form.status === 'archived' || !form.published) throw new HttpError(404, 'Formulário não encontrado');
  if (form.published.settings && form.published.settings.closed) throw new HttpError(410, 'Formulário fechado');
  return form;
}

/** Recalcula tudo no servidor e dispara os eventos que ainda não foram disparados */
function processAnswers(form, row, body) {
  const cfg = form.liveConfig;
  const answers = body.answers && typeof body.answers === 'object' ? body.answers : row.answers;
  const ev = Engine.evaluate(cfg, answers);
  const t = now();
  const final = !!body.final && ev.ended;
  const done = final || row.status === 'completed';
  const timing = Engine.qualifyTiming(cfg);
  const qualifiedNow = ev.qualified && (timing === 'asap' || done);
  const becameLead = ev.isLead && !row.is_lead;
  const becameQualified = ev.isLead && qualifiedNow && !row.qualified_at;
  const becameCompleted = final && row.status !== 'completed';
  const answersChanged = JSON.stringify(answers) !== JSON.stringify(row.answers || {});
  const lastQ = typeof body.last === 'string' ? body.last.slice(0, 60) : row.last_question_id;
  const clientPath = Array.isArray(body.path) ? body.path.filter((x) => typeof x === 'string').slice(0, 300) : row.path;

  const upd = {
    answers: JSON.stringify(answers), path: JSON.stringify(clientPath), last_question_id: lastQ,
    score: ev.score, classification: ev.classification, is_lead: ev.isLead || row.is_lead ? 1 : 0,
    is_qualified: qualifiedNow ? 1 : 0,
    name: ev.contact.name || row.name, email: ev.contact.email || row.email, phone: ev.contact.phone || row.phone,
    phone_e164: ev.contact.phone_e164 || row.phone_e164, state: ev.contact.state || row.state,
    status: becameCompleted ? 'completed' : row.status,
    ending_id: ev.ending ? ev.ending.id : row.ending_id,
    lead_at: becameLead ? t : row.lead_at,
    qualified_at: becameQualified ? t : row.qualified_at,
    completed_at: becameCompleted ? t : row.completed_at,
    updated_at: t
  };
  db.prepare(`UPDATE responses SET answers=:answers, path=:path, last_question_id=:last_question_id, score=:score, classification=:classification,
    is_lead=:is_lead, is_qualified=:is_qualified, name=:name, email=:email, phone=:phone, phone_e164=:phone_e164, state=:state, status=:status,
    ending_id=:ending_id, lead_at=:lead_at, qualified_at=:qualified_at, completed_at=:completed_at, updated_at=:updated_at WHERE id=:id`)
    .run(Object.assign({}, upd, { id: row.id }));

  const fresh = Object.assign({}, row, upd, {
    answers: ev.answers, path: clientPath, tracking: row.tracking, meta: row.meta, contact: ev.contact,
    ending_name: ev.ending ? ev.ending.name : null
  });
  if (becameLead) Int.emit('lead.created', form, cfg, fresh);
  else if (row.is_lead && answersChanged && !becameCompleted) Int.emit('lead.updated', form, cfg, fresh);
  if (becameQualified) Int.emit('lead.qualified', form, cfg, fresh);
  if (becameCompleted) Int.emit('response.completed', form, cfg, fresh);

  return {
    id: row.id, token: row.token, isLead: !!fresh.is_lead, qualified: qualifiedNow, score: ev.score,
    classification: ev.classification, ending: ev.ending ? ev.ending.id : null, completed: fresh.status === 'completed'
  };
}

function register(router) {
  router.post('/api/p/:formId/view', async (req, res, { params }) => {
    rateLimit('view:' + clientIp(req), 120, 60000);
    const b = await json(req, 8192).catch(() => ({}));
    const form = loadForm(params.formId);
    if (form && form.published) {
      if (b.count !== false) bump(form.id, 'views');
      if (b.event_id) Int.capiPageView(form, form.published, {
        event_id: String(b.event_id).slice(0, 80), page_url: String(b.page_url || '').slice(0, 900),
        fbp: b.fbp ? String(b.fbp).slice(0, 200) : '', fbc: b.fbc ? String(b.fbc).slice(0, 300) : '',
        ip: clientIp(req), ua: String(req.headers['user-agent'] || '').slice(0, 400)
      });
    }
    send(res, 204, '');
  });

  router.post('/api/p/:formId/responses', async (req, res, { params }) => {
    const ip = clientIp(req);
    rateLimit('start:' + ip, 30, 60000);
    const body = await json(req, 256 * 1024);
    const form = liveForm(params.formId);
    const ua = String(req.headers['user-agent'] || '').slice(0, 400);
    const meta = Object.assign({ ip, ua, lang: String(req.headers['accept-language'] || '').slice(0, 60) }, deviceOf(ua));
    const rid = id('r_');
    const token = crypto.randomBytes(18).toString('base64url');
    db.prepare(`INSERT INTO responses(id, form_id, token, tracking, meta, answers) VALUES(?,?,?,?,?,?)`)
      .run(rid, form.id, token, JSON.stringify(cleanTracking(body.tracking)), JSON.stringify(meta), '{}');
    bump(form.id, 'starts');
    const row = hydrateResponse(db.prepare('SELECT * FROM responses WHERE id=?').get(rid));
    const out = processAnswers(form, row, body);
    Int.emit('response.started', form, form.liveConfig, Object.assign({}, row, { contact: Engine.extractContact(form.liveConfig, row.answers) }));
    send(res, 201, out);
  });

  router.patch('/api/p/responses/:id', async (req, res, { params }) => {
    rateLimit('upd:' + clientIp(req), 240, 60000);
    const body = await json(req, 256 * 1024);
    const row = hydrateResponse(db.prepare('SELECT * FROM responses WHERE id=?').get(params.id));
    if (!row || !body.token || body.token.length !== row.token.length ||
        !crypto.timingSafeEqual(Buffer.from(String(body.token)), Buffer.from(row.token))) throw new HttpError(404, 'Resposta não encontrada');
    const form = loadForm(row.form_id);
    if (!form) throw new HttpError(404, 'Formulário não encontrado');
    if (body.tracking && typeof body.tracking === 'object') {
      const merged = Object.assign(cleanTracking(body.tracking), row.tracking);
      row.tracking = merged;
      db.prepare('UPDATE responses SET tracking=? WHERE id=?').run(JSON.stringify(merged), row.id);
    }
    send(res, 200, processAnswers(form, row, body));
  });

  router.post('/api/p/responses/:id/scheduled', async (req, res, { params }) => {
    rateLimit('sched:' + clientIp(req), 20, 60000);
    const body = await json(req, 16 * 1024);
    const row = hydrateResponse(db.prepare('SELECT * FROM responses WHERE id=?').get(params.id));
    if (!row || String(body.token || '') !== row.token) throw new HttpError(404, 'Resposta não encontrada');
    const form = loadForm(row.form_id);
    const cfg = form.liveConfig;
    let meeting = row.meeting;
    if (!row.scheduled_at) {
      const token = (cfg.integrations || {}).calendlyToken;
      meeting = (body.provider === 'calendly' && await Int.fetchCalendly(token, body.event_uri, body.invitee_uri)) ||
        { provider: String(body.provider || 'manual').slice(0, 20), event_uri: body.event_uri || null, invitee_uri: body.invitee_uri || null, start_time: null };
      const t = now();
      db.prepare('UPDATE responses SET meeting=?, scheduled_at=?, updated_at=? WHERE id=?').run(JSON.stringify(meeting), t, t, row.id);
      const ev = Engine.evaluate(cfg, row.answers);
      Int.emit('meeting.scheduled', form, cfg, Object.assign({}, row, { meeting, scheduled_at: t, answers: ev.answers, contact: ev.contact }));
    }
    send(res, 200, { meeting });
  });
}

module.exports = { register, deviceOf };
