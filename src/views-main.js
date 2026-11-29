// Home, Handicaps, Events, Past rounds, Players, Courses and More.
import { state, db, byId, uid, prefs } from './store.js';
import { APP_NAME } from './firebase-config.js';
import { FORMATS, formatById, leaderboard, holeIndexes } from './formats.js';
import { courseHandicap, playingHandicap, scoreDifferential, round1 } from './whs.js';
import { historyOf, indexOf, me, sortedPlayers, boardOf, deleteRound } from './domain.js';
import { esc, icon, avatar, hi, empty, live, fmtDate, fmtDateLong, isoDay, openSheet, confirmSheet, toast, field, options, trendChart } from './ui.js';
import { scorecardTable, feedItem } from './views-play.js';
import { celebrate } from './celebrate.js';

const go = (route) => { location.hash = route; };
const parOf = (c) => c.pars.reduce((a, b) => a + b, 0);

// ---------- Home ----------
export const home = {
  title: APP_NAME,
  render() {
    const p = me();
    const h = p ? historyOf(p.id) : null;
    const idx = p ? indexOf(p.id) : null;
    const liveRounds = state.rounds.filter((r) => r.status === 'live');
    const mine = p && liveRounds.find((r) => r.cards.some((c) => c.playerIds.includes(p.id)));
    const liveEvents = state.events.filter((e) => e.status === 'live');
    const nextEvent = state.events.filter((e) => e.status === 'upcoming').sort((a, b) => a.date - b.date)[0];
    const hour = new Date().getHours();
    const hello = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
    const past = state.rounds.filter((r) => r.status === 'final').sort((a, b) => b.date - a.date).slice(0, 3);
    const feed = [...state.feed].sort((a, b) => b.ts - a.ts).slice(0, 4);
    const tiles = [
      ['handicaps', 'index', 'Handicaps', `${state.players.length} members on the World Handicap System`],
      ['events', 'calendar', 'Events', liveEvents.length ? `${liveEvents[0].name} is live` : nextEvent ? `Next: ${nextEvent.name}, ${fmtDate(nextEvent.date)}` : 'Nothing scheduled'],
      ['play', 'flag', 'Enter scores', mine ? 'You have a round in progress' : `${FORMATS.length} formats, hole by hole`],
      ['leaders', 'trophy', 'Leaderboards', liveRounds.length ? `${liveRounds.length} group${liveRounds.length > 1 ? 's' : ''} on the course` : 'Latest results'],
    ];
    return `
      <section class="hero">
        <div class="hero__text">
          <p class="eyebrow">${hello}</p>
          <h1>${p ? esc(p.name.split(' ')[0]) : 'Welcome'}</h1>
          ${p ? `<a class="hero__index" href="#player-${p.id}">
              <span class="hero__num">${hi(idx)}</span>
              <span><b>Handicap Index</b><small>${h.timeline.length} score${h.timeline.length === 1 ? '' : 's'} on record${h.lowIndex != null ? ` · Low ${hi(h.lowIndex)}` : ''}</small></span>
            </a>` : `<p class="muted">Choose your profile to see your Handicap Index here.</p><button class="btn btn--primary" data-act="pickme">Choose profile</button>`}
        </div>
        ${p ? `<div class="hero__chart"><span class="eyebrow">Index trend</span>${trendChart(h.timeline.slice(-20))}</div>` : ''}
      </section>
      ${mine ? `<a class="resume" href="#score-${mine.id}"><span>${live('In play')}<b>${esc(mine.courseName)}</b><small>${formatById(mine.format).name}</small></span><span class="btn btn--primary">Resume ${icon('next')}</span></a>` : ''}
      <nav class="menu" aria-label="Main menu">${tiles.map(([route, ic, title, sub]) => `
        <a class="tile tile--${route}" href="#${route}">${icon(ic)}<b>${title}</b><small>${esc(sub)}</small></a>`).join('')}
      </nav>
      <div class="split">
        <section><div class="section-head"><h2 class="section-title">On the course</h2><a href="#leaders">Leaderboards</a></div>
          ${feed.length ? `<ul class="feed">${feed.map(feedItem).join('')}</ul>` : '<p class="muted">Birdies, eagles and better show up here the moment they are scored.</p>'}</section>
        <section><div class="section-head"><h2 class="section-title">Past rounds</h2><a href="#rounds">All rounds</a></div>
          ${past.length ? `<div class="cards">${past.map(roundCard).join('')}</div>` : '<p class="muted">Finished rounds are kept here.</p>'}</section>
      </div>`;
  },
  actions: { pickme: () => pickProfile() },
};

