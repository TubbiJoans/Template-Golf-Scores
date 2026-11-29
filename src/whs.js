// World Handicap System calculations. Pure functions, no I/O.

export const MAX_INDEX = 54.0;
const DAY = 86400000;

/** Round to one decimal, .5 rounding toward +infinity (WHS convention). */
export const round1 = (x) => Math.round((x + 1e-9) * 10) / 10;

/** Course Handicap = HI x (Slope / 113) + (Course Rating - Par), rounded. */
export function courseHandicap(index, slope, rating, par, nine = false) {
  if (index == null) return null;
  const hi = nine ? index / 2 : index;
  return Math.round(hi * (slope / 113) + (rating - par) + 1e-9);
}

/** Playing Handicap = Course Handicap x handicap allowance, rounded. */
export const playingHandicap = (ch, allowance = 1) =>
  ch == null ? 0 : Math.round(ch * allowance + 1e-9);

/**
 * Spread a handicap over the holes being played using their stroke indexes.
 * Works for 18 or 9 holes, handicaps above the hole count, and plus handicaps
 * (negative values give strokes back starting at the easiest hole).
 */
export function allocateStrokes(handicap, strokeIndexes) {
  const n = strokeIndexes.length;
  const order = strokeIndexes
    .map((si, i) => ({ si, i }))
    .sort((a, b) => a.si - b.si)
    .map((x) => x.i);
  const rank = new Array(n);
  order.forEach((holeIdx, r) => (rank[holeIdx] = r + 1)); // 1 = hardest
  const h = Math.abs(handicap || 0);
  const base = Math.floor(h / n);
  const rem = h % n;
  return rank.map((r) => {
    if (handicap >= 0) return base + (r <= rem ? 1 : 0);
    return 0 - (base + (r > n - rem ? 1 : 0));
  });
}

/**
 * Adjusted Gross Score: each hole capped at net double bogey
 * (par + 2 + strokes received). Without an established index the cap is par + 5.
 */
export function adjustedGross(scores, pars, strokes, hasIndex = true) {
  return scores.reduce((sum, s, i) => {
    const cap = hasIndex ? pars[i] + 2 + (strokes[i] || 0) : pars[i] + 5;
    return sum + Math.min(s, cap);
  }, 0);
}

/**
 * Score Differential = (113 / Slope) x (AGS - Course Rating - PCC).
 * A 9-hole score is scaled to 18 by adding an expected 9-hole differential
 * derived from the player's index (approximation of the 2024 WHS method).
 */
export function scoreDifferential({ ags, rating, slope, pcc = 0, nine = false, index = null }) {
  const d = (113 / slope) * (ags - rating - pcc);
  if (!nine) return round1(d);
  const expected = index == null ? d : 0.52 * index + 1.2;
  return round1(d + expected);
}

/** How many of the most recent differentials count, and the adjustment applied. */
export function tableFor(n) {
  if (n < 3) return null;
  const count = n <= 5 ? 1 : n <= 8 ? 2 : n <= 11 ? 3 : n <= 14 ? 4 : n <= 16 ? 5 : n <= 18 ? 6 : n === 19 ? 7 : 8;
  const adjustment = n === 3 ? -2 : n === 4 || n === 6 ? -1 : 0;
  return { count, adjustment };
}

function indexFrom(window) {
  const t = tableFor(window.length);
  if (!t) return null;
  const sorted = [...window].sort((a, b) => a.value - b.value);
  const used = sorted.slice(0, t.count);
  const avg = used.reduce((s, x) => s + x.value, 0) / t.count;
  return { value: avg + t.adjustment, used: used.map((x) => x.id) };
}

/**
 * Walk a player's score records chronologically and produce the full
 * Handicap Index history, including:
 *  - best 8 of last 20 (with the sliding table for fewer than 20 scores)
 *  - exceptional score reduction (-1 at 7.0+, -2 at 10.0+ better than index)
 *  - soft cap (50% above low index + 3.0) and hard cap (low index + 5.0)
 * records: [{ id, date (ms), differential }]
 */
export function handicapHistory(records) {
  const recs = [...records].sort((a, b) => a.date - b.date || (a.createdAt || 0) - (b.createdAt || 0));
  const esr = new Map();
  const timeline = [];
  let index = null;
  let last = null;

  recs.forEach((r, i) => {
    const from = Math.max(0, i - 19);
    if (index != null) {
      const gap = index - r.differential;
      const cut = gap >= 10 ? 2 : gap >= 7 ? 1 : 0;
      if (cut) for (const x of recs.slice(from, i + 1)) esr.set(x.id, (esr.get(x.id) || 0) - cut);
    }
    const window = recs.slice(from, i + 1).map((x) => ({ id: x.id, value: x.differential + (esr.get(x.id) || 0) }));
    const res = indexFrom(window);
    let value = res ? res.value : null;
    let cap = null;
    let low = null;
    if (value != null) {
      const lows = timeline.filter((t) => t.count >= 20 && t.index != null && t.date >= r.date - 365 * DAY).map((t) => t.index);
      if (lows.length) {
        low = Math.min(...lows);
        if (value > low + 3) { value = low + 3 + (value - low - 3) * 0.5; cap = 'soft'; }
        if (value > low + 5) { value = low + 5; cap = 'hard'; }
      }
      value = Math.min(MAX_INDEX, round1(value));
    }
    index = value;
    last = { id: r.id, date: r.date, index, count: i + 1, cap, low, used: res ? res.used : [], windowIds: window.map((w) => w.id) };
    timeline.push(last);
  });

  const lowIndex = timeline.filter((t) => t.count >= 20 && t.index != null && t.date >= Date.now() - 365 * DAY).map((t) => t.index);
  return {
    index,
    lowIndex: lowIndex.length ? Math.min(...lowIndex) : index,
    cap: last ? last.cap : null,
    counting: new Set(last ? last.used : []),
    window: new Set(last ? last.windowIds : []),
    adjustments: esr,
    timeline,
    needed: Math.max(0, 3 - recs.length),
  };
}

export const formatIndex = (v) => (v == null ? '—' : v < 0 ? `+${Math.abs(v).toFixed(1)}` : v.toFixed(1));
