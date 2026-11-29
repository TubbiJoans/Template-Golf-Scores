// Small rendering helpers shared by every screen.
import { formatIndex } from './whs.js';
import { resultName } from './formats.js';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const PATHS = {
  home: 'M3 11.5 12 4l9 7.5M5.5 10v9.5h13V10',
  index: 'M4 19V5m0 14h16M8 15l3.5-4 3 2.5L19 8',
  flag: 'M6 21V4m0 0 11 4-11 4.5M3.5 21h7',
  trophy: 'M8 4h8v5a4 4 0 0 1-8 0V4zm0 2H4.5c0 3 1.5 4.5 3.7 4.8M16 6h3.5c0 3-1.5 4.5-3.7 4.8M12 13v4m-3.5 3h7',
  calendar: 'M4.5 6.5h15V20h-15zM4.5 10.5h15M8 4v4m8-4v4',
  history: 'M4 12a8 8 0 1 0 2.6-5.9M4 4.5V8h3.5M12 8v4.3l3 1.7',
  users: 'M9 11a3.2 3.2 0 1 0 0-6.4A3.2 3.2 0 0 0 9 11zm-6 8c.4-3.3 2.8-5 6-5s5.6 1.7 6 5M16 5a3 3 0 0 1 0 5.8M18 14.5c1.7.7 2.7 2.2 3 4.5',
  pin: 'M12 21s6.5-5.7 6.5-11A6.5 6.5 0 0 0 5.5 10c0 5.3 6.5 11 6.5 11zm0-8.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z',
  plus: 'M12 5v14M5 12h14',
  back: 'M14.5 5.5 8 12l6.5 6.5',
  next: 'M9.5 5.5 16 12l-6.5 6.5',
  check: 'M5 12.5 10 17.5 19 7',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  sound: 'M4 10v4h3.5L12 18V6L7.5 10zM15.5 9a4 4 0 0 1 0 6M18 6.5a8 8 0 0 1 0 11',
  grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  bolt: 'M13 3 5 13.5h6L10 21l8-10.5h-6z',
  trash: 'M5 7h14M9.5 7V4.5h5V7M7 7l1 13h8l1-13',
};
export const icon = (name, cls = '') =>
  `<svg class="icon ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${PATHS[name] || ''}"/></svg>`;

export const initials = (name) => String(name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');
export const avatar = (name, cls = '') => `<span class="avatar ${cls}" aria-hidden="true">${esc(initials(name))}</span>`;
export const hi = (v) => formatIndex(v);

const D = new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
const DL = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
const T = new Intl.DateTimeFormat(undefined, { hour: '2-digit', minute: '2-digit' });
export const fmtDate = (ms) => D.format(new Date(ms));
export const fmtDateLong = (ms) => DL.format(new Date(ms));
export const fmtTime = (ms) => T.format(new Date(ms));
export const isoDay = (ms) => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
export function ago(ms) {
  const m = Math.round((Date.now() - ms) / 60000);
  if (m < 1) return 'now';
  if (m < 60) return `${m}m ago`;
  if (m < 1440) return `${Math.round(m / 60)}h ago`;
  return fmtDate(ms);
}

/** A score drawn with scorecard notation: circles under par, squares over. */
export const mark = (score, par) => (score == null ? '<span class="mark mark--none">·</span>' : `<span class="mark mark--${resultName(score, par)}">${score}</span>`);

export const empty = (title, text, action = '') => `<div class="empty"><h3>${esc(title)}</h3><p>${esc(text)}</p>${action}</div>`;
export const live = (label = 'Live') => `<span class="live"><i></i>${label}</span>`;

// ---------- sheets (bottom modal on phones, dialog on desktop) ----------
let sheetEl = null;
export function closeSheet() { sheetEl?.remove(); sheetEl = null; }
export function openSheet({ title, body, submit = 'Save', onSubmit, onReady }) {
  closeSheet();
  const el = document.createElement('div');
  el.className = 'sheet-wrap';
  el.innerHTML = `<form class="sheet" novalidate role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <header><h2>${esc(title)}</h2><button type="button" class="btn btn--ghost" data-close>Close</button></header>
      <div class="sheet__body">${body}</div>
      <p class="sheet__error" hidden></p>
      ${submit ? `<footer><button class="btn btn--primary btn--block" type="submit">${esc(submit)}</button></footer>` : ''}
    </form>`;
  document.body.appendChild(el);
  sheetEl = el;
  const form = el.querySelector('form');
  el.addEventListener('click', (e) => { if (e.target === el || e.target.closest('[data-close]')) closeSheet(); });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(form).entries());
    const error = await onSubmit?.(data, form);
    if (typeof error === 'string') { const p = el.querySelector('.sheet__error'); p.textContent = error; p.hidden = false; }
    else closeSheet();
  });
  onReady?.(form);
  form.querySelector('input, select, button:not([data-close])')?.focus();
  return form;
}
export const confirmSheet = (title, text, label = 'Confirm') => new Promise((resolve) => {
  let ok = false;
  openSheet({ title, body: `<p class="muted">${esc(text)}</p>`, submit: label, onSubmit: () => { ok = true; } });
  const el = sheetEl;
  const watch = new MutationObserver(() => { if (!document.body.contains(el)) { watch.disconnect(); resolve(ok); } });
  watch.observe(document.body, { childList: true });
});

