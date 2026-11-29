// Score celebrations: full-screen moments for the scorer, compact pings for everyone watching.
import { prefs } from './store.js';

const THEMES = {
  birdie: { title: 'Birdie', kicker: 'One under', color: '#ff6b5e', glow: 'rgba(255,107,94,.28)', ms: 2300 },
  eagle: { title: 'Eagle', kicker: 'Two under', color: '#f0c75e', glow: 'rgba(240,199,94,.34)', ms: 3100 },
  albatross: { title: 'Albatross', kicker: 'Three under · the rarest bird', color: '#8fd3ff', glow: 'rgba(90,170,255,.4)', ms: 4200 },
  ace: { title: 'Hole in One', kicker: 'Ace', color: '#ffe08a', glow: 'rgba(255,224,138,.4)', ms: 5600 },
};
const reduced = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---------- sound & haptics ----------
let audio = null;
function tone(freq, at, dur, type = 'sine', gain = 0.12, slideTo = null) {
  const o = audio.createOscillator();
  const g = audio.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, audio.currentTime + at);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, audio.currentTime + at + dur);
  g.gain.setValueAtTime(0.0001, audio.currentTime + at);
  g.gain.exponentialRampToValueAtTime(gain, audio.currentTime + at + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + at + dur);
  o.connect(g).connect(audio.destination);
  o.start(audio.currentTime + at);
  o.stop(audio.currentTime + at + dur + 0.05);
}
function play(type, quiet) {
  if (!prefs.get('sound', true)) return;
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    if (audio.state === 'suspended') audio.resume();
    const v = quiet ? 0.05 : 0.12;
    if (type === 'birdie') { tone(2200, 0, 0.09, 'sine', v, 3300); tone(2500, 0.13, 0.09, 'sine', v, 3700); tone(2900, 0.26, 0.14, 'sine', v, 4200); }
    if (type === 'eagle') [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.11, 0.5, 'triangle', v));
    if (type === 'albatross') [392, 494, 587, 740, 880, 1175].forEach((f, i) => tone(f, i * 0.14, 0.9, 'sine', v));
    if (type === 'ace') {
      tone(180, 1.75, 0.18, 'sine', v * 1.6, 70); // ball drops in the cup
      [523, 523, 523, 698, 880, 1047, 1319].forEach((f, i) => tone(f, 2.1 + i * 0.13, i > 4 ? 0.9 : 0.22, 'triangle', v));
    }
  } catch { /* audio unavailable */ }
}
function buzz(pattern) { try { navigator.vibrate?.(pattern); } catch { /* no haptics */ } }

// ---------- canvas drawing ----------
function bird(ctx, x, y, span, flap, color, tilt = 0) {
  // soaring silhouette seen from behind; flap in [-1, 1] raises and lowers the wingtips
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(tilt);
  ctx.fillStyle = color;
  for (const s of [-1, 1]) {
    const tipX = s * span * 0.5, tipY = -flap * span * 0.2;
    ctx.beginPath();
    ctx.moveTo(0, -span * 0.035);
    ctx.bezierCurveTo(s * span * 0.14, -span * 0.13 - flap * span * 0.1, s * span * 0.34, -span * 0.1 - flap * span * 0.16, tipX, tipY);
    ctx.bezierCurveTo(s * span * 0.36, tipY * 0.45 + span * 0.045, s * span * 0.16, span * 0.075, 0, span * 0.05);
    ctx.closePath();
    ctx.fill();
  }
  ctx.beginPath(); ctx.ellipse(0, 0, span * 0.034, span * 0.085, 0, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(0, -span * 0.095, span * 0.03, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.moveTo(0, span * 0.06); ctx.lineTo(-span * 0.045, span * 0.15); ctx.lineTo(span * 0.045, span * 0.15); ctx.closePath(); ctx.fill();
  ctx.restore();
}

class Particles {
  constructor() { this.items = []; }
  burst(x, y, n, colors, { speed = 9, spread = Math.PI * 2, angle = -Math.PI / 2, gravity = 0.22, size = 7, shape = 'confetti', life = 110 } = {}) {
    for (let i = 0; i < n; i++) {
      const a = angle + (Math.random() - 0.5) * spread;
      const v = speed * (0.35 + Math.random() * 0.65);
      this.items.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, g: gravity, size: size * (0.5 + Math.random()), rot: Math.random() * 6, vr: (Math.random() - 0.5) * 0.4, color: colors[i % colors.length], shape, life, age: 0 });
    }
  }
  step(ctx) {
    this.items = this.items.filter((p) => p.age < p.life);
    for (const p of this.items) {
      p.age++; p.vy += p.g; p.vx *= 0.985; p.vy *= 0.985; p.x += p.vx; p.y += p.vy; p.rot += p.vr;
      const alpha = Math.min(1, (p.life - p.age) / 25);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      if (p.shape === 'spark') { ctx.beginPath(); ctx.arc(0, 0, p.size * 0.35, 0, Math.PI * 2); ctx.fill(); }
      else if (p.shape === 'feather') { ctx.beginPath(); ctx.ellipse(0, 0, p.size * 1.3, p.size * 0.35, 0, 0, Math.PI * 2); ctx.fill(); }
      else ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2 * (0.6 + Math.abs(Math.sin(p.age * 0.2))));
      ctx.restore();
    }
  }
}

