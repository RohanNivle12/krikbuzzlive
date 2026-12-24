import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';

test('API contract', async t => {
  const server = spawn(process.execPath, ['src/server.js'], { env: { ...process.env, PORT: '3999',
    DB_FILE: ':memory:', JWT_SECRET: 'test', LLM_KEY: '', ADMIN_EMAIL: '' } });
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
  assert.ok((await call('/auth/login', user)).data.token);
  assert.equal((await call('/matches/demo/simulate', {}, token)).status, 403);
  assert.equal((await call('/matches/demo/chat', { text: 'idiot' }, token)).status, 422);
  for (let i = 0; i < 4; i++) assert.equal((await call('/matches/demo/chat', { text: 'go' }, token)).status, 200);
  assert.equal((await call('/matches/demo/chat', { text: 'go' }, token)).status, 429);
  assert.ok(Array.isArray((await call('/matches/demo/balls?since=0')).data.balls));
});
