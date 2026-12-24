import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';

const wait = ms => new Promise(r => setTimeout(r, ms));
test('API contract', async t => {
  const server = spawn(process.execPath, ['src/server.js'], { env: { ...process.env, PORT: '3999', DB_FILE: ':memory:',
    JWT_SECRET: 'test', LLM_KEY: '', REDIS_URL: '', ADMIN_EMAIL: 'admin@x.co', ADMIN_PASSWORD: 'adminpass1' } });
  t.after(() => server.kill());
  await new Promise((ok, fail) => { server.stdout.once('data', ok); server.once('exit', fail); });
  const call = async (path, body, token) => {
    const res = await fetch(`http://localhost:3999/api${path}`, { method: body ? 'POST' : 'GET',
      body: body && JSON.stringify(body), headers: token ? { authorization: `Bearer ${token}` } : {} });
    return { status: res.status, data: await res.json() };
  };
  assert.equal((await call('/health')).data.status, 'ok');

  const user = { email: 'a@b.co', password: 'secret1', name: 'A' };
  const { token } = (await call('/auth/signup', user)).data;
  assert.equal((await call('/auth/signup', user)).status, 409);
  assert.equal((await call('/auth/login', { ...user, password: 'wrong' })).status, 401);
  assert.ok((await call('/auth/login', user)).data.user);
  const admin = (await call('/auth/login', { email: 'admin@x.co', password: 'adminpass1' })).data;
  assert.equal(admin.user.role, 'admin');

  assert.equal((await call('/matches/demo/simulate', {}, token)).status, 403);
  assert.equal((await call('/matches/demo/simulate', {})).status, 401);
  assert.equal((await call('/matches/demo/simulate', {}, admin.token)).status, 200);
  assert.equal((await call('/matches')).data.matches[0].id, 'demo');

  // Realtime: a socket opened with since=0 replays history, then gets live balls in order.
  const seqs = [];
  const ws = new WebSocket('ws://localhost:3999/ws?matchId=demo&since=0');
  ws.onmessage = e => { const m = JSON.parse(e.data); if (m.type === 'ball') seqs.push(m.seq); };
  await call('/matches/demo/simulate', {}, admin.token);
  await wait(500);
  ws.close();
  assert.ok(seqs.length >= 2);
  assert.deepEqual(seqs, [...seqs].sort((a, b) => a - b));
  const missed = (await call(`/matches/demo/balls?since=${seqs[0]}`)).data.balls.map(b => b.seq);
  assert.equal(missed[0], seqs[0] + 1);

  const { open } = (await call('/matches/demo')).data;
  const pick = { innings: open.innings, over: open.over, bucket: '6-10' };
  assert.equal((await call('/matches/demo/predictions', { ...pick, bucket: '99' }, token)).status, 400);
  assert.equal((await call('/matches/demo/predictions', { ...pick, over: open.over + 5 }, token)).status, 409);
  assert.equal((await call('/matches/demo/predictions', pick, token)).status, 200);
  assert.equal((await call('/matches/demo/predictions', pick, token)).status, 409);
  assert.ok(Array.isArray((await call('/matches/demo/leaderboard')).data.leaderboard));

  assert.match((await call('/matches/demo/ask', { question: 'what is the score?' }, token)).data.answer, /\d+\/\d+/);
  assert.match((await call('/matches/demo/ask', { question: 'will it rain?' }, token)).data.answer, /can't answer/);
  assert.equal((await call('/matches/demo/chat', { text: 'idiot' }, token)).status, 422);
  for (let i = 0; i < 4; i++) assert.equal((await call('/matches/demo/chat', { text: 'go' }, token)).status, 200);
  assert.equal((await call('/matches/demo/chat', { text: 'go' }, token)).status, 429);
});
