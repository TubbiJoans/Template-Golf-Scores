// App shell: routing, rendering and the live feed watcher.
import { state, initStore, onChange, prefs, clientId } from './store.js';
import { APP_NAME } from './firebase-config.js';
import { me } from './domain.js';
import { celebrate, ping } from './celebrate.js';
import { icon, avatar, esc, bindCharts } from './ui.js';
import * as mainViews from './views-main.js';
import * as playViews from './views-play.js';

const views = { ...mainViews, ...playViews };
const NAV = [['home', 'home', 'Home'], ['handicaps', 'index', 'Handicaps'], ['play', 'flag', 'Enter scores'], ['leaders', 'trophy', 'Leaders'], ['events', 'calendar', 'Events']];
const SECTION = { player: 'handicaps', event: 'events', score: 'play', board: 'leaders', round: 'home', rounds: 'home', more: 'home', players: 'home', courses: 'home' };

const root = document.getElementById('root');
root.innerHTML = `<div class="shell">
  <nav class="nav" aria-label="Sections">
    <div class="nav__brand"><span class="brand__mark">${icon('flag')}</span>${esc(APP_NAME)}</div>
    ${NAV.map(([r, ic, label]) => `<a href="#${r}" data-nav="${r}" class="${r === 'play' ? 'nav__play' : ''}" aria-label="${label}">${icon(ic)}<span>${label}</span></a>`).join('')}
  </nav>
  <div class="stage">
    <header class="topbar"></header>
    <main id="view"><p class="muted">Loading the clubhouse…</p></main>
  </div>
</div>`;
const viewEl = document.getElementById('view');
const topbar = root.querySelector('.topbar');

let route = { name: 'home', id: null };
function parse() {
  const h = decodeURIComponent(location.hash.slice(1)) || 'home';
  const i = h.indexOf('-');
  const name = i < 0 ? h : h.slice(0, i);
  return views[name]?.render ? { name, id: i < 0 ? null : h.slice(i + 1) } : { name: 'home', id: null };
}

function render() {
  if (!state.ready) return;
  const view = views[route.name];
  const title = typeof view.title === 'function' ? view.title(route.id) : view.title;
  const p = me();
  document.title = route.name === 'home' ? APP_NAME : `${title} · ${APP_NAME}`;
  document.body.classList.toggle('focus', route.name === 'score');
  topbar.innerHTML = `${route.name === 'home'
    ? `<div class="brand"><span class="brand__mark">${icon('flag')}</span></div><h1>${esc(APP_NAME)}</h1>`
    : `<a class="iconbtn" href="#${view.back || 'home'}" aria-label="Back">${icon('back')}</a><h1>${esc(title)}</h1>`}
    <a href="#more" aria-label="Profile and more">${p ? avatar(p.name, 'avatar--me') : `<span class="iconbtn">${icon('more')}</span>`}</a>`;
  root.querySelectorAll('[data-nav]').forEach((a) => a.classList.toggle('on', a.dataset.nav === (SECTION[route.name] || route.name)));
  viewEl.className = `view--${route.name}`;
  viewEl.innerHTML = view.render(route.id);
  bindCharts(viewEl);
  viewEl.querySelector('.holestrip .on')?.scrollIntoView({ block: 'nearest', inline: 'center' });
}

let queued = false;
function schedule() {
  if (queued) return;
  queued = true;
  requestAnimationFrame(() => {
    queued = false;
    // leave the page alone while someone is typing in it
    const a = document.activeElement;
    if (a && viewEl.contains(a) && /^(INPUT|TEXTAREA)$/.test(a.tagName)) return;
    render();
  });
}

function navigate() {
  views[route.name]?.leave?.();
  route = parse();
  views[route.name].enter?.(route.id);
  viewEl.style.animation = 'none'; void viewEl.offsetWidth; viewEl.style.animation = '';
  render();
  window.scrollTo(0, 0);
}

// actions: <button data-act="name" data-*> calls the current view's handler, then re-renders
async function act(el) {
  const fn = views[route.name].actions?.[el.dataset.act];
  if (!fn) return;
  await fn({ ...el.dataset }, el);
  schedule();
}
viewEl.addEventListener('click', (e) => {
  const el = e.target.closest('[data-act]');
  if (!el || el.disabled) return;
  const inner = e.target.closest('.scroll-x');
  if (inner && el.contains(inner) && el !== inner) return; // scrolling an expanded strip is not a tap on the row
  act(el);
});
viewEl.addEventListener('keydown', (e) => {
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('[data-act][role="button"]')) { e.preventDefault(); act(e.target); }
});
viewEl.addEventListener('change', (e) => {
  const key = e.target.dataset?.change;
  if (key) { views[route.name].onChange?.[key]?.(e.target.value); render(); }
});

// theme: "auto" follows the device (or the host page); light/dark are explicit
function applyTheme() {
  const t = prefs.get('theme', 'auto');
  if (t === 'auto') { if (document.documentElement.dataset.themeBy === 'app') { delete document.documentElement.dataset.theme; delete document.documentElement.dataset.themeBy; } }
  else { document.documentElement.dataset.theme = t; document.documentElement.dataset.themeBy = 'app'; }
}
applyTheme();
window.addEventListener('fairway:theme', applyTheme);
window.addEventListener('fairway:render', render);
window.addEventListener('hashchange', navigate);

// live feed: ping everyone else when a birdie or better is scored anywhere
const boot = Date.now();
const seen = new Set();
let hotTimer = 0;
function watchFeed() {
  for (const f of state.feed) {
    const key = f.id + f.ts;
    if (seen.has(key)) continue;
    seen.add(key);
    if (f.ts < boot || f.by === clientId) continue;
    ping(f);
    if (['ace', 'albatross'].includes(f.type) && route.name === 'board') celebrate(f.type, { name: f.name, hole: f.hole, par: f.par });
    clearTimeout(hotTimer);
    hotTimer = setTimeout(schedule, 7200); // lets the highlighted leaderboard row settle
  }
}

onChange((coll) => { if (coll === 'feed') watchFeed(); schedule(); });
initStore().then(() => {
  if (state.mode === 'demo' && !prefs.get('me') && state.players[0]) prefs.set('me', state.players.find((p) => p.id === 'p1')?.id || state.players[0].id);
  state.feed.forEach((f) => seen.add(f.id + f.ts));
  navigate();
});