let toastTimer = 0;
export function toast(text) {
  let el = document.querySelector('.toast');
  if (!el) { el = document.createElement('div'); el.className = 'toast'; el.setAttribute('role', 'status'); document.body.appendChild(el); }
  el.textContent = text;
  el.classList.add('toast--in');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('toast--in'), 2600);
}

export const field = (label, control, hint = '') => `<label class="field"><span>${esc(label)}</span>${control}${hint ? `<small>${esc(hint)}</small>` : ''}</label>`;
export const options = (list, selected) => list.map(([v, l]) => `<option value="${esc(v)}"${v === selected ? ' selected' : ''}>${esc(l)}</option>`).join('');

// ---------- handicap trend chart ----------
/** points: [{ date, index }] oldest first. Single series, so the title names it and no legend is needed. */
export function trendChart(points, { height = 120 } = {}) {
  const pts = points.filter((p) => p.index != null);
  if (pts.length < 2) return '<p class="muted small">The trend appears once there are a few scores on record.</p>';
  const W = 320, H = height, padX = 6, padT = 14, padB = 8;
  const vals = pts.map((p) => p.index);
  const min = Math.floor(Math.min(...vals) - 0.5), max = Math.ceil(Math.max(...vals) + 0.5);
  const x = (i) => padX + (i / (pts.length - 1)) * (W - padX * 2);
  const y = (v) => padT + ((max - v) / (max - min || 1)) * (H - padT - padB);
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p.index).toFixed(1)}`).join(' ');
  const data = esc(JSON.stringify(pts.map((p, i) => ({ x: x(i) / W, y: y(p.index) / H, l: `${hi(p.index)} · ${fmtDateLong(p.date)}` }))));
  const lastI = pts.length - 1;
  return `<div class="chart" data-chart="${data}">
    <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Handicap Index trend from ${hi(pts[0].index)} to ${hi(pts[lastI].index)}">
      <line class="chart__grid" x1="0" x2="${W}" y1="${y(min)}" y2="${y(min)}"/><line class="chart__grid" x1="0" x2="${W}" y1="${y(max)}" y2="${y(max)}"/>
      <path class="chart__area" d="${line} L${x(lastI)} ${H} L${x(0)} ${H} Z"/>
      <path class="chart__line" d="${line}" fill="none" vector-effect="non-scaling-stroke"/>
    </svg>
    <i class="chart__dot chart__dot--end" style="left:${(x(lastI) / W) * 100}%;top:${(y(pts[lastI].index) / H) * 100}%"></i>
    <i class="chart__dot chart__dot--hover" hidden></i><span class="chart__tip" hidden></span>
    <span class="chart__axis chart__axis--max">${hi(max)}</span><span class="chart__axis chart__axis--min">${hi(min)}</span>
  </div>`;
}
export function bindCharts(root) {
  root.querySelectorAll('.chart[data-chart]').forEach((el) => {
    const pts = JSON.parse(el.dataset.chart);
    const dot = el.querySelector('.chart__dot--hover'), tip = el.querySelector('.chart__tip');
    const move = (e) => {
      const r = el.getBoundingClientRect();
      const fx = (e.clientX - r.left) / r.width;
      const p = pts.reduce((a, b) => (Math.abs(b.x - fx) < Math.abs(a.x - fx) ? b : a));
      dot.hidden = tip.hidden = false;
      dot.style.left = tip.style.left = `${p.x * 100}%`;
      dot.style.top = `${p.y * 100}%`;
      tip.textContent = p.l;
      tip.classList.toggle('chart__tip--flip', p.x > 0.6);
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerdown', move);
    el.addEventListener('pointerleave', () => { dot.hidden = tip.hidden = true; });
  });
}