function pickProfile() {
  if (!state.players.length) return go('players');
  openSheet({
    title: 'Who is using this device?', submit: null,
    body: `<ul class="people">${sortedPlayers().map((p) => `<li><button type="button" class="person ${prefs.get('me') === p.id ? 'person--on' : ''}" data-me="${p.id}">${avatar(p.name)}<span><b>${esc(p.name)}</b><small>Index ${hi(indexOf(p.id))}</small></span></button></li>`).join('')}</ul>`,
    onReady(form) {
      form.addEventListener('click', (e) => {
        const b = e.target.closest('[data-me]');
        if (!b) return;
        prefs.set('me', b.dataset.me);
        form.closest('.sheet-wrap').remove();
        window.dispatchEvent(new Event('fairway:render'));
      });
    },
  });
}

function winnerOf(round) {
  const lb = leaderboard(round.format, [round]);
  if (lb.kind === 'match') { const m = lb.matches[0]; return m ? (m.leader ? `${m[m.leader].name.split(' ')[0]} won ${m.status}` : m.status) : ''; }
  if (lb.kind === 'skins') { const t = lb.games[0]?.rows[0]; return t?.skins ? `${t.name.split(' ')[0]} · ${t.skins} skins` : ''; }
  const t = lb.rows[0];
  return t?.thru ? `${t.name.split(' ')[0]} · ${t.score}${lb.kind === 'points' ? ' pts' : ''}` : '';
}
const roundCard = (r) => `<a class="card card--link" href="#round-${r.id}">
  <div><b>${esc(r.courseName)}</b><small>${fmtDate(r.date)} · ${formatById(r.format).name} · ${r.cards.length} ${r.cards.length === 1 ? 'card' : 'cards'}</small></div>
  <span class="card__cta">${esc(winnerOf(r))} ${icon('next')}</span></a>`;

// ---------- Handicaps ----------
export const handicaps = {
  title: 'Handicaps',
  render() {
    if (!state.players.length) return empty('No players yet', 'Add your members to start tracking Handicap Indexes.', '<a class="btn btn--primary" href="#players">Add players</a>');
    const rows = sortedPlayers().map((p) => ({ p, idx: indexOf(p.id), h: historyOf(p.id) })).sort((a, b) => (a.idx ?? 99) - (b.idx ?? 99));
    return `<p class="lede">Indexes follow the World Handicap System: the best 8 of the last 20 score differentials, with exceptional-score reductions and the soft and hard caps applied.</p>
      <ul class="hlist">${rows.map(({ p, idx, h }) => {
        const t = h.timeline.filter((x) => x.index != null);
        const delta = t.length > 1 ? round1(t.at(-1).index - t.at(-2).index) : 0;
        return `<li><a class="hrow" href="#player-${p.id}">
          ${avatar(p.name)}
          <span class="hrow__name"><b>${esc(p.name)}</b><small>${h.timeline.length} scores${h.needed ? ` · ${h.needed} more for an index` : ''}</small></span>
          ${delta ? `<span class="delta delta--${delta < 0 ? 'down' : 'up'}">${delta < 0 ? '▼' : '▲'} ${Math.abs(delta).toFixed(1)}</span>` : ''}
          <span class="hrow__idx">${hi(idx)}</span>
        </a></li>`;
      }).join('')}</ul>
      <a class="btn btn--ghost btn--block" href="#players">${icon('users')} Manage players</a>`;
  },
};

