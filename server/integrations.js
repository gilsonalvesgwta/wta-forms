/*
 * Integrações: fila de webhooks (CRM, n8n, Make, Zapier...), Meta Conversions API,
 * Calendly e aviso de lead que abandonou o formulário.
 */
const crypto = require('crypto');
const { db, now, parse } = require('./db');
const Engine = require('../shared/engine');

const EVENTS = {
  'response.started': 'Resposta iniciada (primeira pergunta respondida)',
  'lead.created': 'Lead identificado (informou contato)',
  'lead.updated': 'Lead respondeu mais uma pergunta (atualização)',
  'lead.qualified': 'Lead qualificado',
  'response.completed': 'Formulário concluído',
  'meeting.scheduled': 'Reunião agendada',
  'lead.abandoned': 'Lead abandonou antes de terminar'
};
const DEFAULT_EVENTS = ['lead.created', 'lead.updated', 'lead.qualified', 'response.completed', 'meeting.scheduled', 'lead.abandoned'];

const KIND = { 'lead.created': 'lead', 'lead.qualified': 'qualified', 'response.completed': 'complete', 'meeting.scheduled': 'schedule' };
const eventId = (responseId, kind) => `${responseId}-${kind}`;

const sha = (s) => crypto.createHash('sha256').update(String(s).trim().toLowerCase()).digest('hex');
const BACKOFF_MIN = [1, 5, 30, 120, 360];
const MAX_ATTEMPTS = 6;

function logEvent(responseId, type, data) {
  try { db.prepare('INSERT INTO response_events(response_id, type, data) VALUES(?,?,?)').run(responseId, type, data ? JSON.stringify(data) : null); } catch (e) { /* ignore */ }
}

function enqueue(d) {
  db.prepare(`INSERT INTO deliveries(kind, form_id, response_id, target_id, target_name, event, url, headers, payload)
              VALUES(?,?,?,?,?,?,?,?,?)`).run(d.kind, d.form_id || null, d.response_id || null, d.target_id || null, d.target_name || null,
    d.event || null, d.url, JSON.stringify(d.headers || {}), JSON.stringify(d.payload));
  setImmediate(processQueue);
}

function capiEvent(config, row, event) {
  const t = config.tracking || {};
  if (!t.metaPixelId || !t.metaCapiToken) return null;
  const kind = KIND[event];
  if (!kind) return null;
  const names = t.events || {};
  const name = names[kind];
  if (!name) return null;
  const tr = row.tracking || {};
  const meta = row.meta || {};
  const c = row.contact || {};
  const ud = { client_ip_address: meta.ip || undefined, client_user_agent: meta.ua || undefined, external_id: [sha(row.id)] };
  if (c.email) ud.em = [sha(c.email)];
  if (c.phone_e164) ud.ph = [sha(c.phone_e164.replace(/\D/g, ''))];
  if (c.name) {
    const parts = c.name.trim().split(/\s+/);
    ud.fn = [sha(parts[0])];
    if (parts.length > 1) ud.ln = [sha(parts[parts.length - 1])];
  }
  if (c.state && c.state !== 'EX') { ud.st = [sha(c.state)]; ud.country = [sha('br')]; }
  if (tr.fbp) ud.fbp = tr.fbp;
  if (tr.fbc) ud.fbc = tr.fbc;
  const custom = { form_name: row.form_name, score: row.score || 0, qualified: !!row.is_qualified, classification: row.classification || undefined, content_name: row.form_name };
  if (tr.utm_campaign) custom.utm_campaign = tr.utm_campaign;
  if (tr.utm_content) custom.utm_content = tr.utm_content;
  const body = {
    data: [{
      event_name: name,
      event_time: Math.floor(Date.now() / 1000),
      event_id: eventId(row.id, kind),
      action_source: 'website',
      event_source_url: tr.page_url || undefined,
      user_data: ud,
      custom_data: custom
    }]
  };
  if (t.metaTestCode) body.test_event_code = t.metaTestCode;
  return {
    url: `https://graph.facebook.com/v21.0/${encodeURIComponent(t.metaPixelId)}/events?access_token=${encodeURIComponent(t.metaCapiToken)}`,
    payload: body, name
  };
}

