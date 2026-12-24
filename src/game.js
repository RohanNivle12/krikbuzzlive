// Pure cricket rules: no I/O, so it is easy to test.
export const TEAMS = [
  { name: 'Nanded Strikers', players: ['Arin','Vivaan','Kabir','Reyan','Ishaan','Neil','Dev','Ayaan','Tanish','Om','Yuv'] },
  { name: 'Deccan Falcons', players: ['Rudra','Advik','Samar','Zayan','Hriday','Laksh','Parth','Kiaan','Mihir','Ansh','Veer'] },
];
export const overs = legal => `${Math.floor(legal / 6)}.${legal % 6}`;
export const bucketOf = runs => runs <= 5 ? '0-5' : runs <= 10 ? '6-10' : '11+';
export const BUCKETS = ['0-5', '6-10', '11+'];
// 10 for the right bucket, 3 for a neighbouring one.
export const points = (guess, actual) =>
  [10, 3, 0][Math.abs(BUCKETS.indexOf(guess) - BUCKETS.indexOf(actual))];

export function replay(balls) {
  const s = { runs: 0, wickets: 0, legal: 0, striker: 0, non: 1, next: 2 };
  for (const b of balls) {
    s.runs += b.runs;
    if (b.wicket) { s.wickets++; s.striker = s.next++; }
    else if (!b.extra && b.runs % 2) [s.striker, s.non] = [s.non, s.striker];
    if (!b.extra) {
      s.legal++;
      if (s.legal % 6 === 0) [s.striker, s.non] = [s.non, s.striker];
    }
  }
  return s;
}

export function nextBall(history, game, innings, target, rand = Math.random) {
  const s = replay(history);
  const bat = TEAMS[innings - 1], bowl = TEAMS[2 - innings];
  const over = Math.floor(s.legal / 6) + 1;
  const r = rand();
  let runs = 0, extra = null, wicket = false;
  if (r < 0.05) wicket = true;
  else if (r < 0.09) { runs = 1; extra = r < 0.07 ? 'wide' : 'noball'; }
  else runs = r < 0.40 ? 0 : r < 0.70 ? 1 : r < 0.80 ? 2 : r < 0.82 ? 3 : r < 0.93 ? 4 : 6;
  const ball = { game, innings, over, ball: (s.legal % 6) + 1, runs, extra, wicket,
    batter: bat.players[s.striker], bowler: bowl.players[10 - ((over - 1) % 5)] };
  const a = replay([...history, ball]);
  ball.end = a.legal >= 120 || a.wickets >= 10 || (target !== null && a.runs >= target);
  ball.score = { team: bat.name, runs: a.runs, wickets: a.wickets, overs: overs(a.legal),
    runRate: a.legal ? +(a.runs * 6 / a.legal).toFixed(2) : 0, target };
  return ball;
}

// The only over that accepts predictions: the next one that has not started.
export function openOver(last) {
  if (!last) return { game: 1, innings: 1, over: 1 };
  if (!last.end) return { game: last.game, innings: last.innings, over: last.over + 1 };
  return last.innings === 1
    ? { game: last.game, innings: 2, over: 1 }
    : { game: last.game + 1, innings: 1, over: 1 };
}
