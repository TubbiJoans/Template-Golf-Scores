// Scoring formats and leaderboard maths. Pure functions, no I/O.
import { allocateStrokes, courseHandicap, playingHandicap } from './whs.js';

// kind:  strokes | points | parbogey | match | skins
// unit:  individual (one card per player) | bestball (card per player, best of the team counts)
//        | oneball (one card per team)
// allowance values follow WHS Appendix C recommendations.
export const FORMATS = [
  { id: 'stroke', name: 'Stroke Play', group: 'Individual', kind: 'strokes', unit: 'individual', allowance: 0.95, posts: true,
    blurb: 'Every shot counts. Lowest net total wins.' },
  { id: 'stableford', name: 'Stableford', group: 'Individual', kind: 'points', unit: 'individual', allowance: 0.95, posts: true,
    blurb: 'Points per hole against your net score. Most points wins.' },
  { id: 'modstableford', name: 'Modified Stableford', group: 'Individual', kind: 'points', unit: 'individual', allowance: 0.95, posts: true, modified: true,
    blurb: 'Big rewards for eagles and birdies, penalties for bogeys.' },
  { id: 'parbogey', name: 'Par / Bogey', group: 'Individual', kind: 'parbogey', unit: 'individual', allowance: 0.9, posts: true,
    blurb: 'Win, halve or lose each hole against the course.' },
  { id: 'maxscore', name: 'Maximum Score', group: 'Individual', kind: 'strokes', unit: 'individual', allowance: 0.95, posts: true, maxScore: true,
    blurb: 'Stroke play with every hole capped at net double bogey.' },
  { id: 'match', name: 'Match Play', group: 'Head to head', kind: 'match', unit: 'individual', allowance: 1, sides: 2, offLowest: true,
    blurb: 'Two players, hole by hole. Strokes given off the lower handicap.' },
  { id: 'skins', name: 'Skins', group: 'Head to head', kind: 'skins', unit: 'individual', allowance: 1, offLowest: true,
    blurb: 'Win a hole outright to take the skin. Ties carry over.' },
  { id: 'fourball', name: 'Four-Ball Better Ball', group: 'Team', kind: 'strokes', unit: 'bestball', teamSize: 2, allowance: 0.85,
    blurb: 'Pairs play their own ball. The better net score counts.' },
  { id: 'fourballstableford', name: 'Four-Ball Stableford', group: 'Team', kind: 'points', unit: 'bestball', teamSize: 2, allowance: 0.85,
    blurb: 'Pairs play their own ball. The better points score counts.' },
  { id: 'fourballmatch', name: 'Four-Ball Match Play', group: 'Team', kind: 'match', unit: 'bestball', teamSize: 2, allowance: 0.9, sides: 2, offLowest: true,
    blurb: 'Pair against pair, better ball on every hole.' },
  { id: 'foursomes', name: 'Foursomes', group: 'Team', kind: 'strokes', unit: 'oneball', teamSize: 2, team: [0.5, 0.5],
    blurb: 'Alternate shot with one ball. Half the combined handicap.' },
  { id: 'greensomes', name: 'Greensomes', group: 'Team', kind: 'strokes', unit: 'oneball', teamSize: 2, team: [0.6, 0.4],
    blurb: 'Both drive, pick one, then alternate. 60% low + 40% high.' },
  { id: 'chapman', name: 'Chapman / Pinehurst', group: 'Team', kind: 'strokes', unit: 'oneball', teamSize: 2, team: [0.6, 0.4],
    blurb: 'Both drive, swap balls, pick one, then alternate.' },
  { id: 'scramble', name: 'Scramble', group: 'Team', kind: 'strokes', unit: 'oneball', teamSize: 4, teamSizes: [2, 3, 4],
    scramble: { 2: [0.35, 0.15], 3: [0.3, 0.2, 0.1], 4: [0.25, 0.2, 0.15, 0.1] },
    blurb: 'Everyone plays from the best shot. One team score per hole.' },
];

export const formatById = (id) => FORMATS.find((f) => f.id === id) || FORMATS[0];

export function holeIndexes(holes) {
  const all = Array.from({ length: 18 }, (_, i) => i);
  return holes === 'front' ? all.slice(0, 9) : holes === 'back' ? all.slice(9) : all;
}

