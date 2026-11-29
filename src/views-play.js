// Enter Scores (setup + hole-by-hole scoring) and Leaderboards.
import { state, byId, prefs } from './store.js';
import { FORMATS, formatById, holeIndexes, resultName, RESULT_LABEL, cardStats, sidesOf, leaderboard, fmtToPar, buildCards, roundComplete } from './formats.js';
import { indexOf, sortedPlayers, startRound, setScore, finishRound, boardOf, boards, startSim, stopSim, simRunning, me } from './domain.js';
import { celebrate } from './celebrate.js';
import { esc, icon, avatar, hi, mark, empty, live, fmtDate, ago, openSheet, closeSheet, confirmSheet, toast } from './ui.js';

const go = (route) => { location.hash = route; };
const HOLES_LABEL = { all: '18 holes', front: 'Front 9', back: 'Back 9' };

// ---------- shared pieces ----------
export function scorecardTable(round) {
  const idx = holeIndexes(round.holes);
  const halves = idx.length === 18 ? [idx.slice(0, 9), idx.slice(9)] : [idx];
  const sum = (arr) => arr.reduce((a, b) => a + (b ?? 0), 0);
  const cells = (fn, total) => halves.map((half, n) => half.map(fn).join('') + `<td class="sc__sum">${total(half)}</td>`).join('') + (halves.length === 2 ? `<td class="sc__sum sc__sum--tot">${total(idx)}</td>` : '');
  const head = halves.map((half, n) => half.map((h) => `<th>${h + 1}</th>`).join('') + `<th class="sc__sum">${halves.length === 2 ? (n ? 'In' : 'Out') : 'Tot'}</th>`).join('') + (halves.length === 2 ? '<th class="sc__sum">Tot</th>' : '');
  const rows = round.cards.map((c) => {
    const s = round.scores?.[c.id] || [];
    return `<tr><th scope="row">${esc(c.name)}<small>PH ${c.ph}</small></th>${cells((h) => `<td>${mark(s[h], round.pars[h])}</td>`, (half) => (half.some((h) => s[h] != null) ? sum(half.map((h) => s[h])) : ''))}</tr>`;
  }).join('');
  return `<div class="scroll-x"><table class="sc">
    <thead><tr><th scope="col">Hole</th>${head}</tr></thead>
    <tbody>
      <tr class="sc__meta"><th scope="row">Par</th>${cells((h) => `<td>${round.pars[h]}</td>`, (half) => sum(half.map((h) => round.pars[h])))}</tr>
      <tr class="sc__meta"><th scope="row">Index</th>${cells((h) => `<td>${round.si[h]}</td>`, () => '')}</tr>
      ${rows}
    </tbody></table></div>
    <p class="legend"><span class="mark mark--eagle">3</span> Eagle <span class="mark mark--birdie">3</span> Birdie <span class="mark mark--bogey">5</span> Bogey <span class="mark mark--double">6</span> Double+</p>`;
}

function statusLine(round) {
  const lb = leaderboard(round.format, [round]);
  if (lb.kind === 'match') {
    const m = lb.matches[0];
    if (!m) return '';
    return m.leader ? `${esc(m[m.leader].name)} · ${m.status}` : m.status;
  }
  if (lb.kind === 'skins') {
    const g = lb.games[0];
    const top = g.rows[0];
    return `${top?.skins ? `${esc(top.name)} leads with ${top.skins}` : 'No skins won yet'}${g.carry ? ` · ${g.carry} riding on the next hole` : ''}`;
  }
  const top = lb.rows[0];
  return top && top.thru ? `Leading: ${esc(top.name)} · ${top.score}${lb.kind === 'points' ? ' pts' : ''} thru ${top.thru}` : 'First tee';
}

// ---------- Enter Scores: setup ----------
const blank = () => ({ step: 0, courseId: null, teeId: null, holes: 'all', formatId: 'stroke', playerIds: [], teamSize: null, eventId: null });
let wiz = blank();

