import { TEAMS, overs } from './game.js';
export function scorecard(balls) {
  return [1, 2].flatMap(n => {
    const list = balls.filter(b => b.innings === n);
    if (!list.length) return [];
    const bat = {}, bowl = {};
    let dots = 0;
    for (const b of list) {
      const p = bat[b.batter] ||= { name: b.batter, runs: 0, balls: 0, fours: 0, sixes: 0, out: false };
      const w = bowl[b.bowler] ||= { name: b.bowler, legal: 0, runs: 0, wickets: 0 };
      w.runs += b.runs;
      if (b.wicket) { p.out = true; w.wickets++; }
      if (b.extra !== 'wide') p.balls++;
      if (!b.extra) {
        w.legal++; p.runs += b.runs;
        if (b.runs === 4) p.fours++;
        if (b.runs === 6) p.sixes++;
        if (!b.runs) dots++;
      }
    }
    const batting = Object.values(bat);
    return [{ team: TEAMS[n - 1].name, total: list.at(-1).score, batting,
      bowling: Object.values(bowl).map(w => ({ ...w, overs: overs(w.legal) })),
      stats: { Fours: batting.reduce((s, p) => s + p.fours, 0), Sixes: batting.reduce((s, p) => s + p.sixes, 0),
        'Dot balls': dots, 'Run rate': list.at(-1).score.runRate } }];
  });
}

export function highlights(c) {
  const bat = [...c.batting].sort((a, b) => b.runs - a.runs)[0];
  const bowl = [...c.bowling].sort((a, b) => b.wickets - a.wickets || a.runs - b.runs)[0];
  return [`${bat.name} top-scored with ${bat.runs} off ${bat.balls} balls.`,
    `${bowl.name} took ${bowl.wickets} wicket${bowl.wickets === 1 ? '' : 's'} for ${bowl.runs} runs.`,
    `${c.team} finished on ${c.total.runs}/${c.total.wickets} with ${c.stats.Fours} fours and ${c.stats.Sixes} sixes.`];
}