/** Name for a gross score relative to par. */
export function resultName(score, par) {
  if (score == null) return null;
  if (score === 1) return 'ace';
  const d = score - par;
  return d <= -3 ? 'albatross' : d === -2 ? 'eagle' : d === -1 ? 'birdie' : d === 0 ? 'par' : d === 1 ? 'bogey' : d === 2 ? 'double' : 'other';
}
export const RESULT_LABEL = { ace: 'Hole in one', albatross: 'Albatross', eagle: 'Eagle', birdie: 'Birdie', par: 'Par', bogey: 'Bogey', double: 'Double', other: 'Other' };
export const CELEBRATED = ['birdie', 'eagle', 'albatross', 'ace'];

/**
 * Build the scoring cards for a round.
 * players: [{ id, name, index }] in playing order; teams are formed in order
 * (first `teamSize` players are team 1, and so on).
 */
export function buildCards(format, players, tee, pars, holes, teamSize) {
  const idx = holeIndexes(holes);
  const nine = idx.length === 9;
  const par = idx.reduce((s, i) => s + pars[i], 0);
  const rating = nine ? tee.rating / 2 : tee.rating;
  const size = format.unit === 'individual' ? 1 : teamSize || format.teamSize || 2;
  const withCh = players.map((p, i) => ({
    ...p,
    ch: courseHandicap(p.index ?? 0, tee.slope, rating, par, nine) ?? 0,
    team: format.unit === 'individual' ? null : `T${Math.floor(i / size) + 1}`,
  }));

  if (format.unit !== 'oneball') {
    return withCh.map((p) => ({
      id: p.id, name: p.name, playerIds: [p.id], index: p.index ?? null,
      ch: p.ch, ph: playingHandicap(p.ch, format.allowance), team: p.team,
    }));
  }
  const teams = new Map();
  for (const p of withCh) teams.set(p.team, [...(teams.get(p.team) || []), p]);
  return [...teams.entries()].map(([team, members]) => {
    const sorted = [...members].sort((a, b) => a.ch - b.ch);
    const weights = format.scramble ? format.scramble[members.length] || format.scramble[4] : format.team;
    const ph = Math.round(sorted.reduce((s, m, i) => s + m.ch * (weights[i] ?? 0), 0) + 1e-9);
    return { id: team, name: members.map((m) => m.name.split(' ')[0]).join(' & '), playerIds: members.map((m) => m.id), index: null, ch: null, ph, team };
  });
}

const stablefordPoints = (net, par) => Math.max(0, 2 + par - net);
const modifiedPoints = (net, par) => {
  const d = net - par;
  return d <= -3 ? 8 : d === -2 ? 5 : d === -1 ? 2 : d === 0 ? 0 : d === 1 ? -1 : -3;
};

/** Per-card numbers for the holes in play. */
export function cardStats(round, card) {
  const format = formatById(round.format);
  const idx = holeIndexes(round.holes);
  const pars = idx.map((i) => round.pars[i]);
  const si = idx.map((i) => round.si[i]);
  let ph = card.ph || 0;
  if (format.offLowest) ph -= Math.min(...round.cards.map((c) => c.ph || 0));
  const strokes = allocateStrokes(ph, si);
  const raw = round.scores?.[card.id] || [];
  const holes = idx.map((h, k) => {
    let gross = raw[h] ?? null;
    if (gross == null) return { hole: h, par: pars[k], si: si[k], strokes: strokes[k], gross: null, net: null, pts: null };
    const entered = gross;
    if (format.maxScore) gross = Math.min(gross, pars[k] + 2 + strokes[k]);
    const net = gross - strokes[k];
    const pts = format.kind === 'points' ? (format.modified ? modifiedPoints(net, pars[k]) : stablefordPoints(net, pars[k]))
      : format.kind === 'parbogey' ? Math.sign(pars[k] - net) : null;
    return { hole: h, par: pars[k], si: si[k], strokes: strokes[k], gross, entered, net, pts };
  });
  return { card, ph, holes };
}