let calc = { courseId: null, teeId: null };
export const player = {
  title: (id) => byId('players', id)?.name || 'Player',
  back: 'handicaps',
  render(id) {
    const p = byId('players', id);
    if (!p) return empty('Player not found', 'They may have been removed.', '<a class="btn" href="#handicaps">Back to Handicaps</a>');
    const h = historyOf(id);
    const idx = indexOf(id);
    const records = state.scores.filter((s) => s.playerId === id).sort((a, b) => b.date - a.date);
    const course = byId('courses', calc.courseId) || state.courses[0];
    const tee = course?.tees.find((t) => t.id === calc.teeId) || course?.tees[0];
    const ch = course && tee ? courseHandicap(idx, tee.slope, tee.rating, parOf(course)) : null;
    return `
      <section class="idx">
        <div class="idx__main">${avatar(p.name, 'avatar--lg')}<div><span class="eyebrow">Handicap Index</span><div class="idx__num">${hi(idx)}</div>
          <p>${h.index == null ? (p.startIndex != null ? `Starting index until ${h.needed} more score${h.needed === 1 ? ' is' : 's are'} posted` : `${h.needed} more score${h.needed === 1 ? '' : 's'} needed`) : `Low index ${hi(h.lowIndex)}${h.cap ? ` · ${h.cap} cap applied` : ''}`}</p></div></div>
        <div class="idx__chart"><span class="eyebrow">Last 20 revisions</span>${trendChart(h.timeline.slice(-20), { height: 110 })}</div>
      </section>
      ${course ? `<section class="panel"><h3 class="eyebrow">Course handicap</h3>
        <div class="calc">
          <label class="field"><span>Course</span><select id="calc-course" data-change="course">${options(state.courses.map((c) => [c.id, c.name]), course.id)}</select></label>
          <label class="field"><span>Tees</span><select id="calc-tee" data-change="tee">${options(course.tees.map((t) => [t.id, `${t.name} (${t.rating} / ${t.slope})`]), tee.id)}</select></label>
          <div class="calc__out"><span><b class="num">${ch ?? '—'}</b><small>Course handicap</small></span><span><b class="num">${ch == null ? '—' : playingHandicap(ch, 0.95)}</b><small>Playing, 95%</small></span></div>
        </div></section>` : ''}
      <section><div class="section-head"><h2 class="section-title">Score record</h2><button class="btn btn--small" data-act="post" data-id="${p.id}">${icon('plus')} Post a score</button></div>
        ${records.length ? `<div class="scroll-x"><table class="table">
          <thead><tr><th>Date</th><th>Course</th><th class="r">Gross</th><th class="r">Adj.</th><th class="r">CR / Slope</th><th class="r">Diff.</th></tr></thead>
          <tbody>${records.map((r) => {
            const adj = h.adjustments.get(r.id);
            return `<tr class="${h.counting.has(r.id) ? 'counting' : ''} ${h.window.has(r.id) ? '' : 'old'}">
              <td>${fmtDateLong(r.date)}</td><td>${esc(r.courseName)}<small>${esc(r.teeName || '')}${r.holes === 9 ? ' · 9 holes' : ''}</small></td>
              <td class="r">${r.gross}</td><td class="r">${r.ags}</td><td class="r">${r.rating} / ${r.slope}</td>
              <td class="r"><b>${r.differential.toFixed(1)}</b>${adj ? `<small>${adj} ESR</small>` : ''}</td></tr>`;
          }).join('')}</tbody></table></div>
          <p class="legend"><i class="swatch"></i> Counting toward the index · faded rows are outside the last 20</p>` : '<p class="muted">No scores posted yet. Finish a round or post a score to begin.</p>'}
      </section>`;
  },
  onChange: { course(v) { calc = { courseId: v, teeId: null }; }, tee(v) { calc.teeId = v; } },
  actions: { post: ({ id }) => postScore(id) },
};