function wizardFromEvent(event) {
  wiz = { ...blank(), step: 2, courseId: event.courseId, teeId: event.teeId, holes: event.holes || 'all', formatId: event.format, eventId: event.id };
}
function teamSizeOf() { const f = formatById(wiz.formatId); return f.unit === 'individual' ? 1 : wiz.teamSize || f.teamSize; }
function wizardProblem() {
  const f = formatById(wiz.formatId);
  const n = wiz.playerIds.length, size = teamSizeOf();
  if (!n) return 'Add at least one player.';
  if (size > 1 && n % size) return `${f.name} needs teams of ${size}. Add ${size - (n % size)} more.`;
  const sides = n / size;
  if (f.sides && sides !== f.sides) return `${f.name} is played between two ${size > 1 ? 'teams' : 'players'}.`;
  if (f.kind === 'skins' && sides < 2) return 'Skins needs at least two players.';
  return null;
}

function stepCourse() {
  if (!state.courses.length) return empty('No courses yet', 'Add a course with its pars, stroke indexes and tee ratings first.', '<a class="btn btn--primary" href="#courses">Add a course</a>');
  return `<div class="pick-list">${state.courses.map((c) => {
    const on = c.id === wiz.courseId;
    return `<div class="pick ${on ? 'pick--on' : ''}">
      <button class="pick__main" data-act="course" data-id="${c.id}"><span><b>${esc(c.name)}</b><small>${esc(c.location || '')} · Par ${c.pars.reduce((a, b) => a + b, 0)}</small></span>${on ? icon('check') : ''}</button>
      ${on ? `<div class="chips">${c.tees.map((t) => `<button class="chip ${t.id === wiz.teeId ? 'chip--on' : ''}" data-act="tee" data-id="${t.id}"><i class="tee" style="background:${esc(t.color || '#888')}"></i>${esc(t.name)} <small>${t.rating} / ${t.slope}</small></button>`).join('')}</div>
      <div class="seg" role="group" aria-label="Holes">${Object.entries(HOLES_LABEL).map(([k, l]) => `<button class="${wiz.holes === k ? 'on' : ''}" data-act="holes" data-id="${k}">${l}</button>`).join('')}</div>` : ''}
    </div>`;
  }).join('')}</div>`;
}
function stepFormat() {
  const groups = [...new Set(FORMATS.map((f) => f.group))];
  return groups.map((g) => `<h3 class="eyebrow">${g}</h3><div class="format-grid">${FORMATS.filter((f) => f.group === g).map((f) => `
    <button class="format ${f.id === wiz.formatId ? 'format--on' : ''}" data-act="format" data-id="${f.id}">
      <b>${f.name}</b><span>${f.blurb}</span>
      <small>${f.team || f.scramble ? 'Team handicap' : `${Math.round(f.allowance * 100)}% allowance`}${f.posts ? ' · counts for handicap' : ''}</small>
    </button>`).join('')}</div>`).join('');
}
function stepPlayers() {
  const f = formatById(wiz.formatId);
  const event = wiz.eventId && byId('events', wiz.eventId);
  const taken = new Set(event ? state.rounds.filter((r) => r.eventId === event.id).flatMap((r) => r.cards.flatMap((c) => c.playerIds)) : []);
  const pool = sortedPlayers().filter((p) => !event || event.playerIds.includes(p.id));
  const size = teamSizeOf();
  const course = byId('courses', wiz.courseId);
  const tee = course?.tees.find((t) => t.id === wiz.teeId);
  let preview = '';
  if (course && tee && wiz.playerIds.length && !(size > 1 && wiz.playerIds.length % size)) {
    const cards = buildCards(f, wiz.playerIds.map((id) => ({ id, name: byId('players', id)?.name || '', index: indexOf(id) })), tee, course.pars, wiz.holes, size);
    preview = `<div class="panel"><h3 class="eyebrow">Playing handicaps</h3><ul class="rows">${cards.map((c) => `<li><span>${esc(c.name)}${c.team && f.unit === 'bestball' ? ` <small class="muted">Team ${c.team.slice(1)}</small>` : ''}</span><b class="num">${c.ph}</b></li>`).join('')}</ul></div>`;
  }
  return `
    ${f.teamSizes ? `<div class="seg" role="group" aria-label="Team size">${f.teamSizes.map((n) => `<button class="${size === n ? 'on' : ''}" data-act="teamsize" data-id="${n}">Teams of ${n}</button>`).join('')}</div>` : ''}
    ${size > 1 ? `<p class="muted small">Tap players in order. Every ${size} players form a team.</p>` : ''}
    <ul class="people">${pool.map((p) => {
      const n = wiz.playerIds.indexOf(p.id);
      const busy = taken.has(p.id);
      return `<li><button class="person ${n >= 0 ? 'person--on' : ''}" data-act="player" data-id="${p.id}" ${busy ? 'disabled' : ''}>
        ${avatar(p.name)}<span><b>${esc(p.name)}</b><small>${busy ? 'Already out on the course' : `Index ${hi(indexOf(p.id))}`}</small></span>
        ${n >= 0 ? `<em>${size > 1 ? `Team ${Math.floor(n / size) + 1}` : n + 1}</em>` : ''}</button></li>`;
    }).join('')}</ul>
    <a class="btn btn--ghost" href="#players">${icon('plus')} New player</a>
    ${preview}`;
}

