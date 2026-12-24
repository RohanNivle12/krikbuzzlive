const $ = s => document.querySelector(s);
const base = '/api/matches/demo';
let token = localStorage.getItem('token'), name = localStorage.getItem('name');
let last = 0, open, overKey, signingUp = false, timer;

async function api(path, body) {
  const res = await fetch(path, { method: body ? 'POST' : 'GET', body: body && JSON.stringify(body),
    headers: token ? { authorization: `Bearer ${token}` } : {} });
  const data = await res.json();
  if (!res.ok) {
    if (res.status === 401 && token) { signOut(); showLogin(); }
    throw new Error(data.error);
  }
  return data;
}
function toast(text) {
  $('#notice').textContent = text; $('#notice').hidden = false;
  clearTimeout(timer); timer = setTimeout(() => $('#notice').hidden = true, 3500);
}
const guard = fn => async e => { e?.preventDefault(); try { await fn(e); } catch (err) { toast(err.message); } };

function showApp() {
  $('#login').hidden = true; $('#app').hidden = false;
  $('#who').textContent = token ? name : '';
  $('#logout').textContent = token ? 'Log out' : 'Log in';
}
function showLogin() { $('#app').hidden = true; $('#login').hidden = false; }
function signOut() { token = name = null; localStorage.removeItem('token'); localStorage.removeItem('name'); }
$('#logout').onclick = () => { signOut(); showLogin(); };
$('#guest').onclick = showApp;
$('#mode').onclick = () => {
  signingUp = !signingUp;
  $('#nameRow').hidden = !signingUp;
  $('#authTitle').textContent = signingUp ? 'Create your account' : 'Log in to predict and chat';
  $('#submit').textContent = signingUp ? 'Create account' : 'Log in';
  $('#mode').textContent = signingUp ? 'Have an account? Log in' : 'New here? Create an account';
  $('#authError').textContent = '';
};
$('#auth').onsubmit = async e => {
  e.preventDefault();
  $('#authError').textContent = '';
  try {
    const data = await api(`/api/auth/${signingUp ? 'signup' : 'login'}`, Object.fromEntries(new FormData(e.target)));
    token = data.token; name = data.user.name;
    localStorage.setItem('token', token); localStorage.setItem('name', name);
    e.target.reset(); showApp();
  } catch (err) { $('#authError').textContent = err.message; }
};
function tab(id) {
  document.querySelectorAll('.panel').forEach(p => p.classList.toggle('active', p.id === id));
  document.querySelectorAll('nav button').forEach(b => b.setAttribute('aria-pressed', b.dataset.tab === id));
}
$('nav').onclick = e => { if (e.target.dataset.tab) tab(e.target.dataset.tab); };
tab(matchMedia('(min-width:820px)').matches ? 'predict' : 'live');

const el = (tag, text, cls = '') => Object.assign(document.createElement(tag), { textContent: text, className: cls });
const dot = b => el('span', b.wicket ? 'W' : b.extra === 'wide' ? 'Wd' : b.extra ? 'Nb' : b.runs,
  'dot' + (b.wicket ? ' w' : b.runs === 4 ? ' four' : b.runs === 6 ? ' six' : ''));