function postScore(playerId) {
  if (!state.courses.length) return toast('Add a course first');
  const teeOptions = state.courses.flatMap((c) => c.tees.map((t) => [`${c.id}|${t.id}`, `${c.name} · ${t.name}`]));
  openSheet({
    title: 'Post a score', submit: 'Post score',
    body: `${field('Course and tees', `<select name="tee" id="ps-tee">${options(teeOptions)}</select>`)}
      ${field('Date played', `<input type="date" name="date" id="ps-date" value="${isoDay(Date.now())}" max="${isoDay(Date.now())}" required>`)}
      ${field('Holes', `<select name="holes" id="ps-holes"><option value="18">18 holes</option><option value="9">9 holes</option></select>`)}
      ${field('Adjusted gross score', `<input type="number" name="ags" id="ps-ags" inputmode="numeric" min="20" max="200" required>`, 'Cap each hole at net double bogey before adding up.')}`,
    onSubmit(d) {
      const ags = Number(d.ags);
      const nine = d.holes === '9';
      if (!ags || ags < (nine ? 25 : 50) || ags > 200) return 'Enter the adjusted gross score for the round.';
      const [courseId, teeId] = d.tee.split('|');
      const course = byId('courses', courseId);
      const tee = course.tees.find((t) => t.id === teeId);
      const rating = nine ? tee.rating / 2 : tee.rating;
      const date = new Date(`${d.date}T12:00:00`).getTime() || Date.now();
      const id = uid();
      db.set('scores', id, { playerId, date, courseName: course.name, teeName: tee.name, rating, slope: tee.slope, par: nine ? Math.round(parOf(course) / 2) : parOf(course), holes: nine ? 9 : 18, gross: ags, ags,
        differential: scoreDifferential({ ags, rating, slope: tee.slope, nine, index: indexOf(playerId) }), roundId: null, format: 'Posted score', createdAt: Date.now() });
      toast('Score posted');
    },
  });
}

// ---------- Events ----------
export const events = {
  title: 'Events',
  render() {
    const list = [...state.events].sort((a, b) => a.date - b.date);
    const item = (e) => {
      const course = byId('courses', e.courseId);
      return `<a class="card card--link" href="#event-${e.id}">
        <div class="datechip"><b>${new Date(e.date).getDate()}</b><small>${new Intl.DateTimeFormat(undefined, { month: 'short' }).format(new Date(e.date))}</small></div>
        <div>${e.status === 'live' ? live() : ''}<b>${esc(e.name)}</b><small>${formatById(e.format).name} · ${esc(course?.name || '')} · ${e.playerIds.length} players</small></div>
        <span class="card__cta">${icon('next')}</span></a>`;
    };
    const groups = [['Live', list.filter((e) => e.status === 'live')], ['Upcoming', list.filter((e) => e.status === 'upcoming')], ['Completed', list.filter((e) => e.status === 'final').reverse()]];
    return `<div class="section-head"><p class="lede">Competitions with a field, a format and one shared live leaderboard.</p><button class="btn btn--primary" data-act="new">${icon('plus')} New event</button></div>
      ${list.length ? groups.filter(([, l]) => l.length).map(([t, l]) => `<section><h2 class="section-title">${t}</h2><div class="cards">${l.map(item).join('')}</div></section>`).join('') : empty('No events yet', 'Create a competition, pick the field, and send groups out with live scoring.')}`;
  },
  actions: {
    new() {
      if (!state.courses.length) return toast('Add a course first');
      const teeOptions = state.courses.flatMap((c) => c.tees.map((t) => [`${c.id}|${t.id}`, `${c.name} · ${t.name}`]));
      openSheet({
        title: 'New event', submit: 'Create event',
        body: `${field('Event name', '<input name="name" id="ev-name" required maxlength="60" placeholder="Monthly Medal">')}
          ${field('Date', `<input type="date" name="date" id="ev-date" value="${isoDay(Date.now())}" required>`)}
          ${field('Course and tees', `<select name="tee" id="ev-tee">${options(teeOptions)}</select>`)}
          ${field('Format', `<select name="format" id="ev-format">${options(FORMATS.map((f) => [f.id, f.name]))}</select>`)}
          ${field('Holes', '<select name="holes" id="ev-holes"><option value="all">18 holes</option><option value="front">Front 9</option><option value="back">Back 9</option></select>')}
          <fieldset class="checks"><legend>Field</legend>${sortedPlayers().map((p) => `<label><input type="checkbox" name="p_${p.id}" checked> ${esc(p.name)} <small>${hi(indexOf(p.id))}</small></label>`).join('')}</fieldset>`,
        onSubmit(d) {
          if (!d.name?.trim()) return 'Give the event a name.';
          const playerIds = state.players.filter((p) => d[`p_${p.id}`]).map((p) => p.id);
          if (!playerIds.length) return 'Select at least one player for the field.';
          const [courseId, teeId] = d.tee.split('|');
          const id = uid();
          db.set('events', id, { name: d.name.trim(), date: new Date(`${d.date}T08:00:00`).getTime() || Date.now(), courseId, teeId, format: d.format, holes: d.holes, playerIds, status: 'upcoming', createdAt: Date.now() });
          go(`event-${id}`);
        },
      });
    },
  },
};