export const play = {
  title: 'Enter scores',
  enter(id) {
    const event = id && byId('events', id);
    if (event) wizardFromEvent(event);
    else if (wiz.eventId) wiz = blank();
    if (!wiz.courseId && state.courses[0]) { wiz.courseId = state.courses[0].id; wiz.teeId = state.courses[0].tees[Math.min(1, state.courses[0].tees.length - 1)]?.id; }
  },
  render() {
    const mine = me();
    const liveRounds = state.rounds.filter((r) => r.status === 'live').sort((a, b) => b.date - a.date);
    const steps = ['Course', 'Format', 'Players'];
    const event = wiz.eventId && byId('events', wiz.eventId);
    const problem = wiz.step === 2 ? wizardProblem() : null;
    const body = [stepCourse, stepFormat, stepPlayers][wiz.step]();
    return `
      ${liveRounds.length && !event ? `<section><h2 class="section-title">Rounds in progress</h2><div class="cards">${liveRounds.map((r) => `
        <a class="card card--link" href="#score-${r.id}">
          <div>${live()}<b>${esc(r.courseName)}</b><small>${formatById(r.format).name} · ${r.cards.map((c) => esc(c.name.split(' ')[0])).join(', ')}</small></div>
          <span class="card__cta">${r.cards.some((c) => c.playerIds.includes(mine?.id)) ? 'Resume' : 'Open'} ${icon('next')}</span>
        </a>`).join('')}</div></section>` : ''}
      <section>
        <h2 class="section-title">${event ? `New group · ${esc(event.name)}` : 'Start a round'}</h2>
        <ol class="steps">${steps.map((s, i) => `<li class="${i === wiz.step ? 'on' : i < wiz.step ? 'done' : ''}"><button data-act="step" data-id="${i}" ${event && i < 2 ? 'disabled' : ''}><i>${i < wiz.step ? icon('check') : i + 1}</i>${s}</button></li>`).join('')}</ol>
        ${body}
      </section>
      <div class="dock">
        ${problem ? `<p class="dock__note">${esc(problem)}</p>` : ''}
        <div class="dock__row">
          ${wiz.step > 0 && !(event && wiz.step === 2) ? `<button class="btn" data-act="step" data-id="${wiz.step - 1}">Back</button>` : ''}
          ${wiz.step < 2 ? `<button class="btn btn--primary btn--grow" data-act="step" data-id="${wiz.step + 1}" ${wiz.courseId ? '' : 'disabled'}>Continue</button>`
            : `<button class="btn btn--primary btn--grow" data-act="teeoff" ${problem ? 'disabled' : ''}>${icon('flag')} Tee off</button>`}
        </div>
      </div>`;
  },
  actions: {
    course({ id }) { wiz.courseId = id; const c = byId('courses', id); wiz.teeId = c.tees[Math.min(1, c.tees.length - 1)]?.id; },
    tee({ id }) { wiz.teeId = id; },
    holes({ id }) { wiz.holes = id; },
    format({ id }) { wiz.formatId = id; wiz.teamSize = null; },
    teamsize({ id }) { wiz.teamSize = Number(id); },
    step({ id }) { wiz.step = Number(id); window.scrollTo(0, 0); },
    player({ id }) { const i = wiz.playerIds.indexOf(id); if (i >= 0) wiz.playerIds.splice(i, 1); else wiz.playerIds.push(id); },
    teeoff() {
      if (wizardProblem()) return;
      const round = startRound({ ...wiz, teamSize: teamSizeOf() });
      wiz = blank();
      go(`score-${round.id}`);
    },
  },
};