/** Dispara um evento para todos os destinos configurados no formulário */
function emit(event, form, config, row) {
  logEvent(row.id, event);
  const payload = Engine.buildPayload(config, form, row, { event, event_id: KIND[event] ? eventId(row.id, KIND[event]) : `${row.id}-${event}` });
  for (const w of ((config.integrations || {}).webhooks || [])) {
    if (!w || w.active === false || !w.url) continue;
    const evs = w.events && w.events.length ? w.events : DEFAULT_EVENTS;
    if (!evs.includes(event)) continue;
    const headers = {};
    for (const h of w.headers || []) if (h && h.key) headers[h.key] = h.value || '';
    enqueue({ kind: 'webhook', form_id: form.id, response_id: row.id, target_id: w.id, target_name: w.name || 'Webhook', event, url: w.url, headers, payload });
  }
  const capi = capiEvent(config, Object.assign({ form_name: form.name }, row), event);
  if (capi) enqueue({ kind: 'capi', form_id: form.id, response_id: row.id, target_name: `Meta CAPI · ${capi.name}`, event, url: capi.url, payload: capi.payload });
}

/** PageView pela API de Conversões (mesmo event_id do pixel no navegador) */
function capiPageView(form, config, info) {
  const t = config.tracking || {};
  if (!t.metaPixelId || !t.metaCapiToken || !info.event_id) return;
  const ud = { client_ip_address: info.ip || undefined, client_user_agent: info.ua || undefined };
  if (info.fbp) ud.fbp = info.fbp;
  if (info.fbc) ud.fbc = info.fbc;
  const body = { data: [{ event_name: 'PageView', event_time: Math.floor(Date.now() / 1000), event_id: info.event_id, action_source: 'website',
    event_source_url: info.page_url || undefined, user_data: ud, custom_data: { form_name: form.name } }] };
  if (t.metaTestCode) body.test_event_code = t.metaTestCode;
  enqueue({ kind: 'capi', form_id: form.id, target_name: 'Meta CAPI · PageView', event: 'page_view',
    url: `https://graph.facebook.com/v21.0/${encodeURIComponent(t.metaPixelId)}/events?access_token=${encodeURIComponent(t.metaCapiToken)}`, payload: body });
}

let running = false;
async function processQueue() {
  if (running) return;
  running = true;
  try {
    for (let round = 0; round < 10; round++) {
      const rows = db.prepare(`SELECT * FROM deliveries WHERE status = 'pending' AND next_attempt_at <= ? ORDER BY id LIMIT 20`).all(now());
      if (!rows.length) break;
      // em paralelo entre respostas diferentes, mas em ordem dentro da mesma resposta
      const groups = {};
      for (const r of rows) (groups[r.response_id || 'x' + r.id] = groups[r.response_id || 'x' + r.id] || []).push(r);
      await Promise.all(Object.values(groups).map(async (g) => { for (const d of g) await deliver(d); }));
    }
  } catch (e) {
    console.error('[fila] erro', e);
  } finally { running = false; }
}

async function deliver(d) {
  const attempts = d.attempts + 1;
  let code = null, err = null, body = '';
  try {
    const res = await fetch(d.url, {
      method: 'POST',
      headers: Object.assign({ 'Content-Type': 'application/json', 'User-Agent': 'WTA-Forms/1.0' }, parse(d.headers, {})),
      body: d.payload,
      signal: AbortSignal.timeout(15000)
    });
    code = res.status;
    body = (await res.text()).slice(0, 2000);
    if (!res.ok) err = `HTTP ${res.status}`;
  } catch (e) { err = e.name === 'TimeoutError' ? 'Tempo esgotado (15s)' : (e.cause && e.cause.code) || e.message; }
  if (!err) {
    db.prepare(`UPDATE deliveries SET status='success', attempts=?, last_code=?, last_error=NULL, last_body=?, updated_at=? WHERE id=?`).run(attempts, code, body, now(), d.id);
  } else if (attempts >= MAX_ATTEMPTS || (code && code >= 400 && code < 500 && code !== 429 && code !== 408)) {
    db.prepare(`UPDATE deliveries SET status='failed', attempts=?, last_code=?, last_error=?, last_body=?, updated_at=? WHERE id=?`).run(attempts, code, err, body, now(), d.id);
  } else {
    const next = new Date(Date.now() + BACKOFF_MIN[Math.min(attempts - 1, BACKOFF_MIN.length - 1)] * 60000).toISOString();
    db.prepare(`UPDATE deliveries SET attempts=?, last_code=?, last_error=?, last_body=?, next_attempt_at=?, updated_at=? WHERE id=?`).run(attempts, code, err, body, next, now(), d.id);
  }
}

