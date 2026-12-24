const setTheme = t => {
  document.documentElement.dataset.theme = t; localStorage.setItem('theme', t);
  $('#theme').textContent = t === 'light' ? 'Dark mode' : 'Light mode';
};
setTheme(localStorage.getItem('theme') || 'dark');
$('#theme').onclick = () => setTheme(document.documentElement.dataset.theme === 'light' ? 'dark' : 'light');

function view(id) {
  document.querySelectorAll('.view').forEach(v => v.hidden = v.id !== id);
  document.querySelectorAll('#tabs button').forEach(b => b.setAttribute('aria-pressed', b.dataset.view === id));
}
$('#tabs').onclick = e => { if (e.target.dataset.view) view(e.target.dataset.view); };
view('liveView');

let unread = 0;
$('#bell').onclick = () => {
  const show = $('#alerts').hidden;
  $('#alerts').hidden = !show; $('#bell').setAttribute('aria-expanded', show);
  unread = 0; $('#count').textContent = 0;
};
let ready = false;
setTimeout(() => ready = true, 3000); // ignore history loaded on page open
new MutationObserver(records => {
  $('#updated').textContent = `Last updated: ${new Date().toLocaleTimeString()}`;
  $('#comm').replaceChildren(...[...$('#feed').children].map(li => el('li', `${li.children[0].textContent}  ${li.children[2]?.textContent ?? ''}`)));
  const li = records[0].addedNodes[0];
  const mark = li?.children?.[1]?.textContent;
  if (!ready || !['W', '6'].includes(mark)) return;
  if (!unread) $('#alerts').querySelector('li:only-child')?.textContent === 'No alerts yet.' && $('#alerts').replaceChildren();
  $('#alerts').prepend(el('li', `${mark === 'W' ? 'Wicket' : 'Six'} at ${li.children[0].textContent}`));
  while ($('#alerts').children.length > 5) $('#alerts').lastChild.remove();
  if (mark === 'W' && window.Notification?.permission === 'granted') new Notification('Wicket!', { body: `Wicket at ${li.children[0].textContent}` });
  $('#count').textContent = ++unread;
}).observe($('#feed'), { childList: true });
new MutationObserver(() => $('#conn').textContent = `Connection: ${$('#status').textContent}`)
  .observe($('#status'), { childList: true });

function table(head, rows) {
  const t = el('table', ''), wrap = el('div', '', 'scroll');
  [head, ...rows].forEach((cells, i) => t.insertRow().append(...cells.map(c => el(i ? 'td' : 'th', c))));
  wrap.append(t);
  return wrap;
}
const versus = el('div', ''); versus.id = 'versus'; $('.hero').prepend(versus);
async function card() {
  const { innings } = await api(`${base}/scorecard`);
  versus.replaceChildren(...innings.map(i => el('strong', `${i.team} ${i.total.runs}/${i.total.wickets} (${i.total.overs})`)));
  $('#cardView').replaceChildren(...innings.flatMap(i => [el('h2', i.team),
    table(['Batter', 'R', 'B', '4s', '6s'], i.batting.map(p => [p.name + (p.out ? '' : ' *'), p.runs, p.balls, p.fours, p.sixes])),
    table(['Bowler', 'O', 'R', 'W'], i.bowling.map(w => [w.name, w.overs, w.runs, w.wickets]))]));
  $('#statsView').replaceChildren(...innings.flatMap(i => [el('h2', i.team), table(['Stat', 'Value'], Object.entries(i.stats))]));
}
async function admin() {
  if (!token) return void ($('#admin').hidden = true);
  try {
    const s = await api('/api/admin/status');
    $('#admin').hidden = false;
    $('#adminInfo').textContent = `${s.fans} connected, ${s.users} users, ${s.balls} balls, up ${s.uptime}s, simulator ${s.paused ? 'paused' : 'running'}`;
  } catch { $('#admin').hidden = true; }
}
$('#next').onclick = guard(async () => { await api(`${base}/simulate`, {}); });
$('#pause').onclick = guard(async () => { await api('/api/admin/pause', {}); await admin(); });
every(card, 4000);
every(admin, 5000);

$('#bell').addEventListener('click', () => window.Notification?.requestPermission?.());
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
async function innings() {
  const { summaries } = await api(`${base}/summaries`);
  $('#innSummary').replaceChildren(...summaries.flatMap(s => [el('h2', `Innings ${s.innings} summary`), el('p', s.intro), ...s.highlights.map(t => el('p', `• ${t}`))]));
}
every(innings, 15000);