// ---------- Enter Scores: hole by hole ----------
let cur = { roundId: null, k: 0, card: false };

function pad(round, card, hole) {
  const par = round.pars[hole];
  const current = round.scores?.[card.id]?.[hole];
  openSheet({
    title: `${card.name} · Hole ${hole + 1}`,
    submit: null,
    body: `<div class="numpad">${Array.from({ length: 12 }, (_, i) => i + 1).map((n) => `<button type="button" class="${n === current ? 'on' : ''}" data-n="${n}"><b>${n}</b><small>${n - par <= 2 ? RESULT_LABEL[resultName(n, par)] : `+${n - par}`}</small></button>`).join('')}</div>
      <button type="button" class="btn btn--ghost btn--block" data-n="">Clear this hole</button>`,
    onReady(form) {
      form.addEventListener('click', (e) => {
        const b = e.target.closest('[data-n]');
        if (!b) return;
        closeSheet();
        enter(round, card, hole, b.dataset.n === '' ? null : Number(b.dataset.n));
      });
    },
  });
}
function enter(round, card, hole, value) {
  const type = setScore(round, card.id, hole, value);
  if (type) celebrate(type, { name: card.name, hole: hole + 1, par: round.pars[hole] });
}

export const score = {
  title: (id) => byId('rounds', id)?.courseName || 'Scorecard',
  back: 'play',
  enter(id) {
    const round = byId('rounds', id);
    if (!round || cur.roundId === id) return;
    const idx = holeIndexes(round.holes);
    const first = idx.findIndex((h) => round.cards.some((c) => round.scores?.[c.id]?.[h] == null));
    cur = { roundId: id, k: first < 0 ? idx.length - 1 : first, card: false };
  },
  render(id) {
    const round = byId('rounds', id);
    if (!round) return empty('Round not found', 'It may have been deleted.', '<a class="btn" href="#play">Back to Enter scores</a>');
    const format = formatById(round.format);
    const idx = holeIndexes(round.holes);
    const k = Math.min(cur.k, idx.length - 1);
    const hole = idx[k];
    const par = round.pars[hole];
    const stats = round.cards.map((c) => cardStats(round, c));
    const holeDone = (h) => round.cards.every((c) => round.scores?.[c.id]?.[h] != null);
    const complete = roundComplete(round);
    const final = round.status === 'final';

    const rows = stats.map((s) => {
      const c = s.card;
      const h = s.holes[k];
      const value = round.scores?.[c.id]?.[hole] ?? null;
      const played = s.holes.filter((x) => x.gross != null);
      const toPar = played.reduce((t, x) => t + x.gross - x.par, 0);
      const running = !played.length ? 'No holes yet'
        : format.kind === 'points' || format.kind === 'parbogey' ? `${format.kind === 'parbogey' ? fmtToPar(played.reduce((t, x) => t + x.pts, 0)) : played.reduce((t, x) => t + x.pts, 0) + ' pts'} · ${fmtToPar(toPar)} gross`
        : `${fmtToPar(toPar)} gross · ${fmtToPar(played.reduce((t, x) => t + x.net - x.par, 0))} net`;
      const choices = [par - 2, par - 1, par, par + 1, par + 2].filter((n) => n >= 1);
      const off = value != null && !choices.includes(value);
      return `<article class="entry ${value != null ? 'entry--done' : ''}">
        <header>
          ${avatar(c.name)}
          <div><b>${esc(c.name)}</b><small>${running}</small></div>
          <span class="shots" title="Strokes received on this hole">${h.strokes > 0 ? '<i></i>'.repeat(h.strokes) : h.strokes < 0 ? '<em>+1</em>' : ''}<small>PH ${s.ph}</small></span>
        </header>
        <div class="choices" role="group" aria-label="Score for ${esc(c.name)}">
          ${choices.map((n) => { const r = resultName(n, par); return `<button class="choice choice--${r} ${value === n ? 'on' : ''}" data-act="set" data-card="${esc(c.id)}" data-n="${n}" ${final ? 'disabled' : ''}><b>${n}</b><small>${r === 'ace' ? 'Ace' : RESULT_LABEL[r]}</small></button>`; }).join('')}
          <button class="choice choice--other ${off ? 'on' : ''}" data-act="pad" data-card="${esc(c.id)}" ${final ? 'disabled' : ''}><b>${off ? value : '···'}</b><small>${off ? RESULT_LABEL[resultName(value, par)] : 'Other'}</small></button>
        </div>
        ${value != null && h.net != null && format.kind !== 'match' && format.kind !== 'skins' ? `<p class="entry__net">Net ${h.net}${h.pts != null ? ` · ${format.kind === 'parbogey' ? (h.pts > 0 ? 'Win' : h.pts < 0 ? 'Loss' : 'Half') : `${h.pts} pts`}` : ''}</p>` : ''}
      </article>`;
    }).join('');

    return `
      <div class="holebar">
        <button class="iconbtn" data-act="hole" data-k="${k - 1}" ${k === 0 ? 'disabled' : ''} aria-label="Previous hole">${icon('back')}</button>
        <div class="holebar__mid"><span class="eyebrow">${esc(format.name)} · ${esc(round.teeName)} tees</span><h2>Hole <b>${hole + 1}</b></h2><p>Par ${par} · Stroke index ${round.si[hole]}</p></div>
        <button class="iconbtn" data-act="hole" data-k="${k + 1}" ${k === idx.length - 1 ? 'disabled' : ''} aria-label="Next hole">${icon('next')}</button>
      </div>
      <nav class="holestrip" aria-label="Holes">${idx.map((h, i) => `<button class="${i === k ? 'on' : ''} ${holeDone(h) ? 'done' : ''}" data-act="hole" data-k="${i}" aria-label="Hole ${h + 1}">${h + 1}</button>`).join('')}</nav>
      <p class="statusline">${final ? 'Final' : live()} <span>${statusLine(round)}</span></p>
      <div class="entries">${rows}</div>
      <button class="btn btn--ghost btn--block" data-act="card">${icon('grid')} ${cur.card ? 'Hide' : 'Show'} full scorecard</button>
      ${cur.card ? scorecardTable(round) : ''}
      <div class="dock"><div class="dock__row">
        <a class="btn" href="#board-${round.eventId || round.id}">${icon('trophy')} Board</a>
        ${final ? `<a class="btn btn--primary btn--grow" href="#round-${round.id}">View summary</a>`
          : k < idx.length - 1 && !complete ? `<button class="btn btn--primary btn--grow ${holeDone(hole) ? 'btn--pulse' : ''}" data-act="hole" data-k="${k + 1}">Next hole ${icon('next')}</button>`
          : `<button class="btn btn--primary btn--grow" data-act="finish">${icon('check')} Finish round</button>`}
      </div></div>`;
  },
  actions: {
    hole({ k }) { cur.k = Number(k); },
    card() { cur.card = !cur.card; },
    set({ card, n }, el) {
      const round = byId('rounds', cur.roundId);
      const c = round.cards.find((x) => x.id === card);
      const hole = holeIndexes(round.holes)[cur.k];
      enter(round, c, hole, el.classList.contains('on') ? null : Number(n));
    },
    pad({ card }) {
      const round = byId('rounds', cur.roundId);
      pad(round, round.cards.find((x) => x.id === card), holeIndexes(round.holes)[cur.k]);
    },
    async finish() {
      const round = byId('rounds', cur.roundId);
      const missing = !roundComplete(round);
      const posts = formatById(round.format).posts;
      const ok = await confirmSheet('Finish this round?', missing ? 'Some holes have no score. Cards with missing holes are not posted for handicap.' : posts ? 'Scores will be posted to each player\'s handicap record.' : 'The result will be saved to past rounds.', 'Finish round');
      if (!ok) return;
      const records = finishRound(round);
      toast(records.length ? `${records.length} score${records.length > 1 ? 's' : ''} posted for handicap` : 'Round saved');
      go(`round-${round.id}`);
    },
  },
};

