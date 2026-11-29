// App actions: everything that reads or writes shared data on behalf of a screen.
import { state, db, byId, uid, clientId, prefs } from './store.js';
import { handicapHistory } from './whs.js';
import { resultName, CELEBRATED, recordsForRound, holeIndexes, makeRound } from './formats.js';
import { simulateHole } from './seed.js';

let cacheKey = null;
let cache = new Map();
export function historyOf(playerId) {
  if (cacheKey !== state.scores) { cacheKey = state.scores; cache = new Map(); }
  if (!cache.has(playerId)) cache.set(playerId, handicapHistory(state.scores.filter((s) => s.playerId === playerId)));
  return cache.get(playerId);
}
/** Handicap Index: calculated once three scores exist, otherwise the index entered for the player. */
export function indexOf(playerId) {
  const h = historyOf(playerId);
  return h.index ?? byId('players', playerId)?.startIndex ?? null;
}
export const me = () => byId('players', prefs.get('me')) || null;
export const sortedPlayers = () => [...state.players].sort((a, b) => a.name.localeCompare(b.name));

export function startRound({ courseId, teeId, formatId, holes, playerIds, teamSize, eventId }) {
  const course = byId('courses', courseId);
  const tee = course.tees.find((t) => t.id === teeId) || course.tees[0];
  const players = playerIds.map((id) => ({ id, name: byId('players', id).name, index: indexOf(id) }));
  const round = makeRound({ id: uid(), course, tee, formatId, holes, players, teamSize, eventId: eventId || null, createdBy: clientId });
  db.set('rounds', round.id, round);
  const event = eventId && byId('events', eventId);
  if (event && event.status === 'upcoming') db.update('events', event.id, { status: 'live' });
  return round;
}

/** Save one hole score. Returns the result name when it deserves a celebration. */
export function setScore(round, cardId, hole, value, by = clientId) {
  const prev = round.scores?.[cardId]?.[hole] ?? null;
  if (prev === value) return null;
  const next = [...(round.scores?.[cardId] || Array(18).fill(null))];
  next[hole] = value;
  db.update('rounds', round.id, { [`scores.${cardId}`]: next, updatedAt: Date.now() });
  const par = round.pars[hole];
  const type = resultName(value, par);
  const feedId = `${round.id}${cardId}h${hole}`;
  if (CELEBRATED.includes(type)) {
    const card = round.cards.find((c) => c.id === cardId);
    db.set('feed', feedId, { type, name: card.name, cardId, hole: hole + 1, par, score: value, roundId: round.id, eventId: round.eventId || null, where: round.courseName, ts: Date.now(), by });
    return type;
  }
  if (CELEBRATED.includes(resultName(prev, par))) db.remove('feed', feedId);
  return null;
}

/** Close a round and post eligible scores to each player's handicap record. */
export function finishRound(round) {
  db.update('rounds', round.id, { status: 'final', endedAt: Date.now() });
  const records = recordsForRound(round);
  records.forEach((r) => db.set('scores', r.id, r));
  return records;
}

export function deleteRound(round) {
  state.scores.filter((s) => s.roundId === round.id).forEach((s) => db.remove('scores', s.id));
  state.feed.filter((f) => f.roundId === round.id).forEach((f) => db.remove('feed', f.id));
  db.remove('rounds', round.id);
}

/** A board is an event (all of its groups) or a single casual round. */
export function boardOf(id) {
  const event = byId('events', id);
  if (event) {
    const rounds = state.rounds.filter((r) => r.eventId === id).sort((a, b) => a.date - b.date);
    const course = byId('courses', event.courseId);
    return { id, event, name: event.name, format: event.format, rounds, where: course?.name || '', date: event.date, live: event.status === 'live' };
  }
  const round = byId('rounds', id);
  if (!round) return null;
  return { id, round, name: round.cards.length === 1 ? round.cards[0].name : `${round.cards.length}-ball at ${round.courseName}`, format: round.format, rounds: [round], where: round.courseName, date: round.date, live: round.status === 'live' };
}
export function boards() {
  const events = state.events.filter((e) => e.status !== 'upcoming').map((e) => boardOf(e.id));
  const casual = state.rounds.filter((r) => !r.eventId).map((r) => boardOf(r.id));
  return [...events, ...casual].sort((a, b) => Number(b.live) - Number(a.live) || b.date - a.date);
}

// ---------- demo: simulated play so the live board has something to show ----------
let sim = null;
export const simRunning = () => sim != null;
export function stopSim() { clearInterval(sim); sim = null; }
export function startSim(boardId) {
  stopSim();
  const tick = () => {
    const board = boardOf(boardId);
    const open = (board?.rounds || []).filter((r) => r.status === 'live').flatMap((r) =>
      r.cards.map((c) => ({ r, c, h: holeIndexes(r.holes).find((h) => r.scores?.[c.id]?.[h] == null) })).filter((x) => x.h != null));
    if (!open.length) return stopSim();
    const pick = open.sort((a, b) => holeIndexes(a.r.holes).indexOf(a.h) - holeIndexes(b.r.holes).indexOf(b.h))[Math.floor(Math.random() * Math.min(4, open.length))];
    const par = pick.r.pars[pick.h];
    const lucky = Math.random();
    const score = lucky < 0.02 && par === 3 ? 1 : lucky < 0.06 && par === 5 ? 3 : lucky < 0.3 ? par - 1 : simulateHole(Math.random, par, pick.c.ch ?? 12);
    setScore(pick.r, pick.c.id, pick.h, score, 'sim');
  };
  sim = setInterval(tick, 2600);
  tick();
}