function show(b) {
  if (b.seq <= last) return;
  if (!last) $('#feed').replaceChildren();
  last = b.seq;
  const li = el('li', ''); li.id = `b${b.seq}`;
  li.append(el('small', `${b.over - 1}.${b.ball}`), dot(b), el('span', b.commentary));
  $('#feed').prepend(li);
  while ($('#feed').children.length > 60) $('#feed').lastChild.remove();
  const key = `${b.game}-${b.innings}-${b.over}`;
  if (key !== overKey) { overKey = key; $('#over').replaceChildren(); }
  $('#over').append(dot(b));
  const s = b.score;
  $('#score').textContent = `${s.team} ${s.runs}/${s.wickets}`;
  $('#meta').textContent = `Overs ${s.overs}, run rate ${s.runRate}` + (s.target ? `, target ${s.target}` : '');
}
function chat(m) {
  const li = el('li', '');
  li.append(el('strong', `${m.name}: `), el('span', m.text));
  $('#chat').append(li);
  while ($('#chat').children.length > 60) $('#chat').firstChild.remove();
  $('#chat').scrollTop = $('#chat').scrollHeight;
}
async function refresh() {
  open = (await api(base)).open;
  $('#openLabel').textContent = `Predict innings ${open.innings}, over ${open.over}`;
  const { leaderboard } = await api(`${base}/leaderboard`);
  $('#board').replaceChildren(...leaderboard.map((r, i) => {
    const li = el('li', '');
    li.append(el('span', `${i + 1}. ${r.name}`), el('strong', `${r.points} pts`));
    return li;
  }));
  if (!leaderboard.length) $('#board').append(el('li', 'No predictions yet. Be the first.'));
}
function connect() {
  const ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws?matchId=demo&since=${last}`);
  ws.onopen = () => $('#status').textContent = '● Live';
  ws.onclose = () => { $('#status').textContent = 'Reconnecting…'; setTimeout(connect, 1000); };
  ws.onmessage = e => {
    const m = JSON.parse(e.data);
    if (m.type === 'ball') { show(m); if (m.ball === 1 || m.end) refresh().catch(() => {}); }
    if (m.type === 'commentary') { const t = $(`#b${m.seq} span:last-child`); if (t) t.textContent = m.text; }
    if (m.type === 'chat') chat(m);
    if (m.type === 'scored') refresh().catch(() => {});
  };
}
const needLogin = () => { if (!token) { showLogin(); return true; } return false; };
$('#buckets').onclick = guard(async e => {
  if (e.target.tagName !== 'BUTTON' || needLogin()) return;
  const bucket = e.target.textContent;
  await api(`${base}/predictions`, { innings: open.innings, over: open.over, bucket });
  toast(`Locked in ${bucket} for over ${open.over}`);
});
function bubble(text, who) {
  const li = el('li', text, who);
  $('#thread').append(li);
  $('#thread').scrollTop = $('#thread').scrollHeight;
  return li;
}
$('#ask').onsubmit = guard(async e => {
  if (needLogin()) return;
  const input = e.target[0], question = input.value.trim(), button = e.target.querySelector('button');
  if (!question || button.disabled) return;
  bubble(question, 'me');
  input.value = ''; button.disabled = true;
  const reply = bubble('Checking the scorebook…', 'bot');
  try { reply.textContent = (await api(`${base}/ask`, { question })).answer; }
  catch (err) { reply.textContent = err.message; }
  finally { button.disabled = false; $('#thread').scrollTop = $('#thread').scrollHeight; }
});
$('#say').onsubmit = guard(async e => {
  if (needLogin()) return;
  await api(`${base}/chat`, { text: e.target[0].value }); e.target.reset();
});

token ? showApp() : showLogin();
guard(async () => {
  const { balls } = await api(`${base}/balls?since=0`);
  balls.slice(-30).forEach(show);
  (await api(`${base}/chat`)).messages.forEach(chat);
  await refresh();
})().finally(connect);

// Big result on the pitch graphic follows the latest ball.
new MutationObserver(() => { $('#big').textContent = $('#over').lastChild?.textContent ?? '–'; })
  .observe($('#over'), { childList: true });
async function summary() {
  const { lines } = await api(`${base}/summary`);
  if (lines.length) $('#summary').replaceChildren(...lines.map(t => el('p', t)));
}
async function real() {
  const { matches, note } = await api('/api/real');
  const cards = matches.map(m => {
    const card = el('article', '');
    card.append(el('strong', m.name), ...[...m.score, m.status, m.venue].map(t => el('p', t)));
    return card;
  });
  if (note || !cards.length) cards.unshift(el('p', note || 'No current matches.'));
  $('#realList').replaceChildren(...cards);
}
const every = (fn, ms) => { const go = () => fn().catch(() => {}); go(); setInterval(go, ms); };
every(summary, 10000);
every(real, 5 * 60000);