export const event = {
  title: (id) => byId('events', id)?.name || 'Event',
  back: 'events',
  render(id) {
    const e = byId('events', id);
    if (!e) return empty('Event not found', 'It may have been removed.', '<a class="btn" href="#events">All events</a>');
    const course = byId('courses', e.courseId);
    const tee = course?.tees.find((t) => t.id === e.teeId);
    const b = boardOf(id);
    const out = new Set(b.rounds.flatMap((r) => r.cards.flatMap((c) => c.playerIds)));
    const lb = leaderboard(e.format, b.rounds);
    const top = (lb.rows || []).filter((r) => r.thru).slice(0, 3);
    return `
      <header class="boardhead">
        <div>${e.status === 'live' ? live() : `<span class="tag">${e.status === 'final' ? 'Final' : 'Upcoming'}</span>`}<span class="eyebrow">${formatById(e.format).name}</span></div>
        <h2>${esc(e.name)}</h2>
        <p>${fmtDateLong(e.date)} · ${esc(course?.name || '')}${tee ? ` · ${esc(tee.name)} tees` : ''}</p>
      </header>
      <div class="actions">
        ${e.status !== 'final' ? `<a class="btn btn--primary" href="#play-${e.id}">${icon('flag')} Send out a group</a>` : ''}
        <a class="btn" href="#board-${e.id}">${icon('trophy')} Leaderboard</a>
        ${e.status === 'live' ? `<button class="btn btn--ghost" data-act="close" data-id="${e.id}">Close event</button>` : ''}
        ${e.status === 'upcoming' ? `<button class="btn btn--ghost" data-act="remove" data-id="${e.id}">${icon('trash')} Delete</button>` : ''}
      </div>
      ${top.length ? `<section class="panel"><h3 class="eyebrow">${e.status === 'final' ? 'Podium' : 'Leading'}</h3><ul class="rows">${top.map((r) => `<li><span><b class="pos">${r.pos}</b> ${esc(r.name)}</span><b class="num">${r.score}${lb.kind === 'points' ? ' pts' : ''}</b></li>`).join('')}</ul></section>` : ''}
      ${b.rounds.length ? `<section><h2 class="section-title">Groups</h2><div class="cards">${b.rounds.map((r) => `<a class="card card--link" href="#${r.status === 'live' ? 'score' : 'round'}-${r.id}"><div>${r.status === 'live' ? live() : '<span class="tag">Final</span>'}<b>${r.cards.map((c) => esc(c.name.split(' ')[0])).join(', ')}</b><small>${r.status === 'live' ? 'Open scorecard' : 'View card'}</small></div><span class="card__cta">${icon('next')}</span></a>`).join('')}</div></section>` : ''}
      <section><h2 class="section-title">Field · ${e.playerIds.length}</h2><ul class="people people--static">${e.playerIds.map((pid) => byId('players', pid)).filter(Boolean).map((p) => `<li><a class="person" href="#player-${p.id}">${avatar(p.name)}<span><b>${esc(p.name)}</b><small>Index ${hi(indexOf(p.id))}</small></span>${out.has(p.id) ? '<em>On course</em>' : ''}</a></li>`).join('')}</ul></section>`;
  },
  actions: {
    async close({ id }) {
      if (await confirmSheet('Close this event?', 'The leaderboard becomes final. Groups still playing can finish their cards.', 'Close event')) db.update('events', id, { status: 'final' });
    },
    async remove({ id }) {
      if (await confirmSheet('Delete this event?', 'This cannot be undone.', 'Delete event')) { db.remove('events', id); go('events'); }
    },
  },
};