function totals(holes) {
  const played = holes.filter((h) => h.gross != null);
  const parPlayed = played.reduce((s, h) => s + h.par, 0);
  const gross = played.reduce((s, h) => s + h.gross, 0);
  const net = played.reduce((s, h) => s + h.net, 0);
  return {
    thru: played.length, gross, net,
    toParGross: gross - parPlayed, toParNet: net - parPlayed,
    points: played.reduce((s, h) => s + (h.pts || 0), 0),
  };
}

/** Sides are what compete: a player, a one-ball team, or a better-ball team. */
export function sidesOf(round) {
  const format = formatById(round.format);
  const stats = round.cards.map((c) => cardStats(round, c));
  if (format.unit !== 'bestball') {
    return stats.map((s) => ({ id: `${round.id}:${s.card.id}`, roundId: round.id, name: s.card.name, cardIds: [s.card.id], ph: s.ph, holes: s.holes, ...totals(s.holes) }));
  }
  const teams = new Map();
  for (const s of stats) teams.set(s.card.team, [...(teams.get(s.card.team) || []), s]);
  return [...teams.entries()].map(([team, members]) => {
    const holes = members[0].holes.map((_, k) => {
      const scored = members.map((m) => m.holes[k]).filter((h) => h.gross != null);
      if (!scored.length) return { ...members[0].holes[k], gross: null, net: null, pts: null };
      const best = scored.reduce((a, b) => (format.kind === 'points' ? (b.pts > a.pts ? b : a) : b.net < a.net ? b : a));
      return { ...best, gross: Math.min(...scored.map((h) => h.gross)) , bestNet: best.net };
    });
    return {
      id: `${round.id}:${team}`, roundId: round.id, cardIds: members.map((m) => m.card.id),
      name: members.map((m) => m.card.name.split(' ')[0]).join(' & '), ph: null, holes, ...totals(holes),
    };
  });
}

export const fmtToPar = (n) => (n === 0 ? 'E' : n > 0 ? `+${n}` : `${n}`);

function rank(rows, key, desc = false) {
  const started = rows.filter((r) => r.thru > 0).sort((a, b) => (desc ? b[key] - a[key] : a[key] - b[key]) || b.thru - a.thru);
  const waiting = rows.filter((r) => r.thru === 0);
  started.forEach((r, i) => {
    const prev = started[i - 1];
    r.rank = prev && prev[key] === r[key] ? prev.rank : i + 1;
  });
  started.forEach((r) => {
    const tied = started.filter((x) => x.rank === r.rank).length > 1;
    r.pos = `${tied ? 'T' : ''}${r.rank}`;
  });
  waiting.forEach((r) => (r.pos = '–'));
  return [...started, ...waiting];
}

function matchResult(round) {
  const [a, b] = sidesOf(round);
  if (!a || !b) return null;
  const total = a.holes.length;
  let up = 0, thru = 0, decidedAt = null;
  const holes = a.holes.map((ha, k) => {
    const hb = b.holes[k];
    if (ha.net == null || hb.net == null || decidedAt != null) return null;
    const r = Math.sign(hb.net - ha.net); // +1 = A wins the hole
    up += r; thru += 1;
    if (Math.abs(up) > total - thru) decidedAt = thru;
    return r;
  });
  const left = total - thru;
  const lead = Math.abs(up);
  let status;
  if (thru === 0) status = 'Not started';
  else if (decidedAt != null) status = left === 0 ? `${lead} UP` : `${lead} & ${left}`;
  else if (left === 0) status = up === 0 ? 'Halved' : `${lead} UP`;
  else if (up === 0) status = 'All square';
  else if (lead === left) status = `Dormie ${lead}`;
  else status = `${lead} UP`;
  return { roundId: round.id, a, b, up, thru, left, holes, status, leader: up > 0 ? 'a' : up < 0 ? 'b' : null, over: decidedAt != null || (left === 0 && thru > 0) };
}