// ---------- Leaderboards ----------
export const leaders = {
  title: 'Leaderboards',
  render() {
    const all = boards();
    if (!all.length) return empty('No leaderboards yet', 'Start a round or an event and it appears here as soon as the first score goes in.', '<a class="btn btn--primary" href="#play">Enter scores</a>');
    const item = (b) => {
      const lb = leaderboard(b.format, b.rounds);
      const top = lb.rows?.[0];
      const lead = lb.kind === 'match' ? lb.matches[0]?.status : lb.kind === 'skins' ? `${lb.games[0]?.rows[0]?.skins || 0} skins` : top?.thru ? `${top.name.split(' ')[0]} ${top.score}` : 'Waiting for scores';
      return `<a class="card card--link" href="#board-${b.id}">
        <div>${b.live ? live() : '<span class="tag">Final</span>'}<b>${esc(b.name)}</b><small>${esc(formatById(b.format).name)} · ${esc(b.where)} · ${fmtDate(b.date)}</small></div>
        <span class="card__cta">${esc(lead || '')} ${icon('next')}</span></a>`;
    };
    const on = all.filter((b) => b.live), done = all.filter((b) => !b.live);
    return `${on.length ? `<section><h2 class="section-title">Live now</h2><div class="cards">${on.map(item).join('')}</div></section>` : ''}
      ${done.length ? `<section><h2 class="section-title">Results</h2><div class="cards">${done.slice(0, 12).map(item).join('')}</div></section>` : ''}`;
  },
};