// ---------- Past rounds ----------
export const rounds = {
  title: 'Past rounds',
  back: 'home',
  render() {
    const p = me();
    const list = state.rounds.filter((r) => r.status === 'final').sort((a, b) => b.date - a.date);
    if (!list.length) return empty('No finished rounds yet', 'Every round you finish is kept here with its full scorecard.', '<a class="btn btn--primary" href="#play">Enter scores</a>');
    const mine = p ? list.filter((r) => r.cards.some((c) => c.playerIds.includes(p.id))) : [];
    return `${mine.length ? `<section><h2 class="section-title">Your rounds</h2><div class="cards">${mine.map(roundCard).join('')}</div></section>` : ''}
      <section><h2 class="section-title">${mine.length ? 'All rounds' : 'Finished rounds'}</h2><div class="cards">${list.map(roundCard).join('')}</div></section>`;
  },
};

export const round = {
  title: (id) => byId('rounds', id)?.courseName || 'Round',
  back: 'rounds',
  render(id) {
    const r = byId('rounds', id);
    if (!r) return empty('Round not found', 'It may have been deleted.', '<a class="btn" href="#rounds">Past rounds</a>');
    const lb = leaderboard(r.format, [r]);
    const posted = state.scores.filter((s) => s.roundId === r.id);
    const result = lb.kind === 'match' ? lb.matches.map((m) => `<li><span>${esc(m.a.name)} v ${esc(m.b.name)}</span><b class="num">${m.leader ? `${esc(m[m.leader].name.split(' ')[0])} ${m.status}` : m.status}</b></li>`).join('')
      : lb.kind === 'skins' ? lb.games[0].rows.map((x) => `<li><span>${esc(x.name)}</span><b class="num">${x.skins} skins</b></li>`).join('')
      : lb.rows.map((x) => `<li><span><b class="pos">${x.pos}</b> ${esc(x.name)}</span><b class="num">${x.score}${lb.kind === 'points' ? ' pts' : ''} <small>${lb.kind === 'strokes' ? `${x.gross} gross` : ''}</small></b></li>`).join('');
    return `
      <header class="boardhead">
        <div>${r.status === 'live' ? live() : '<span class="tag">Final</span>'}<span class="eyebrow">${formatById(r.format).name}</span></div>
        <h2>${esc(r.courseName)}</h2>
        <p>${fmtDateLong(r.date)} · ${esc(r.teeName)} tees · ${r.rating} / ${r.slope} · ${holeIndexes(r.holes).length} holes</p>
      </header>
      <section class="panel"><h3 class="eyebrow">Result</h3><ul class="rows">${result}</ul></section>
      <section><h2 class="section-title">Scorecard</h2>${scorecardTable(r)}</section>
      ${posted.length ? `<section class="panel"><h3 class="eyebrow">Posted for handicap</h3><ul class="rows">${posted.map((s) => `<li><span>${esc(byId('players', s.playerId)?.name || 'Player')} <small class="muted">adjusted ${s.ags}</small></span><b class="num">${s.differential.toFixed(1)} <small>diff.</small></b></li>`).join('')}</ul></section>` : ''}
      <div class="actions">
        ${r.status === 'live' ? `<a class="btn btn--primary" href="#score-${r.id}">Continue scoring</a>` : ''}
        <button class="btn btn--ghost" data-act="remove" data-id="${r.id}">${icon('trash')} Delete round</button>
      </div>`;
  },
  actions: {
    async remove({ id }) {
      if (await confirmSheet('Delete this round?', 'The scorecard and any handicap scores posted from it are removed.', 'Delete round')) { deleteRound(byId('rounds', id)); go('rounds'); }
    },
  },
};