function skinsResult(round) {
  const sides = sidesOf(round);
  const won = new Map(sides.map((s) => [s.id, []]));
  let carry = 0;
  const n = sides[0]?.holes.length || 0;
  for (let k = 0; k < n; k++) {
    const nets = sides.map((s) => s.holes[k].net);
    if (nets.some((x) => x == null)) break;
    carry += 1;
    const best = Math.min(...nets);
    const winners = sides.filter((s, i) => nets[i] === best);
    if (winners.length === 1) {
      won.get(winners[0].id).push({ hole: sides[0].holes[k].hole + 1, value: carry });
      carry = 0;
    }
  }
  const rows = sides.map((s) => ({ ...s, wins: won.get(s.id), skins: won.get(s.id).reduce((t, w) => t + w.value, 0) }));
  return { roundId: round.id, carry, rows: rows.sort((a, b) => b.skins - a.skins) };
}

/**
 * Leaderboard for one or more rounds that share a format.
 * view: 'net' | 'gross' (stroke formats only).
 */
export function leaderboard(formatId, rounds, view = 'net') {
  const format = formatById(formatId);
  if (format.kind === 'match') return { kind: 'match', format, matches: rounds.map(matchResult).filter(Boolean) };
  if (format.kind === 'skins') return { kind: 'skins', format, games: rounds.map(skinsResult) };
  const rows = rounds.flatMap((r) => sidesOf(r).map((s) => ({ ...s, final: r.status === 'final', total: s.holes.length })));
  if (format.kind === 'strokes') {
    const key = view === 'gross' ? 'toParGross' : 'toParNet';
    rows.forEach((r) => { r.score = r.thru ? fmtToPar(r[key]) : '–'; r.detail = r.thru ? (view === 'gross' ? r.gross : r.net) : ''; r.under = r[key] < 0; });
    return { kind: 'strokes', format, rows: rank(rows, key) };
  }
  rows.forEach((r) => {
    r.score = r.thru ? (format.kind === 'parbogey' ? fmtToPar(r.points) : `${r.points}`) : '–';
    r.detail = r.thru ? (format.kind === 'parbogey' ? 'vs par' : 'pts') : '';
    r.under = format.kind === 'parbogey' ? r.points > 0 : false;
  });
  return { kind: format.kind, format, rows: rank(rows, 'points', true) };
}

// ---------- round documents ----------
import { adjustedGross, scoreDifferential } from './whs.js';

/** Create a round document (the thing a group scores on). */
export function makeRound({ id, course, tee, formatId, holes = 'all', players, teamSize, eventId = null, date = Date.now(), createdBy = null }) {
  const format = formatById(formatId);
  const cards = buildCards(format, players, tee, course.pars, holes, teamSize);
  return {
    id, eventId, courseId: course.id, courseName: course.name, teeName: tee.name, rating: tee.rating, slope: tee.slope,
    pars: course.pars, si: course.si, holes, format: format.id, date, status: 'live', cards,
    scores: Object.fromEntries(cards.map((c) => [c.id, Array(18).fill(null)])),
    createdAt: date, createdBy,
  };
}

export const roundComplete = (round) => {
  const idx = holeIndexes(round.holes);
  return round.cards.every((c) => idx.every((h) => round.scores?.[c.id]?.[h] != null));
};

/** Handicap score records produced by a finished round (individual formats only). */
export function recordsForRound(round) {
  const format = formatById(round.format);
  if (!format.posts) return [];
  const idx = holeIndexes(round.holes);
  const nine = idx.length === 9;
  const pars = idx.map((i) => round.pars[i]);
  const si = idx.map((i) => round.si[i]);
  const rating = nine ? round.rating / 2 : round.rating;
  return round.cards.flatMap((card) => {
    const scores = idx.map((h) => round.scores?.[card.id]?.[h]);
    if (scores.some((s) => s == null)) return [];
    const ags = adjustedGross(scores, pars, allocateStrokes(card.ch || 0, si), card.index != null);
    return [{
      id: `${round.id}${card.id}`, playerId: card.playerIds[0], date: round.date, courseName: round.courseName, teeName: round.teeName,
      rating, slope: round.slope, par: pars.reduce((a, b) => a + b, 0), holes: idx.length,
      gross: scores.reduce((a, b) => a + b, 0), ags,
      differential: scoreDifferential({ ags, rating, slope: round.slope, nine, index: card.index }),
      roundId: round.id, format: format.name, createdAt: round.date,
    }];
  });
}
