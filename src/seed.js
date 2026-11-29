// Sample data so the template opens in a realistic working state.
import { handicapHistory } from './whs.js';
import { makeRound, recordsForRound, resultName, CELEBRATED, holeIndexes } from './formats.js';

const DAY = 86400000;
function rng(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const COURSES = [
  { id: 'silverleaf', name: 'Silverleaf Country Club', location: 'Parkland · 18 holes',
    pars: [4, 5, 3, 4, 4, 3, 5, 4, 4, 4, 3, 5, 4, 4, 3, 4, 5, 4],
    si: [7, 11, 15, 1, 9, 17, 5, 3, 13, 8, 16, 4, 2, 12, 18, 10, 14, 6],
    tees: [
      { id: 'black', name: 'Championship', color: '#1d1d1f', rating: 73.4, slope: 139 },
      { id: 'white', name: 'Club', color: '#f2f2ee', rating: 71.2, slope: 131 },
      { id: 'red', name: 'Forward', color: '#c0392b', rating: 68.9, slope: 122 },
    ] },
  { id: 'kingfisher', name: 'Kingfisher Bay Links', location: 'Links · 18 holes',
    pars: [4, 4, 3, 5, 4, 4, 3, 4, 5, 4, 3, 4, 5, 4, 4, 3, 4, 5],
    si: [9, 3, 17, 7, 1, 11, 15, 5, 13, 4, 18, 8, 12, 2, 10, 16, 6, 14],
    tees: [
      { id: 'blue', name: 'Tournament', color: '#1f4e8c', rating: 72.6, slope: 134 },
      { id: 'yellow', name: 'Members', color: '#e2b93b', rating: 70.3, slope: 126 },
    ] },
];

const PLAYERS = [
  ['p1', 'James Whitfield', 6.5, 22], ['p2', 'Thabo Mokoena', 11.8, 20], ['p3', 'Elena Marais', 15.2, 16],
  ['p4', 'Daniel Okafor', 3.1, 24], ['p5', 'Sophie Laurent', 19.4, 12], ['p6', 'Ravi Naidoo', 24.6, 9],
  ['p7', 'Marcus Bell', 9.3, 18], ['p8', 'Grace Chen', 28.9, 5],
];

/** Play holes for a card with a plausible score distribution for the handicap. */
export function simulateHole(rand, par, ch) {
  const skill = Math.max(-2, Math.min(36, ch ?? 18)) / 18; // expected strokes over par per hole
  const r = rand();
  const pBirdie = Math.max(0.03, 0.2 - skill * 0.1);
  const pPar = Math.max(0.12, 0.52 - skill * 0.22);
  if (r < 0.004 && par === 3) return 1;
  if (r < 0.012 && par === 5) return par - 2;
  if (r < pBirdie) return par - 1;
  if (r < pBirdie + pPar) return par;
  const rest = (r - pBirdie - pPar) / (1 - pBirdie - pPar);
  return par + (rest < 0.62 - skill * 0.12 ? 1 : rest < 0.9 - skill * 0.05 ? 2 : 3);
}

export function seedData() {
  const rand = rng(20261129);
  const now = Date.now();
  const today = new Date(); today.setHours(8, 30, 0, 0);
  const scores = [];
  const players = PLAYERS.map(([id, name]) => ({ id, name, createdAt: now }));

  // handicap history
  for (const [id, , ability, count] of PLAYERS) {
    for (let k = 0; k < count; k++) {
      const course = COURSES[rand() < 0.65 ? 0 : 1];
      const tee = course.tees[1];
      const par = course.pars.reduce((a, b) => a + b, 0);
      const diff = Math.round((ability + 3 + (rand() + rand() + rand() - 1.5) * 5.5 - k * 0.02) * 10) / 10;
      const ags = Math.round((diff * tee.slope) / 113 + tee.rating);
      scores.push({
        id: `s${id}${k}`, playerId: id, date: now - (count - k) * (300 / count) * DAY - rand() * DAY, courseName: course.name, teeName: tee.name,
        rating: tee.rating, slope: tee.slope, par, holes: 18, gross: ags + (rand() < 0.3 ? 1 : 0), ags,
        differential: Math.round(((113 / tee.slope) * (ags - tee.rating)) * 10) / 10, roundId: null, format: 'Stroke Play', createdAt: now,
      });
    }
  }
  const indexOf = (id) => handicapHistory(scores.filter((s) => s.playerId === id)).index;
  const field = (ids) => ids.map((id) => ({ id, name: players.find((p) => p.id === id).name, index: indexOf(id) }));
  const play = (round, thruByCard) => {
    const idx = holeIndexes(round.holes);
    round.cards.forEach((c, n) => {
      const thru = Array.isArray(thruByCard) ? thruByCard[n] : thruByCard;
      idx.slice(0, thru).forEach((h) => { round.scores[c.id][h] = simulateHole(rand, round.pars[h], c.ch); });
    });
    return round;
  };

  // a finished medal three weeks ago
  const medalDate = now - 21 * DAY;
  const medal = play(makeRound({ id: 'rmedal1', course: COURSES[1], tee: COURSES[1].tees[1], formatId: 'stroke', players: field(['p1', 'p2', 'p4', 'p7']), eventId: 'emedal', date: medalDate }), 18);
  medal.status = 'final';
  scores.push(...recordsForRound(medal));

  // a casual match last week
  const match = play(makeRound({ id: 'rmatch1', course: COURSES[0], tee: COURSES[0].tees[1], formatId: 'match', players: field(['p1', 'p7']), date: now - 6 * DAY }), 18);
  match.status = 'final';

  // today's live event, two groups out on the course
  const g1 = play(makeRound({ id: 'rlive1', course: COURSES[0], tee: COURSES[0].tees[1], formatId: 'stableford', players: field(['p1', 'p2', 'p3', 'p4']), eventId: 'esat', date: today.getTime() }), [7, 7, 7, 6]);
  const g2 = play(makeRound({ id: 'rlive2', course: COURSES[0], tee: COURSES[0].tees[1], formatId: 'stableford', players: field(['p5', 'p6', 'p7', 'p8']), eventId: 'esat', date: today.getTime() + 10 * 60000 }), [5, 5, 4, 4]);

  const feed = [];
  for (const round of [g1, g2]) {
    for (const c of round.cards) {
      round.scores[c.id].forEach((s, h) => {
        const type = resultName(s, round.pars[h]);
        if (CELEBRATED.includes(type)) {
          feed.push({ id: `${round.id}${c.id}h${h}`, type, name: c.name, hole: h + 1, par: round.pars[h], score: s, roundId: round.id, eventId: round.eventId, where: round.courseName, ts: now - (18 - h) * 9 * 60000, by: 'seed' });
        }
      });
    }
  }

  const events = [
    { id: 'esat', name: 'Saturday Stableford', date: today.getTime(), courseId: 'silverleaf', teeId: 'white', format: 'stableford', holes: 'all', playerIds: PLAYERS.map((p) => p[0]), status: 'live', createdAt: now },
    { id: 'echamp', name: 'Club Championship', date: now + 13 * DAY, courseId: 'kingfisher', teeId: 'blue', format: 'stroke', holes: 'all', playerIds: ['p1', 'p2', 'p3', 'p4', 'p7'], status: 'upcoming', createdAt: now },
    { id: 'emedal', name: 'November Medal', date: medalDate, courseId: 'kingfisher', teeId: 'yellow', format: 'stroke', holes: 'all', playerIds: ['p1', 'p2', 'p4', 'p7'], status: 'final', createdAt: medalDate },
  ];

  return { players, courses: COURSES.map((c) => ({ ...c, createdAt: now })), events, rounds: [medal, match, g1, g2], scores, feed };
}
