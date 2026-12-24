import { WebSocketServer } from 'ws';
import { randomUUID } from 'node:crypto';
import { all, run, ballsSince, gameBalls, lastBall } from './db.js';
import { nextBall, openOver, bucketOf, points, TEAMS } from './game.js';
import { scorecard, highlights } from './scorecard.js';
import { commentary, template, summarize } from './ai.js';

export const clients = new Set();
export const sim = { pausedUntil: 0 };
const ID = randomUUID(), CHANNEL = 'krik:events', LEADER = 'krik:leader';
let redis = null;
const deliver = s => { for (const ws of clients) if (ws.readyState === 1) ws.send(s); };
// With Redis every instance publishes and every instance delivers to its own sockets.
export const broadcast = msg => {
  const s = JSON.stringify(msg);
  if (redis) redis.publish(CHANNEL, s).catch(console.error); else deliver(s);
};
export async function initRedis() {
  if (!process.env.REDIS_URL) return;
  const { createClient } = await import('redis');
  redis = createClient({ url: process.env.REDIS_URL });
  const sub = redis.duplicate();
  redis.on('error', console.error); sub.on('error', console.error);
  await Promise.all([redis.connect(), sub.connect()]);
  await sub.subscribe(CHANNEL, deliver);
}
// Only one instance runs the simulator at a time.
export async function isLeader() {
  if (!redis) return true;
  if (await redis.set(LEADER, ID, { NX: true, PX: 6000 })) return true;
  if ((await redis.get(LEADER)) !== ID) return false;
  await redis.pExpire(LEADER, 6000);
  return true;
}
async function summariseInnings(b) {
  const lines = highlights(scorecard(gameBalls(b.game)).find(c => c.team === TEAMS[b.innings - 1].name));
  const data = { innings: b.innings, intro: (await summarize(lines)) || 'Innings complete.', highlights: lines };
  run('INSERT OR REPLACE INTO summaries VALUES(?,?,?)', b.game, b.innings, JSON.stringify(data));
  broadcast({ type: 'summary', ...data });
}

export function attach(server) {
  const wss = new WebSocketServer({ noServer: true });
  server.on('upgrade', (req, socket, head) => {
    const url = new URL(req.url, 'http://x');
    if (url.pathname !== '/ws' || url.searchParams.get('matchId') !== 'demo') return socket.destroy();
    wss.handleUpgrade(req, socket, head, ws => {
      // Replay and subscribe in one synchronous block: no ball can slip between them.
      for (const b of ballsSince(Number(url.searchParams.get('since')) || 0)) ws.send(JSON.stringify(b));
      clients.add(ws);
      ws.on('close', () => clients.delete(ws));
      ws.on('error', () => ws.terminate());
    });
  });
}

function scoreOver({ game, innings, over }) {
  const actual = bucketOf(gameBalls(game).filter(b => b.innings === innings && b.over === over)
    .reduce((n, b) => n + b.runs, 0));
  for (const p of all('SELECT rowid AS id, bucket FROM predictions WHERE game=? AND innings=? AND over=? AND points IS NULL', game, innings, over))
    run('UPDATE predictions SET points=? WHERE rowid=?', points(p.bucket, actual), p.id);
  broadcast({ type: 'scored', innings, over, actual });
}

export function tick() {
  const last = lastBall();
  const open = openOver(last);
  const { game, innings } = last && !last.end ? last : open;
  const balls = gameBalls(game);
  const target = innings === 2 ? balls.filter(b => b.innings === 1).at(-1).score.runs + 1 : null;
  const ball = nextBall(balls.filter(b => b.innings === innings), game, innings, target);
  ball.commentary = template(ball);
  const seq = Number(run('INSERT INTO balls(game,innings,over,data) VALUES(?,?,?,?)',
    game, innings, ball.over, JSON.stringify(ball)).lastInsertRowid);
  broadcast({ type: 'ball', seq, ...ball });
  if (ball.end || (!ball.extra && ball.ball === 6)) scoreOver(ball);
  if (ball.end) summariseInnings(ball).catch(console.error);
  // Not awaited: a slow LLM never delays the feed.
  commentary(ball).then(text => {
    if (!text) return;
    run('UPDATE balls SET data=? WHERE seq=?', JSON.stringify({ ...ball, commentary: text }), seq);
    broadcast({ type: 'commentary', seq, text });
  }).catch(console.error);
  return { type: 'ball', seq, ...ball };
}
