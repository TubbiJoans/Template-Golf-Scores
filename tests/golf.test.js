import test from 'node:test';
import assert from 'node:assert/strict';
import { courseHandicap, allocateStrokes, adjustedGross, scoreDifferential, handicapHistory, tableFor } from '../src/whs.js';
import { makeRound, leaderboard, recordsForRound, resultName, formatById, buildCards } from '../src/formats.js';

const course = { id: 'c', name: 'Test', pars: [4, 5, 3, 4, 4, 3, 5, 4, 4, 4, 3, 5, 4, 4, 3, 4, 5, 4], si: [7, 11, 15, 1, 9, 17, 5, 3, 13, 8, 16, 4, 2, 12, 18, 10, 14, 6] };
const tee = { id: 't', name: 'Club', rating: 71.2, slope: 131 };
const recs = (diffs) => diffs.map((d, i) => ({ id: `r${i}`, date: Date.now() - (diffs.length - i) * 86400000, differential: d }));

test('course handicap and stroke allocation', () => {
  assert.equal(courseHandicap(10.0, 131, 71.2, 72), 11);
  assert.equal(courseHandicap(-2.0, 113, 72, 72), -2);
  const s = allocateStrokes(20, course.si);
  assert.equal(s.reduce((a, b) => a + b, 0), 20);
  assert.equal(s[3], 2); // stroke index 1 gets two
  assert.equal(s[14], 1); // stroke index 18 gets one
  const plus = allocateStrokes(-2, course.si);
  assert.deepEqual([plus[14], plus[5], plus[3]], [-1, -1, 0]); // given back on SI 18 and 17
});

test('net double bogey and differential', () => {
  assert.equal(adjustedGross([9, 5], [4, 4], [1, 0]), 7 + 5);
  assert.equal(scoreDifferential({ ags: 85, rating: 71.2, slope: 131 }), 11.9);
});

test('index table: fewer than 20 scores', () => {
  assert.equal(tableFor(2), null);
  assert.equal(handicapHistory(recs([15, 12, 18])).index, 10.0); // lowest 1, minus 2.0
  assert.equal(handicapHistory(recs([15, 12, 18, 14, 13, 11])).index, 10.5); // avg of lowest 2, minus 1.0
});

test('index: best 8 of last 20', () => {
  const diffs = Array.from({ length: 22 }, (_, i) => 10 + (i % 10));
  const h = handicapHistory(recs(diffs));
  const best8 = diffs.slice(-20).sort((a, b) => a - b).slice(0, 8);
  assert.equal(h.index, Math.round((best8.reduce((a, b) => a + b, 0) / 8) * 10) / 10);
  assert.equal(h.counting.size, 8);
});

test('exceptional score reduction and caps', () => {
  const base = Array(20).fill(15);
  const esr = handicapHistory(recs([...base, 7.5]));
  assert.equal(esr.adjustments.get('r20'), -1);
  const worse = handicapHistory(recs([...base, ...Array(20).fill(30)]));
  assert.equal(worse.index, 20.0); // hard cap: low index 15.0 + 5.0
  assert.equal(worse.cap, 'hard');
});

test('result names', () => {
  assert.deepEqual([resultName(1, 3), resultName(2, 5), resultName(3, 5), resultName(3, 4), resultName(4, 4)], ['ace', 'albatross', 'eagle', 'birdie', 'par']);
});

const players = [{ id: 'a', name: 'Ann A', index: 0 }, { id: 'b', name: 'Bob B', index: 18 }];
const fill = (round, fn) => { for (const c of round.cards) round.scores[c.id] = course.pars.map((p, h) => fn(c, p, h)); return round; };

test('stableford: level par off scratch is 36 points', () => {
  const r = fill(makeRound({ id: 'r', course, tee, formatId: 'stableford', players }), (c, p) => (c.id === 'a' ? p : p + 1));
  const rows = leaderboard('stableford', [r]).rows;
  const ann = rows.find((x) => x.name === 'Ann A');
  assert.equal(ann.points, 36 + ann.ph); // one extra point per stroke received
});

test('match play closes out early', () => {
  const r = fill(makeRound({ id: 'r', course, tee: { ...tee, slope: 113, rating: 72 }, formatId: 'match', players: [players[0], { ...players[0], id: 'c', name: 'Cy C' }] }), (c, p) => (c.id === 'a' ? p : p + 1));
  const m = leaderboard('match', [r]).matches[0];
  assert.equal(m.status, '10 & 8');
  assert.equal(m.leader, 'a');
});

test('skins carry over on ties', () => {
  const same = [players[0], { ...players[0], id: 'c', name: 'Cy C' }];
  const r = fill(makeRound({ id: 'r', course, tee, formatId: 'skins', players: same }), (c, p, h) => (h === 2 && c.id === 'a' ? p - 1 : p));
  const g = leaderboard('skins', [r]).games[0];
  assert.equal(g.rows[0].skins, 3);
  assert.equal(g.carry, 15);
});

test('team handicaps and better ball', () => {
  const four = [0, 10, 20, 30].map((index, i) => ({ id: `p${i}`, name: `P${i} X`, index }));
  const flat = { ...tee, slope: 113, rating: 72 };
  assert.equal(buildCards(formatById('scramble'), four, flat, course.pars, 'all', 4)[0].ph, Math.round(0 * 0.25 + 10 * 0.2 + 20 * 0.15 + 30 * 0.1));
  assert.equal(buildCards(formatById('foursomes'), four.slice(0, 2), flat, course.pars, 'all')[0].ph, 5);
  const r = fill(makeRound({ id: 'r', course, tee: flat, formatId: 'fourball', players: four }), (c, p) => (c.id === 'p0' ? p : p + 2));
  const rows = leaderboard('fourball', [r]).rows;
  assert.equal(rows.length, 2);
  assert.equal(rows.find((x) => x.cardIds.includes('p0')).toParNet <= 0, true);
});

test('finished stroke rounds post handicap records', () => {
  const r = fill(makeRound({ id: 'r', course, tee, formatId: 'stroke', players }), (c, p) => p + 1);
  const out = recordsForRound(r);
  assert.equal(out.length, 2);
  assert.equal(out[0].gross, 90);
  assert.equal(out[0].differential, scoreDifferential({ ags: out[0].ags, rating: 71.2, slope: 131 }));
  assert.equal(recordsForRound({ ...r, format: 'match' }).length, 0);
});