function retry(id) {
  db.prepare(`UPDATE deliveries SET status='pending', next_attempt_at=?, updated_at=? WHERE id=?`).run(now(), now(), id);
  setImmediate(processQueue);
}

async function testWebhook(url, headers, payload) {
  const t0 = Date.now();
  try {
    const res = await fetch(url, {
      method: 'POST', headers: Object.assign({ 'Content-Type': 'application/json', 'User-Agent': 'WTA-Forms/1.0' }, headers || {}),
      body: JSON.stringify(payload), signal: AbortSignal.timeout(15000)
    });
    return { ok: res.ok, status: res.status, ms: Date.now() - t0, body: (await res.text()).slice(0, 1500) };
  } catch (e) { return { ok: false, status: 0, ms: Date.now() - t0, body: (e.cause && e.cause.code) || e.message }; }
}

/** Busca dados do agendamento na API do Calendly (precisa do token pessoal) */
async function fetchCalendly(token, eventUri, inviteeUri) {
  const ok = (u) => typeof u === 'string' && u.startsWith('https://api.calendly.com/');
  if (!token || !ok(eventUri)) return null;
  const get = async (u) => {
    const r = await fetch(u, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(10000) });
    if (!r.ok) throw new Error('Calendly HTTP ' + r.status);
    return (await r.json()).resource;
  };
  try {
    const ev = await get(eventUri);
    const inv = ok(inviteeUri) ? await get(inviteeUri).catch(() => null) : null;
    const loc = ev.location || {};
    return {
      provider: 'calendly', event_uri: eventUri, invitee_uri: inviteeUri || null,
      title: ev.name, start_time: ev.start_time, end_time: ev.end_time,
      location: loc.join_url || loc.location || loc.type || null,
      cancel_url: inv && inv.cancel_url, reschedule_url: inv && inv.reschedule_url,
      invitee_email: inv && inv.email, invitee_name: inv && inv.name
    };
  } catch (e) {
    console.warn('[calendly]', e.message);
    return null;
  }
}

/** A cada minuto: leads que pararam no meio viram evento "lead.abandoned" */
function sweepAbandoned(loadForm) {
  const forms = db.prepare(`SELECT DISTINCT form_id FROM responses WHERE is_lead=1 AND status!='completed' AND abandon_notified=0`).all();
  for (const { form_id } of forms) {
    const form = loadForm(form_id);
    if (!form) continue;
    const cfg = form.liveConfig;
    const minutes = Math.max(2, Number((cfg.integrations || {}).abandonMinutes) || 20);
    const limit = new Date(Date.now() - minutes * 60000).toISOString();
    const rows = db.prepare(`SELECT * FROM responses WHERE form_id=? AND is_lead=1 AND status!='completed' AND abandon_notified=0 AND updated_at < ? LIMIT 200`).all(form_id, limit);
    for (const r of rows) {
      db.prepare('UPDATE responses SET abandon_notified=1 WHERE id=?').run(r.id);
      const row = require('./db').hydrateResponse(r);
      row.contact = Engine.extractContact(cfg, row.answers);
      const lq = (cfg.questions || []).find((q) => q.id === row.last_question_id);
      row.last_question_title = lq ? lq.title : null;
      emit('lead.abandoned', form, cfg, row);
    }
  }
}

module.exports = { capiPageView, capiEvent, EVENTS, DEFAULT_EVENTS, emit, processQueue, retry, testWebhook, fetchCalendly, sweepAbandoned, logEvent, eventId };
