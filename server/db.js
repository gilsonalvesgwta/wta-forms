const { DatabaseSync } = require('node:sqlite');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
fs.mkdirSync(path.join(DATA_DIR, 'uploads'), { recursive: true });
fs.mkdirSync(path.join(DATA_DIR, 'backups'), { recursive: true });

const db = new DatabaseSync(path.join(DATA_DIR, 'forms.db'));
db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');

db.exec(`
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  email TEXT UNIQUE NOT NULL,
  name TEXT,
  password_hash TEXT NOT NULL,
  role TEXT DEFAULT 'admin',
  created_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE IF NOT EXISTS forms (
  id TEXT PRIMARY KEY,
  slug TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  status TEXT DEFAULT 'draft',
  config TEXT NOT NULL,
  published TEXT,
  published_at TEXT,
  created_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE IF NOT EXISTS responses (
  id TEXT PRIMARY KEY,
  form_id TEXT NOT NULL REFERENCES forms(id) ON DELETE CASCADE,
  token TEXT NOT NULL,
  status TEXT DEFAULT 'in_progress',
  answers TEXT DEFAULT '{}',
  path TEXT DEFAULT '[]',
  last_question_id TEXT,
  score INTEGER DEFAULT 0,
  classification TEXT,
  is_lead INTEGER DEFAULT 0,
  is_qualified INTEGER DEFAULT 0,
  ending_id TEXT,
  name TEXT, email TEXT, phone TEXT, phone_e164 TEXT, state TEXT,
  tracking TEXT DEFAULT '{}',
  meta TEXT DEFAULT '{}',
  meeting TEXT,
  scheduled_at TEXT,
  lead_at TEXT, qualified_at TEXT, completed_at TEXT,
  abandon_notified INTEGER DEFAULT 0,
  created_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_resp_form ON responses(form_id, created_at);
CREATE INDEX IF NOT EXISTS idx_resp_abandon ON responses(is_lead, status, abandon_notified, updated_at);
CREATE TABLE IF NOT EXISTS response_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  response_id TEXT NOT NULL REFERENCES responses(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  data TEXT,
  created_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_events_resp ON response_events(response_id);
CREATE TABLE IF NOT EXISTS form_stats (
  form_id TEXT NOT NULL REFERENCES forms(id) ON DELETE CASCADE,
  day TEXT NOT NULL,
  views INTEGER DEFAULT 0,
  starts INTEGER DEFAULT 0,
  PRIMARY KEY (form_id, day)
);
CREATE TABLE IF NOT EXISTS deliveries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL,             -- webhook | capi
  form_id TEXT,
  response_id TEXT,
  target_id TEXT,
  target_name TEXT,
  event TEXT,
  url TEXT,
  headers TEXT,
  payload TEXT,
  status TEXT DEFAULT 'pending',  -- pending | success | failed
  attempts INTEGER DEFAULT 0,
  last_code INTEGER,
  last_error TEXT,
  last_body TEXT,
  next_attempt_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  created_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  updated_at TEXT DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX IF NOT EXISTS idx_deliv_pending ON deliveries(status, next_attempt_at);
CREATE INDEX IF NOT EXISTS idx_deliv_form ON deliveries(form_id, created_at);
`);

const now = () => new Date().toISOString();
const id = (prefix = '') => prefix + crypto.randomBytes(9).toString('base64url');

function getSetting(key) {
  const r = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
  return r ? r.value : null;
}
function setSetting(key, value) {
  db.prepare('INSERT INTO settings(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, value);
}

function secret() {
  if (process.env.APP_SECRET) return process.env.APP_SECRET;
  let s = getSetting('app_secret');
  if (!s) { s = crypto.randomBytes(32).toString('hex'); setSetting('app_secret', s); }
  return s;
}

const parse = (s, d) => { try { return s ? JSON.parse(s) : d; } catch { return d; } };

function hydrateResponse(r) {
  if (!r) return r;
  r.answers = parse(r.answers, {});
  r.path = parse(r.path, []);
  r.tracking = parse(r.tracking, {});
  r.meta = parse(r.meta, {});
  r.meeting = parse(r.meeting, null);
  return r;
}

function backup() {
  const day = new Date().toISOString().slice(0, 10);
  const file = path.join(DATA_DIR, 'backups', `forms-${day}.db`);
  if (fs.existsSync(file)) return file;
  db.exec(`VACUUM INTO '${file.replace(/'/g, "''")}'`);
  const files = fs.readdirSync(path.join(DATA_DIR, 'backups')).filter((f) => f.endsWith('.db')).sort();
  while (files.length > 14) fs.unlinkSync(path.join(DATA_DIR, 'backups', files.shift()));
  return file;
}

module.exports = { db, DATA_DIR, now, id, getSetting, setSetting, secret, parse, hydrateResponse, backup };
