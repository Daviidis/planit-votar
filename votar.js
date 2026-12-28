// Página para votar sin la app. Todo lo que llega del servidor se pinta como texto, nunca como HTML.
import { API, POLL, TEXTS } from './datos.js';
const lang = (navigator.language || '').toLowerCase().startsWith('es') ? 'es' : 'en';
const t = (k, vars = {}) => TEXTS[lang][k].replace(/\{(\w+)\}/g, (_, x) => String(vars[x] ?? ''));
document.documentElement.lang = lang;
document.title = t('webTitle');
const root = document.getElementById('app');
// En el ordenador de desarrollo se usa su propio servidor de pruebas.
const base = ['localhost', '127.0.0.1'].includes(location.hostname) ? '' : API;

function store(key, value) { try { if (value === undefined) return localStorage.getItem(key); localStorage.setItem(key, value); } catch { /* navegación privada */ } return null; }
let guest = store('planit.voto');
if (!/^[a-z0-9]{32}$/.test(guest ?? '')) { guest = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join(''); store('planit.voto', guest); }

let id = '', poll = null, picks = new Set(), nick = store('planit.nombre') ?? '', touched = false, busy = false, say = null;
const el = (tag, props = {}, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids.filter((k) => k !== null)); return n; };
const show = (...kids) => root.replaceChildren(el('p', { className: 'brand', textContent: 'PLANIT' }), ...kids.filter((k) => k !== null));

async function ask(path, body) {
  const r = await fetch(`${base}/api/voto/${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...body, id, guest }), signal: AbortSignal.timeout(20000), credentials: 'omit' }).catch(() => { throw 'offline'; });
  if (!r.ok) throw { 400: 'gone', 404: 'gone', 409: 'shut', 429: 'limit' }[r.status] ?? 'source';
  const p = await r.json().catch(() => { throw 'source'; });
  if (typeof p?.title !== 'string' || !Array.isArray(p.options) || !Array.isArray(p.votes)) throw 'source';
  return p;
}
function web(x) { try { const u = new URL(x); return u.protocol === 'https:' && !u.username ? u : null; } catch { return null; } }
function when(x) {
  const m = /^(\d{4})-(\d\d)-(\d\d)(?: (\d\d):(\d\d))?$/.exec(x ?? '');
  if (!m) return null;
  const d = new Date(+m[1], +m[2] - 1, +m[3], +(m[4] ?? 0), +(m[5] ?? 0));
  return d.toLocaleString(navigator.language, { weekday: 'long', day: 'numeric', month: 'long', ...(m[4] ? { hour: 'numeric', minute: '2-digit' } : {}) });
}
function take(p) { poll = p; if (p.mine && !touched) { picks = new Set(p.mine.picks); nick = p.mine.name; } }
async function run(work) {
  if (busy) return;
  busy = true; say = null; if (poll) draw();
  try { await work(); } catch (e) {
    if (e === 'gone') { busy = false; poll = null; show(el('h1', { textContent: t('gone') }), el('p', { textContent: t('goneBody', { d: POLL.days }) })); return; }
    say = { bad: true, text: t(typeof e === 'string' ? e : 'source') };
    if (e === 'shut') await ask('ver', {}).then(take, () => {});
  }
  busy = false; draw();
}
const load = () => run(async () => take(await ask('ver', {})));
const vote = () => run(async () => { const name = nick.trim(); const p = await ask('votar', { name, picks: [...picks] }); store('planit.nombre', name); touched = false; take(p); say = { text: t('saved') }; });

function draw() {
  const note = say ? el('p', { className: say.bad ? 'bad' : 'ok', textContent: say.text }) : null;
  if (!poll) { show(note ?? el('p', { textContent: t('webLoading') }), say ? el('button', { textContent: t('refresh'), onclick: load }) : null); return; }
  const people = poll.votes.length, counts = poll.options.map((_, i) => poll.votes.filter((v) => v.picks.includes(i)).length), max = Math.max(...counts), tie = counts.filter((n) => n === max).length > 1;
  const send = el('button', { textContent: '', disabled: true, onclick: vote });
  const label = () => { send.textContent = picks.size ? t(poll.mine ? 'change' : 'vote') : t('none'); send.disabled = busy || !nick.trim(); };
  const rows = poll.options.map((o, i) => {
    const box = el('input', { type: 'checkbox', checked: picks.has(i), disabled: poll.closed });
    const who = poll.votes.filter((v) => v.picks.includes(i)).map((v) => v.name), link = web(o.website);
    const badge = max && counts[i] === max ? `. ${t(tie ? 'tie' : poll.closed ? 'won' : 'winner')}` : '';
    const NS = 'http://www.w3.org/2000/svg', bar = document.createElementNS(NS, 'svg'), fill = document.createElementNS(NS, 'rect');
    bar.setAttribute('class', 'bar'); bar.setAttribute('aria-hidden', 'true'); fill.setAttribute('height', '100%'); fill.setAttribute('width', `${people ? (100 * counts[i]) / people : 0}%`); fill.setAttribute('fill', 'currentColor'); bar.append(fill);
    const row = el('div', { className: `option${picks.has(i) ? ' on' : ''}` }, bar,
      el('label', {}, box, el('span', {}, el('strong', { textContent: o.name }), el('small', { textContent: [when(o.when), o.address].filter(Boolean).join('. ') }))),
      el('div', { className: 'votes' }, el('b', { textContent: counts[i] === 1 ? t('countOne') : t('count', { n: counts[i] }) }), `${who.length ? ` (${who.join(', ')})` : ''}${badge}`,
        link ? el('div', {}, el('a', { href: link.href, target: '_blank', rel: 'noopener noreferrer nofollow', textContent: link.hostname.replace(/^www\./, '') })) : null));
    box.onchange = () => { touched = true; if (box.checked) picks.add(i); else picks.delete(i); row.classList.toggle('on', box.checked); label(); };
    return row;
  });
  const none = poll.votes.filter((v) => !v.picks.length).map((v) => v.name);
  const input = el('input', { type: 'text', value: nick, maxLength: POLL.nick, autocomplete: 'nickname' });
  input.oninput = () => { touched = true; nick = input.value; label(); };
  label();
  show(el('h1', { textContent: poll.title }), el('h2', { textContent: t(poll.closed ? 'closed' : 'pick') }),
    el('p', { className: 'muted', textContent: people ? (people === 1 ? t('peopleOne') : t('people', { n: people })) : t('nobody') }),
    ...rows, none.length ? el('p', { className: 'muted', textContent: `${t('none')}: ${none.join(', ')}` }) : null, note,
    ...(poll.closed ? [] : [el('label', { className: 'field' }, t('nick'), input), el('p', { className: 'muted', textContent: `${t('nickNote')} ${t('webPrivacy')}` }), send]),
    el('button', { className: 'soft', textContent: t('refresh'), disabled: busy, onclick: load }), el('p', { className: 'muted', textContent: t('webNote') }));
}
function start() {
  id = location.hash.slice(1); poll = null; picks = new Set(); touched = false; busy = false;
  if (!/^[a-z0-9]{20}$/.test(id)) { show(el('h1', { textContent: t('gone') }), el('p', { textContent: t('goneBody', { d: POLL.days }) })); return; }
  draw(); load();
}
addEventListener('hashchange', start);
start();