// ---------- Players ----------
export const players = {
  title: 'Players',
  back: 'more',
  render() {
    return `<div class="section-head"><p class="lede">Members and guests who can be added to rounds and events.</p><button class="btn btn--primary" data-act="add">${icon('plus')} Add player</button></div>
      ${state.players.length ? `<ul class="people people--static">${sortedPlayers().map((p) => `<li><a class="person" href="#player-${p.id}">${avatar(p.name)}<span><b>${esc(p.name)}</b><small>Index ${hi(indexOf(p.id))}</small></span>${prefs.get('me') === p.id ? '<em>You</em>' : ''}</a></li>`).join('')}</ul>` : empty('No players yet', 'Add the first player to get going.')}`;
  },
  actions: {
    add() {
      openSheet({
        title: 'Add player', submit: 'Add player',
        body: `${field('Full name', '<input name="name" id="pl-name" required maxlength="50" autocomplete="off">')}
          ${field('Current Handicap Index (optional)', '<input name="index" id="pl-index" type="number" step="0.1" min="-10" max="54" inputmode="decimal">', 'Used until three scores are posted here.')}`,
        onSubmit(d) {
          const name = d.name?.trim();
          if (!name) return 'Enter the player\'s name.';
          const start = d.index === '' ? null : Number(d.index);
          if (start != null && (Number.isNaN(start) || start > 54 || start < -10)) return 'A Handicap Index is between +10 and 54.0.';
          const id = uid();
          db.set('players', id, { name, startIndex: start, createdAt: Date.now() });
          if (!prefs.get('me')) prefs.set('me', id);
          toast(`${name} added`);
        },
      });
    },
  },
};

// ---------- Courses ----------
const DEFAULT_PARS = '4 4 3 5 4 4 3 4 5 4 3 4 5 4 4 3 4 5';
const DEFAULT_SI = '9 3 17 7 1 11 15 5 13 4 18 8 12 2 10 16 6 14';
export const courses = {
  title: 'Courses',
  back: 'more',
  render() {
    return `<div class="section-head"><p class="lede">Pars, stroke indexes and tee ratings drive every handicap calculation.</p><button class="btn btn--primary" data-act="add">${icon('plus')} Add course</button></div>
      ${state.courses.length ? `<div class="cards">${state.courses.map((c) => `<div class="card"><div><b>${esc(c.name)}</b><small>${esc(c.location || '')} · Par ${parOf(c)}</small>
        <div class="chips chips--static">${c.tees.map((t) => `<span class="chip"><i class="tee" style="background:${esc(t.color || '#888')}"></i>${esc(t.name)} <small>${t.rating} / ${t.slope}</small></span>`).join('')}</div></div></div>`).join('')}</div>` : empty('No courses yet', 'Add your home course to start scoring.')}`;
  },
  actions: {
    add() {
      openSheet({
        title: 'Add course', submit: 'Add course',
        body: `${field('Course name', '<input name="name" id="co-name" required maxlength="60">')}
          ${field('Par for holes 1 to 18', `<input name="pars" id="co-pars" value="${DEFAULT_PARS}" inputmode="numeric">`, '18 numbers separated by spaces.')}
          ${field('Stroke index for holes 1 to 18', `<input name="si" id="co-si" value="${DEFAULT_SI}" inputmode="numeric">`, 'Each number from 1 to 18 once.')}
          <div class="grid3">${field('Tee name', '<input name="tee" id="co-tee" value="Club">')}${field('Course rating', '<input name="rating" id="co-rating" type="number" step="0.1" value="71.0">')}${field('Slope', '<input name="slope" id="co-slope" type="number" value="125">')}</div>`,
        onSubmit(d) {
          const nums = (s) => String(s).trim().split(/[\s,]+/).map(Number);
          const pars = nums(d.pars), si = nums(d.si);
          if (!d.name?.trim()) return 'Enter the course name.';
          if (pars.length !== 18 || pars.some((p) => ![3, 4, 5, 6].includes(p))) return 'Enter 18 pars, each between 3 and 6.';
          if (si.length !== 18 || [...si].sort((a, b) => a - b).some((v, i) => v !== i + 1)) return 'Stroke indexes must be the numbers 1 to 18, each used once.';
          const rating = Number(d.rating), slope = Number(d.slope);
          if (!(rating > 50 && rating < 85)) return 'Course rating is usually between 60 and 80.';
          if (!(slope >= 55 && slope <= 155)) return 'Slope is between 55 and 155.';
          db.set('courses', uid(), { name: d.name.trim(), location: '18 holes', pars, si, tees: [{ id: 'tee1', name: d.tee?.trim() || 'Club', color: '#e9e4d4', rating, slope }], createdAt: Date.now() });
          toast('Course added');
        },
      });
    },
  },
};

