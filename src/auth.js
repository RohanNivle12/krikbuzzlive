import crypto from 'node:crypto';
import { get, run } from './db.js';
const SECRET = process.env.JWT_SECRET;
if (!SECRET) throw new Error('Set JWT_SECRET');
const hmac = s => crypto.createHmac('sha256', SECRET).update(s).digest('base64url');
const hash = (pw, salt = crypto.randomBytes(16).toString('hex')) =>
  `${salt}:${crypto.scryptSync(pw, salt, 64).toString('hex')}`;
const safeEqual = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
const session = u => {
  const body = Buffer.from(JSON.stringify({ id: u.id, exp: Date.now() + 7 * 864e5 })).toString('base64url');
  return { token: `${body}.${hmac(body)}`, user: { id: u.id, email: u.email, name: u.name, role: u.role } };
};

export function signup({ email, password, name }, role = 'fan') {
  if (!/^\S+@\S+\.\S+$/.test(email) || String(password).length < 6 || !String(name || '').trim())
    throw { status: 400, message: 'Valid email, name and 6+ character password required' };
  email = email.toLowerCase();
  if (get('SELECT 1 FROM users WHERE email=?', email)) throw { status: 409, message: 'Email already registered' };
  run('INSERT INTO users(email,name,hash,role) VALUES(?,?,?,?)', email, name.trim().slice(0, 30), hash(password), role);
  return session(get('SELECT * FROM users WHERE email=?', email));
}
export function login({ email, password }) {
  const u = get('SELECT * FROM users WHERE email=?', String(email).toLowerCase());
  if (!u || !safeEqual(hash(String(password), u.hash.split(':')[0]), u.hash))
    throw { status: 401, message: 'Wrong email or password' };
  return session(u);
}
export function requireUser(req, role) {
  const [body, sig] = (req.headers.authorization || '').replace(/^Bearer /, '').split('.');
  if (!body || !sig || !safeEqual(sig, hmac(body))) throw { status: 401, message: 'Log in first' };
  const { id, exp } = JSON.parse(Buffer.from(body, 'base64url'));
  const user = exp > Date.now() && get('SELECT * FROM users WHERE id=?', id);
  if (!user) throw { status: 401, message: 'Session expired' };
  if (role && user.role !== role) throw { status: 403, message: 'Not allowed' };
  return user;
}