const ease = (t) => 1 - Math.pow(1 - t, 3);

const SCENES = {
  // a quick red songbird darts across and loops, shedding feathers
  birdie(ctx, w, h, t, st, P) {
    const k = Math.min(1, t / 1500);
    const x = -80 + (w + 160) * k;
    const y = h * 0.34 + Math.sin(k * Math.PI * 2.2) * h * 0.09 - k * h * 0.08;
    bird(ctx, x, y, Math.min(w, 520) * 0.2, Math.sin(t / 55), '#ff6b5e', Math.cos(k * Math.PI * 2.2) * 0.3 + Math.PI / 2 * 0.85);
    if (k < 1 && Math.random() < 0.5) P.burst(x - 20, y, 1, ['#ff6b5e', '#ffb3a7', '#fff'], { speed: 1.5, gravity: 0.05, size: 6, shape: 'feather', life: 70 });
    if (!st.pop && t > 350) { st.pop = true; P.burst(w / 2, h * 0.5, 46, ['#ff6b5e', '#ffd0c9', '#ffffff', '#e8c36a'], { speed: 10, size: 7 }); }
  },
  // a golden eagle dives from the top, wings wide, and pulls up through a burst of gold
  eagle(ctx, w, h, t, st, P) {
    const k = Math.min(1, t / 1900);
    const span = Math.min(w, 700) * (0.25 + ease(k) * 0.55);
    const x = w * (0.15 + 0.7 * k);
    const y = h * (-0.1 + 0.5 * Math.sin(k * Math.PI)) + (k > 0.5 ? -(k - 0.5) * h * 0.5 : 0);
    ctx.save(); ctx.globalAlpha = 0.18; bird(ctx, x + 14, y + 30, span * 1.04, Math.sin(t / 170), '#000', 0); ctx.restore();
    bird(ctx, x, y, span, Math.sin(t / 170) * 0.9, '#f0c75e', (k - 0.5) * -0.35);
    if (!st.pop && k > 0.45) {
      st.pop = true;
      P.burst(w / 2, h * 0.48, 90, ['#f0c75e', '#fff4cf', '#c9973a', '#ffffff'], { speed: 14, size: 8 });
      P.burst(w / 2, h * 0.48, 40, ['#fff4cf'], { speed: 7, gravity: 0.02, size: 5, shape: 'spark', life: 80 });
    }
  },
  // a great white albatross glides slowly over a moonlit sea with two outriders
  albatross(ctx, w, h, t, st, P) {
    const k = Math.min(1, t / 3300);
    ctx.save();
    ctx.strokeStyle = 'rgba(143,211,255,.22)';
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 6; i++) {
      const y = h * (0.72 + i * 0.05);
      ctx.beginPath();
      for (let x = 0; x <= w; x += 12) ctx.lineTo(x, y + Math.sin(x / 70 + t / 600 + i) * 6);
      ctx.stroke();
    }
    ctx.restore();
    if (!st.stars) st.stars = Array.from({ length: 50 }, () => [Math.random(), Math.random() * 0.6, Math.random() * 6]);
    for (const [sx, sy, ph] of st.stars) {
      ctx.fillStyle = `rgba(255,255,255,${0.25 + 0.35 * Math.sin(t / 300 + ph)})`;
      ctx.fillRect(sx * w, sy * h, 2, 2);
    }
    const span = Math.min(w * 0.9, 760);
    const x = w * (1.25 - 1.5 * k), y = h * (0.3 + Math.sin(k * Math.PI) * 0.06);
    bird(ctx, x + span * 0.5, y + span * 0.16, span * 0.28, Math.sin(t / 240 + 1) * 0.5, '#bfe4ff', -0.08);
    bird(ctx, x + span * 0.62, y - span * 0.1, span * 0.22, Math.sin(t / 240 + 2) * 0.5, '#bfe4ff', -0.08);
    bird(ctx, x, y, span, Math.sin(t / 420) * 0.45, '#ffffff', -0.06);
    if (Math.random() < 0.35) P.burst(x + (Math.random() - 0.5) * span, y, 1, ['#ffffff', '#8fd3ff'], { speed: 1, gravity: 0.03, size: 4, shape: 'spark', life: 60 });
    if (!st.pop && k > 0.42) { st.pop = true; P.burst(w / 2, h * 0.5, 110, ['#8fd3ff', '#ffffff', '#4f9be8', '#e8c36a'], { speed: 15, size: 8 }); }
  },
  // the ball flies in, takes one hop, rolls and drops; the flag kicks and the sky lights up
  ace(ctx, w, h, t, st, P) {
    const gy = h * 0.72, cx = w * 0.5;
    const green = ctx.createRadialGradient(cx, gy + h * 0.1, 10, cx, gy + h * 0.1, w * 0.75);
    green.addColorStop(0, 'rgba(60,160,95,.55)');
    green.addColorStop(1, 'rgba(60,160,95,0)');
    ctx.fillStyle = green;
    ctx.beginPath(); ctx.ellipse(cx, gy + 26, w * 0.6, h * 0.12, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#04110b';
    ctx.beginPath(); ctx.ellipse(cx, gy, 22, 7, 0, 0, Math.PI * 2); ctx.fill();
    const kick = t > 1800 ? Math.sin((t - 1800) / 60) * Math.max(0, 1 - (t - 1800) / 900) * 0.09 : 0;
    ctx.save(); ctx.translate(cx, gy); ctx.rotate(kick);
    ctx.fillStyle = '#e9e4d4'; ctx.fillRect(-1.5, -h * 0.26, 3, h * 0.26);
    ctx.fillStyle = '#e8c36a';
    ctx.beginPath(); ctx.moveTo(1.5, -h * 0.26); ctx.quadraticCurveTo(34 + Math.sin(t / 150) * 5, -h * 0.26 + 14, 1.5, -h * 0.26 + 30); ctx.fill();
    ctx.restore();
    let bx, by, r = 9;
    if (t < 900) { const k = t / 900; bx = w * 0.02 + (cx - w * 0.2 - w * 0.02) * k; by = gy - h * 0.6 * (1 - k * k) - 8; }
    else if (t < 1250) { const k = (t - 900) / 350; bx = cx - w * 0.2 + w * 0.09 * k; by = gy - 8 - Math.sin(k * Math.PI) * h * 0.07; }
    else if (t < 1750) { const k = ease((t - 1250) / 500); bx = cx - w * 0.11 + w * 0.11 * k; by = gy - 8; }
    else if (t < 1950) { const k = (t - 1750) / 200; bx = cx; by = gy - 8 + k * 12; r = 9 * (1 - k); }
    if (bx != null && r > 0.5) {
      ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.beginPath(); ctx.ellipse(bx, gy + 2, r, r * 0.3, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(bx, by, r, 0, Math.PI * 2); ctx.fill();
    }
    const gold = ['#ffe08a', '#fff7dd', '#e8c36a', '#ffffff', '#ff6b5e', '#8fd3ff'];
    if (t > 1950 && !st.pop) { st.pop = true; P.burst(cx, gy, 140, gold, { speed: 19, spread: 1.5, size: 9 }); st.next = 2200; }
    if (st.pop && t > st.next && t < 4700) {
      st.next = t + 330;
      const fx = w * (0.15 + Math.random() * 0.7), fy = h * (0.12 + Math.random() * 0.3);
      P.burst(fx, fy, 46, [gold[Math.floor(Math.random() * gold.length)], '#ffffff'], { speed: 7, gravity: 0.05, size: 5, shape: 'spark', life: 70 });
    }
  },
};

// ---------- full-screen celebration ----------
let active = null;
export function celebrate(type, { name = '', hole = null, par = null } = {}) {
  const theme = THEMES[type];
  if (!theme || typeof document === 'undefined') return;
  active?.close();
  const el = document.createElement('div');
  el.className = `cel cel--${type}`;
  el.style.setProperty('--cel', theme.color);
  el.style.setProperty('--cel-glow', theme.glow);
  el.setAttribute('role', 'status');
  const letters = [...theme.title].map((ch, i) => `<span style="--i:${i}">${ch === ' ' ? '&nbsp;' : ch}</span>`).join('');
  el.innerHTML = `<canvas></canvas>
    <div class="cel__text">
      <div class="cel__kicker">${theme.kicker}</div>
      <div class="cel__title" aria-label="${theme.title}">${letters}</div>
      <div class="cel__sub">${esc(name)}${hole ? ` · Hole ${hole}` : ''}${par ? ` · Par ${par}` : ''}</div>
    </div>`;
  document.body.appendChild(el);
  play(type);
  buzz({ birdie: [30, 40, 30], eagle: [40, 50, 40, 50, 90], albatross: [60, 60, 60, 60, 160], ace: [80, 60, 80, 60, 80, 60, 300] }[type]);

  let raf = 0, done = false;
  const close = () => {
    if (done) return;
    done = true;
    cancelAnimationFrame(raf);
    el.classList.add('cel--out');
    setTimeout(() => el.remove(), 380);
    if (active?.el === el) active = null;
  };
  active = { el, close };
  el.addEventListener('click', close);
  const timer = setTimeout(close, reduced() ? 1800 : theme.ms);
  if (reduced()) return;

  const canvas = el.querySelector('canvas');
  const ctx = canvas.getContext('2d');
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const size = () => { canvas.width = innerWidth * dpr; canvas.height = innerHeight * dpr; };
  size();
  const P = new Particles();
  const st = {};
  const start = performance.now();
  const frame = (now) => {
    if (done) return clearTimeout(timer);
    if (canvas.width !== Math.round(innerWidth * dpr)) size();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    SCENES[type](ctx, innerWidth, innerHeight, now - start, st, P);
    P.step(ctx);
    raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);
}

// ---------- compact live ping (someone else scored) ----------
const GLYPH = {
  birdie: '<svg viewBox="0 0 48 24" aria-hidden="true"><path d="M2 14c6-9 13-9 22 0 9-9 16-9 22 0-7-4-14-3-22 4-8-7-15-8-22-4z"/></svg>',
  ace: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 21V3l11 4.5L8.6 12V21z"/></svg>',
};
GLYPH.eagle = GLYPH.albatross = GLYPH.birdie;

export function ping(item) {
  const theme = THEMES[item.type];
  if (!theme || typeof document === 'undefined') return;
  let rail = document.querySelector('.ping-rail');
  if (!rail) { rail = document.createElement('div'); rail.className = 'ping-rail'; rail.setAttribute('aria-live', 'polite'); document.body.appendChild(rail); }
  while (rail.children.length >= 3) rail.firstChild.remove();
  const el = document.createElement('button');
  el.className = `ping ping--${item.type}`;
  el.style.setProperty('--cel', theme.color);
  el.style.setProperty('--cel-glow', theme.glow);
  el.innerHTML = `<span class="ping__glyph">${GLYPH[item.type]}</span>
    <span class="ping__body"><b>${theme.title}</b><span>${esc(item.name)} · Hole ${item.hole}${item.where ? ` · ${esc(item.where)}` : ''}</span></span>
    <span class="ping__live">Live</span>`;
  rail.appendChild(el);
  play(item.type, true);
  const out = () => { el.classList.add('ping--out'); setTimeout(() => el.remove(), 320); };
  el.addEventListener('click', out);
  setTimeout(out, item.type === 'ace' ? 7000 : 4800);
}