// ---------- More ----------
export const more = {
  title: 'More',
  back: 'home',
  render() {
    const p = me();
    const sound = prefs.get('sound', true);
    const theme = prefs.get('theme', 'auto');
    return `
      <section class="panel"><h3 class="eyebrow">This device</h3>
        <ul class="rows rows--tap">
          <li><span>${p ? `${avatar(p.name)} ${esc(p.name)}` : 'No profile selected'}</span><button class="btn btn--small" data-act="pickme">${p ? 'Switch' : 'Choose'}</button></li>
          <li><span>${icon('sound')} Celebration sounds</span><button class="switch ${sound ? 'on' : ''}" data-act="sound" role="switch" aria-checked="${sound}" aria-label="Celebration sounds"><i></i></button></li>
          <li><span>Appearance</span><div class="seg">${['auto', 'light', 'dark'].map((t) => `<button class="${theme === t ? 'on' : ''}" data-act="theme" data-id="${t}">${t[0].toUpperCase() + t.slice(1)}</button>`).join('')}</div></li>
        </ul></section>
      <nav class="cards">
        <a class="card card--link" href="#rounds"><div><b>Past rounds</b><small>Every finished scorecard</small></div><span class="card__cta">${icon('next')}</span></a>
        <a class="card card--link" href="#players"><div><b>Players</b><small>${state.players.length} on the roster</small></div><span class="card__cta">${icon('next')}</span></a>
        <a class="card card--link" href="#courses"><div><b>Courses</b><small>${state.courses.length} set up</small></div><span class="card__cta">${icon('next')}</span></a>
      </nav>
      <section class="panel"><h3 class="eyebrow">Preview the celebrations</h3>
        <div class="chips">${[['birdie', 'Birdie'], ['eagle', 'Eagle'], ['albatross', 'Albatross'], ['ace', 'Hole in one']].map(([t, l]) => `<button class="chip" data-act="demo" data-id="${t}">${l}</button>`).join('')}</div></section>
      <section class="panel"><h3 class="eyebrow">Data</h3>
        <p class="muted small">${state.mode === 'cloud' ? 'Connected to Firestore. Scores sync live across every device.' : 'Demo mode. Data is saved in this browser only. Add your Firebase config to sync across devices.'}</p>
        ${state.error ? `<p class="error small">${esc(state.error)}</p>` : ''}
        <div class="actions">${state.mode === 'demo' ? '<button class="btn btn--ghost" data-act="reset">Reset sample data</button>' : !state.players.length ? '<button class="btn btn--ghost" data-act="reset">Load sample data</button>' : ''}</div>
      </section>`;
  },
  actions: {
    pickme: () => pickProfile(),
    sound() { prefs.set('sound', !prefs.get('sound', true)); },
    theme({ id }) { prefs.set('theme', id); window.dispatchEvent(new Event('fairway:theme')); },
    demo({ id }) { celebrate(id, { name: me()?.name || 'Your name', hole: 7, par: id === 'ace' ? 3 : id === 'birdie' ? 4 : 5 }); },
    async reset() {
      if (await confirmSheet('Load the sample data?', state.mode === 'demo' ? 'Everything in this browser is replaced with the sample club.' : 'Sample players, courses, events and rounds are written to your Firestore project.', 'Load sample data')) { await db.seed(); toast('Sample data loaded'); }
    },
  },
};