let boardUi = { id: null, view: 'net', open: null, ranks: new Map(), moved: new Map() };
const HOT_MS = 7000;

function sideHoles(side) {
  return `<div class="scroll-x"><div class="strip">${side.holes.map((h) => `<span><small>${h.hole + 1}</small>${mark(h.entered ?? h.gross, h.par)}</span>`).join('')}</div></div>`;
}

export const board = {
  title: (id) => boardOf(id)?.name || 'Leaderboard',
  back: 'leaders',
  enter(id) { if (boardUi.id !== id) { stopSim(); boardUi = { id, view: 'net', open: null, ranks: new Map(), moved: new Map() }; } },
  leave() { stopSim(); },
  render(id) {
    const b = boardOf(id);
    if (!b) return empty('Leaderboard not found', 'It may have been removed.', '<a class="btn" href="#leaders">All leaderboards</a>');
    const lb = leaderboard(b.format, b.rounds, boardUi.view);
    const now = Date.now();
    const hot = state.feed.filter((f) => now - f.ts < HOT_MS && b.rounds.some((r) => r.id === f.roundId));
    const hotFor = (side) => hot.find((f) => f.roundId === side.roundId && side.cardIds.includes(f.cardId));
    const recent = state.feed.filter((f) => b.rounds.some((r) => r.id === f.roundId)).sort((x, y) => y.ts - x.ts).slice(0, 4);
    let body;

    if (lb.kind === 'match') {
      body = lb.matches.length ? lb.matches.map((m) => `<article class="match">
        <div class="match__side ${m.leader === 'a' ? 'lead' : ''}"><b>${esc(m.a.name)}</b></div>
        <div class="match__status"><b>${m.status}</b><small>${m.over ? 'Final' : m.thru ? `Thru ${m.thru}` : ''}</small></div>
        <div class="match__side match__side--b ${m.leader === 'b' ? 'lead' : ''}"><b>${esc(m.b.name)}</b></div>
        <div class="match__holes">${m.holes.map((r, i) => `<i class="${r == null ? '' : r > 0 ? 'a' : r < 0 ? 'b' : 'h'}" title="Hole ${m.a.holes[i].hole + 1}"></i>`).join('')}</div>
      </article>`).join('') : empty('No matches yet', 'Matches appear once a group tees off.');
    } else if (lb.kind === 'skins') {
      body = lb.games.map((g) => `<div class="lb">${g.rows.map((r, i) => `<div class="lb__row ${hotFor(r) ? 'lb__row--hot' : ''}">
          <span class="lb__pos">${i + 1}</span><span class="lb__name"><b>${esc(r.name)}</b><small>${r.wins.length ? `Holes ${r.wins.map((w) => w.hole).join(', ')}` : 'No skins yet'}</small></span>
          <span class="lb__score"><b>${r.skins}</b><small>skins</small></span></div>`).join('')}</div>
        ${g.carry ? `<p class="muted small">${g.carry} skin${g.carry > 1 ? 's' : ''} riding on the next hole.</p>` : ''}`).join('');
    } else {
      lb.rows.forEach((r) => {
        const prev = boardUi.ranks.get(r.id);
        if (prev != null && r.rank != null && prev !== r.rank) boardUi.moved.set(r.id, { dir: r.rank < prev ? 'up' : 'down', at: now });
        if (r.rank != null) boardUi.ranks.set(r.id, r.rank);
      });
      body = `<div class="lb">
        <div class="lb__head"><span>Pos</span><span>Player</span><span>Thru</span><span>${lb.kind === 'strokes' ? (boardUi.view === 'gross' ? 'Gross' : 'Net') : lb.kind === 'points' ? 'Points' : 'Vs par'}</span></div>
        ${lb.rows.map((r) => {
          const mv = boardUi.moved.get(r.id);
          const fresh = mv && now - mv.at < HOT_MS ? mv.dir : '';
          const h = hotFor(r);
          const open = boardUi.open === r.id;
          return `<div class="lb__row ${r.rank === 1 ? 'lb__row--lead' : ''} ${h ? `lb__row--hot lb__row--${h.type}` : ''}" data-act="open" data-id="${esc(r.id)}" role="button" tabindex="0" aria-expanded="${open}">
            <span class="lb__pos">${r.pos}${fresh ? `<i class="mv mv--${fresh}"></i>` : ''}</span>
            <span class="lb__name"><b>${esc(r.name)}</b>${h ? `<em class="lb__flash">${RESULT_LABEL[h.type]} on ${h.hole}</em>` : `<small>${r.ph != null ? `PH ${r.ph}` : 'Better ball'}</small>`}</span>
            <span class="lb__thru">${r.thru === r.total ? 'F' : r.thru || '–'}</span>
            <span class="lb__score ${r.under ? 'under' : ''}"><b>${r.score}</b><small>${r.detail}</small></span>
            ${open ? sideHoles(r) : ''}
          </div>`;
        }).join('')}
      </div>`;
    }

    return `
      <header class="boardhead">
        <div>${b.live ? live() : '<span class="tag">Final</span>'}<span class="eyebrow">${esc(formatById(b.format).name)}</span></div>
        <h2>${esc(b.name)}</h2>
        <p>${esc(b.where)} · ${fmtDate(b.date)} · ${b.rounds.length} group${b.rounds.length === 1 ? '' : 's'}</p>
      </header>
      <div class="toolbar">
        ${lb.kind === 'strokes' ? `<div class="seg" role="group" aria-label="Scoring view"><button class="${boardUi.view === 'net' ? 'on' : ''}" data-act="view" data-id="net">Net</button><button class="${boardUi.view === 'gross' ? 'on' : ''}" data-act="view" data-id="gross">Gross</button></div>` : '<span></span>'}
        ${state.mode === 'demo' && b.live ? `<button class="btn btn--small ${simRunning() ? 'btn--on' : ''}" data-act="sim">${icon('bolt')} ${simRunning() ? 'Stop simulation' : 'Simulate live play'}</button>` : ''}
      </div>
      ${body}
      ${recent.length ? `<section><h3 class="eyebrow">Highlights</h3><ul class="feed">${recent.map(feedItem).join('')}</ul></section>` : ''}
      ${b.live && b.rounds.length ? `<section><h3 class="eyebrow">Groups</h3><div class="cards">${b.rounds.map((r) => `<a class="card card--link" href="#score-${r.id}"><div><b>${r.cards.map((c) => esc(c.name.split(' ')[0])).join(', ')}</b><small>${r.status === 'live' ? 'Open scorecard' : 'Finished'}</small></div><span class="card__cta">${icon('next')}</span></a>`).join('')}</div></section>` : ''}`;
  },
  actions: {
    view({ id }) { boardUi.view = id; boardUi.ranks.clear(); },
    open({ id }) { boardUi.open = boardUi.open === id ? null : id; },
    sim() { simRunning() ? stopSim() : startSim(boardUi.id); },
  },
};

export const feedItem = (f) => `<li class="feed__item feed__item--${f.type}"><span class="feed__badge">${RESULT_LABEL[f.type]}</span><span><b>${esc(f.name)}</b> <small>Hole ${f.hole} · Par ${f.par}${f.where ? ` · ${esc(f.where)}` : ''}</small></span><time>${ago(f.ts)}</time></li>`;
