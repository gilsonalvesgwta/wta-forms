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

const cleanEnv = (v) => String(v == null ? '' : v).trim().replace(/^(['"])(.*)\1$/, '$2').trim();

/**
 * O administrador principal vem das variáveis da stack (ADMIN_EMAIL / ADMIN_PASSWORD).
 * A cada início: cria esse usuário se não existir e garante que a senha é a da stack.
 * Assim, para trocar ou recuperar a senha, basta mudar a variável e reiniciar.
 */
function ensureAdminFromEnv() {
  const email = cleanEnv(process.env.ADMIN_EMAIL).toLowerCase();
  const pw = cleanEnv(process.env.ADMIN_PASSWORD);
  if (!email && !pw) return;
  if (!email || !pw) { console.warn('[auth] ADMIN_EMAIL e ADMIN_PASSWORD precisam estar os dois preenchidos'); return; }
  if (pw.length < 8) console.warn('[auth] atenção: a senha do administrador tem menos de 8 caracteres');
  const u = db.prepare('SELECT * FROM users WHERE email = ?').get(email);
  if (!u) {
    db.prepare('INSERT INTO users(email, name, password_hash) VALUES(?,?,?)').run(email, cleanEnv(process.env.ADMIN_NAME) || 'Administrador', hashPassword(pw));
    console.log(`[auth] administrador criado: ${email}`);
  } else if (!verifyPassword(pw, u.password_hash)) {
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(pw), u.id);
    console.log(`[auth] senha do administrador ${email} atualizada a partir da stack`);
  } else console.log(`[auth] administrador: ${email}`);
}

module.exports = { hashPassword, verifyPassword, createSessionCookie, clearCookie, currentUser, requireUser, userCount, ensureAdminFromEnv };
