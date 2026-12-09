const crypto = require('crypto');
const { db, secret } = require('./db');
const { parseCookies, HttpError } = require('./http');

const COOKIE = 'wtaf_session';
const MAX_AGE = 60 * 60 * 24 * 30; // 30 dias

function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(String(pw), salt, 64);
  return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`;
}
function verifyPassword(pw, stored) {
  const [alg, saltHex, hashHex] = String(stored || '').split('$');
  if (alg !== 'scrypt') return false;
  const hash = crypto.scryptSync(String(pw), Buffer.from(saltHex, 'hex'), 64);
  return crypto.timingSafeEqual(hash, Buffer.from(hashHex, 'hex'));
}

function sign(data) { return crypto.createHmac('sha256', secret()).update(data).digest('base64url'); }

function createSessionCookie(userId, secure) {
  const exp = Math.floor(Date.now() / 1000) + MAX_AGE;
  const data = `${userId}.${exp}`;
  const val = `${data}.${sign(data)}`;
  return `${COOKIE}=${val}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${MAX_AGE}${secure ? '; Secure' : ''}`;
}
function clearCookie() { return `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`; }

function currentUser(req) {
  const raw = parseCookies(req)[COOKIE];
  if (!raw) return null;
  const parts = raw.split('.');
  if (parts.length !== 3) return null;
  const [uid, exp, sig] = parts;
  const expected = sign(`${uid}.${exp}`);
  if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  if (Number(exp) < Date.now() / 1000) return null;
  return db.prepare('SELECT id, email, name, role FROM users WHERE id = ?').get(Number(uid)) || null;
}

function requireUser(req) {
  const u = currentUser(req);
  if (!u) throw new HttpError(401, 'Faça login para continuar');
  // proteção CSRF: requisições que alteram dados precisam vir do próprio painel
  if (req.method !== 'GET' && req.headers['x-requested-with'] !== 'wta-forms') throw new HttpError(403, 'Requisição bloqueada');
  return u;
}

function userCount() { return db.prepare('SELECT COUNT(*) AS n FROM users').get().n; }

function ensureAdminFromEnv() {
  const email = process.env.ADMIN_EMAIL, pw = process.env.ADMIN_PASSWORD;
  if (!email || !pw || userCount() > 0) return;
  db.prepare('INSERT INTO users(email, name, password_hash) VALUES(?,?,?)').run(email.toLowerCase(), process.env.ADMIN_NAME || 'Administrador', hashPassword(pw));
  console.log(`[auth] usuário administrador criado: ${email}`);
}

module.exports = { hashPassword, verifyPassword, createSessionCookie, clearCookie, currentUser, requireUser, userCount, ensureAdminFromEnv };
