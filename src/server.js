import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { all, get, run, ballsSince, gameBalls, lastBall } from './db.js';
import { signup, login, requireUser } from './auth.js';
import { ask, isAbusive, facts } from './ai.js';
import { realMatches } from './real.js';
import { openOver, BUCKETS } from './game.js';
import { attach, broadcast, tick, sim, clients, initRedis, isLeader } from './live.js';
import { scorecard } from './scorecard.js';

const { ADMIN_EMAIL, ADMIN_PASSWORD, PORT = 3000 } = process.env;
if (ADMIN_EMAIL && !get('SELECT 1 FROM users WHERE email=?', ADMIN_EMAIL.toLowerCase()))
  signup({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD, name: 'Admin' }, 'admin');

const FILES = { '/': ['index.html', 'text/html'], '/app.js': ['app.js', 'text/javascript'], '/style.css': ['style.css', 'text/css'], '/extras.js': ['extras.js', 'text/javascript'], '/sw.js': ['sw.js', 'text/javascript'], '/manifest.json': ['manifest.json', 'application/manifest+json'] };
const hits = new Map();
function rateLimit(key, max, ms) {
  const now = Date.now(), recent = (hits.get(key) || []).filter(t => now - t < ms);
  if (recent.length >= max) throw { status: 429, message: 'Slow down a little' };
  hits.set(key, [...recent, now]);
}
async function readBody(req) {
  let raw = '';
  for await (const c of req) if ((raw += c).length > 10000) throw { status: 413, message: 'Too large' };
  try { return JSON.parse(raw || '{}') || {}; } catch { throw { status: 400, message: 'Bad JSON' }; }
}
const match = () => ({ id: 'demo', name: 'Nanded Strikers vs Deccan Falcons', status: 'live',
  score: lastBall()?.score ?? null, open: openOver(lastBall()) });

async function api(req, url) {
  const p = url.pathname, post = req.method === 'POST';
  if (p === '/api/health') return { status: 'ok' };
  if (p === '/api/real') return realMatches();
  if (post && p === '/api/auth/signup') return signup(await readBody(req));
  if (post && p === '/api/auth/login') return login(await readBody(req));
  if (p === '/api/matches') return { matches: [match()] };
  if (p === '/api/admin/status') {
    requireUser(req, 'admin');
    return { fans: clients.size, balls: get('SELECT COUNT(*) n FROM balls').n, users: get('SELECT COUNT(*) n FROM users').n,
      uptime: Math.round(process.uptime()), paused: Date.now() < sim.pausedUntil };
  }
  // Pause ends by itself after 30 s, so the demo stays always live.
  if (post && p === '/api/admin/pause') { requireUser(req, 'admin'); sim.pausedUntil = Date.now() + 30000; return { ok: true }; }
  const m = p.match(/^\/api\/matches\/demo(?:\/(\w+))?$/);
  if (!m) throw { status: 404, message: 'Not found' };
  const action = m[1];
  if (!action) return match();
  if (!post && action === 'summaries') return { summaries: all('SELECT data FROM summaries ORDER BY game DESC, innings DESC LIMIT 2').map(r => JSON.parse(r.data)).reverse() };
  if (!post && action === 'scorecard') return { innings: scorecard(gameBalls(lastBall()?.game ?? 1)) };
  if (!post && action === 'summary') { const f = facts(gameBalls(lastBall()?.game ?? 1)); return { lines: [f.score, f.top_scorer, f.top_wicket_taker].filter(Boolean) }; }
  if (!post && action === 'balls') return { balls: ballsSince(Number(url.searchParams.get('since')) || 0) };
  if (!post && action === 'chat') return { messages: all('SELECT name,text,at FROM chat ORDER BY id DESC LIMIT 30').reverse() };
  if (!post && action === 'leaderboard') return { leaderboard: all(
    'SELECT u.name, COALESCE(SUM(p.points),0) AS points FROM predictions p JOIN users u ON u.id=p.user_id GROUP BY u.id ORDER BY points DESC LIMIT 20') };
  if (!post) throw { status: 404, message: 'Not found' };
  if (action === 'simulate') { requireUser(req, 'admin'); return { ball: tick() }; }
  const user = requireUser(req), body = await readBody(req);
  if (action === 'predictions') {
    const open = openOver(lastBall());
    if (!BUCKETS.includes(body.bucket)) throw { status: 400, message: 'Bucket must be 0-5, 6-10 or 11+' };
    if (body.innings !== open.innings || body.over !== open.over) throw { status: 409, message: 'That over is locked or not open yet' };
    try {
      run('INSERT INTO predictions(user_id,game,innings,over,bucket) VALUES(?,?,?,?,?)', user.id, open.game, open.innings, open.over, body.bucket);
    } catch { throw { status: 409, message: 'You already predicted this over' }; }
    return { ok: true, ...open, bucket: body.bucket };
  }
  const text = String((action === 'ask' ? body.question : body.text) ?? '').trim();
  if (!text || text.length > 200) throw { status: 400, message: 'Send 1 to 200 characters' };
  if (action === 'chat') {
    rateLimit(`chat:${user.id}`, 5, 10000);
    if (await isAbusive(text)) throw { status: 422, message: 'Message blocked by moderation' };
    const msg = { name: user.name, text, at: Date.now() };
    run('INSERT INTO chat(user_id,name,text,at) VALUES(?,?,?,?)', user.id, msg.name, text, msg.at);
    broadcast({ type: 'chat', ...msg });
    return msg;
  }
  if (action === 'ask') {
    rateLimit(`ask:${user.id}`, 5, 30000);
    return { answer: await ask(text, gameBalls(lastBall()?.game ?? 1)) };
  }
  throw { status: 404, message: 'Not found' };
}

const server = http.createServer(async (req, res) => {
  const send = (status, type, data) => { res.writeHead(status, { 'content-type': type }); res.end(data); };
  try {
    const url = new URL(req.url, 'http://x');
    const file = FILES[url.pathname];
    if (file) return send(200, file[1], await readFile(new URL(`../public/${file[0]}`, import.meta.url)));
    send(200, 'application/json', JSON.stringify(await api(req, url)));
  } catch (e) {
    if (!e.status) console.error(e);
    send(e.status || 500, 'application/json', JSON.stringify({ error: e.status ? e.message : 'Server error' }));
  }
});
await initRedis();
attach(server);
server.listen(PORT, () => console.log(`http://localhost:${PORT}`));
setInterval(async () => { if (Date.now() < sim.pausedUntil) return; try { if (await isLeader()) tick(); } catch (e) { console.error(e); } }, 2000);
