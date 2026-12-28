/* ============================================================================
 * FSRS-6 (Free Spaced Repetition Scheduler v6 — 21-Parameter DSR Engine)
 * Used across JLPT N5, N4, N3, N2, N1 & BJT • Lâm Đặng Ecosystem
 * - Full FSRS-6 math: Difficulty (D), Stability (S), Retrievability (R),
 *   trainable power-law decay (w[20]), same-day short-term stability (w[17..19]),
 *   and configurable Desired Retention (default 0.90; 0.85–0.95).
 * - Seamless lossless migration from legacy SM-2 records ({reps, intervalDays, ease}).
 * ============================================================================ */
(function (global) {
  'use strict';

  // Official FSRS-6 default 21 weights (Anki FSRS-6)
  const W = [
    0.212,  // w0: initial stability for Again (1)
    1.2931, // w1: initial stability for Hard (2)
    2.3065, // w2: initial stability for Good (3)
    8.2956, // w3: initial stability for Easy (4)
    6.4133, // w4: initial difficulty base
    0.8334, // w5: initial difficulty slope
    3.0194, // w6: difficulty update delta
    0.001,  // w7: mean reversion weight
    1.8722, // w8: recall stability factor
    0.1666, // w9: recall stability power
    0.796,  // w10: recall retrievability factor
    1.4835, // w11: forget stability factor
    0.0614, // w12: forget difficulty power
    0.2629, // w13: forget stability power
    1.6483, // w14: forget retrievability factor
    0.6014, // w15: Hard penalty
    1.8729, // w16: Easy bonus
    0.5425, // w17: short-term (same-day) stability scale
    0.0912, // w18: short-term stability offset
    0.0658, // w19: short-term stability power
    0.1542  // w20: power-law forgetting curve decay
  ];

  const DECAY = -W[20];
  const FACTOR = Math.pow(0.9, 1 / DECAY) - 1;
  const MAX_INTERVAL = 365;
  const DEFAULT_RETENTION = 0.9;

  function clamp(v, min, max) {
    return Math.min(max, Math.max(min, v));
  }

  function formatDateStr(dateObj) {
    const d = dateObj instanceof Date ? dateObj : new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function getTodayStr() {
    return formatDateStr(new Date());
  }

  function addDaysStr(baseDateStr, days) {
    const parts = String(baseDateStr || getTodayStr()).split('-').map((n) => parseInt(n, 10));
    const d = (parts.length === 3 && !parts.some(isNaN))
      ? new Date(parts[0], parts[1] - 1, parts[2])
      : new Date();
    d.setDate(d.getDate() + Math.max(0, Math.round(Number(days) || 0)));
    return formatDateStr(d);
  }

  function diffDays(fromDateStr, toDateStr) {
    if (!fromDateStr || !toDateStr) return 0;
    const p1 = String(fromDateStr).split('-').map((n) => parseInt(n, 10));
    const p2 = String(toDateStr).split('-').map((n) => parseInt(n, 10));
    if (p1.length !== 3 || p2.length !== 3 || p1.some(isNaN) || p2.some(isNaN)) return 0;
    const t1 = new Date(p1[0], p1[1] - 1, p1[2]).getTime();
    const t2 = new Date(p2[0], p2[1] - 1, p2[2]).getTime();
    return Math.max(0, Math.round((t2 - t1) / 86400000));
  }

  function initStability(rating) {
    return Math.max(0.1, W[clamp(rating, 1, 4) - 1]);
  }

  function initDifficulty(rating) {
    const g = clamp(rating, 1, 4);
    return clamp(W[4] - Math.exp(W[5] * (g - 1)) + 1, 1, 10);
  }

  function retrievability(elapsedDays, stability) {
    const s = Math.max(0.1, Number(stability) || 0.1);
    const t = Math.max(0, Number(elapsedDays) || 0);
    return Math.pow(1 + (FACTOR * t) / s, DECAY);
  }

  function nextInterval(stability, desiredRetention) {
    const r = clamp(Number(desiredRetention) || DEFAULT_RETENTION, 0.75, 0.97);
    const s = Math.max(0.1, Number(stability) || 0.1);
    const ivl = (s / FACTOR) * (Math.pow(r, 1 / DECAY) - 1);
    return clamp(Math.round(ivl), 1, MAX_INTERVAL);
  }

  function nextDifficulty(d, rating) {
    const g = clamp(rating, 1, 4);
    const deltaD = -W[6] * (g - 3);
    const dNext = d + (deltaD * (10 - d)) / 9; // FSRS-6 linear damping
    const d0Easy = initDifficulty(4);
    return clamp(W[7] * d0Easy + (1 - W[7]) * dNext, 1, 10);
  }

  function shortTermStability(s, rating) {
    const g = clamp(rating, 1, 4);
    const nextS = s * Math.exp(W[17] * (g - 3 + W[18])) * Math.pow(Math.max(0.1, s), -W[19]);
    return Math.max(0.1, nextS);
  }

  function nextRecallStability(d, s, r, rating) {
    const hardPenalty = rating === 2 ? W[15] : 1;
    const easyBonus = rating === 4 ? W[16] : 1;
    const inc =
      Math.exp(W[8]) *
      (11 - d) *
      Math.pow(Math.max(0.1, s), -W[9]) *
      (Math.exp(W[10] * (1 - r)) - 1) *
      hardPenalty *
      easyBonus;
    return Math.max(0.1, s * (inc + 1));
  }

  function nextForgetStability(d, s, r) {
    const nextS =
      W[11] *
      Math.pow(clamp(d, 1, 10), -W[12]) *
      (Math.pow(Math.max(0.1, s) + 1, W[13]) - 1) *
      Math.exp(W[14] * (1 - r));
    return Math.max(0.1, Math.min(nextS, s));
  }

  function mapQualityToRating(quality) {
    const q = Number(quality);
    if (isNaN(q)) return 3;
    // Supports legacy SM-2 quality (0..5): <=2 -> Again(1), 3 -> Hard(2), 4 -> Good(3), 5 -> Easy(4)
    if (q <= 2) return 1;
    if (q === 3) return 2;
    if (q === 4) return 3;
    return 4;
  }

  function difficultyToCompatEase(d) {
    return Number(clamp(3.0 - ((clamp(d, 1, 10) - 1) / 9) * 1.6, 1.3, 3.0).toFixed(2));
  }

  /**
   * Losslessly migrates a legacy SM-2 record into FSRS-6 format while preserving
   * reps, intervalDays, dueDate, and mastered status.
   */
  function migrateRecord(rec) {
    if (!rec || typeof rec !== 'object') return null;
    if (rec.fsrsVersion === 6 && typeof rec.s === 'number' && typeof rec.d === 'number') {
      return rec;
    }
    const reps = Math.max(0, Number(rec.reps) || 0);
    const ivl = Math.max(0, Number(rec.intervalDays) || 0);
    const ease = clamp(Number(rec.ease) || 2.5, 1.3, 3.0);
    const lapses = Math.max(0, Number(rec.lapses) || 0);
    // Approximate FSRS-6 Stability from existing interval & Difficulty inversely from SM-2 ease
    const s = Number(Math.max(0.5, ivl > 0 ? ivl : (reps > 0 ? 1.5 : 0.5)).toFixed(2));
    const d = Number(clamp(10 - ((ease - 1.3) / (2.8 - 1.3)) * 7, 1.5, 9.5).toFixed(2));
    const state = reps >= 2 && ivl >= 3 ? 'review' : (reps > 0 ? 'learning' : 'new');
    return {
      ...rec,
      fsrsVersion: 6,
      s,
      d,
      state,
      reps,
      lapses,
      intervalDays: ivl,
      ease: Number(ease.toFixed(2)),
      dueDate: rec.dueDate || getTodayStr(),
      lastReviewed: rec.lastReviewed || getTodayStr()
    };
  }

  /**
   * Reviews a card with FSRS-6 rating (1=Again, 2=Hard, 3=Good, 4=Easy).
   * Options: { desiredRetention, todayStr, isQuizOutcome }
   */
  function reviewCard(prevRec, rating1to4, options) {
    const opts = options || {};
    const rating = clamp(Math.round(Number(rating1to4) || 3), 1, 4);
    const retention = clamp(Number(opts.desiredRetention) || DEFAULT_RETENTION, 0.75, 0.97);
    const today = opts.todayStr || getTodayStr();
    const migrated = migrateRecord(prevRec);

    let s, d, reps, lapses, state, rNow;

    if (!migrated || (migrated.reps === 0 && (migrated.intervalDays || 0) === 0 && migrated.state === 'new' && !migrated.lapses)) {
      // First review of a brand-new card
      s = initStability(rating);
      d = initDifficulty(rating);
      if (rating === 1) {
        reps = 0;
        lapses = 1;
        state = 'relearning';
      } else {
        reps = opts.isQuizOutcome && rating >= 3 ? 2 : 1;
        lapses = 0;
        state = reps >= 2 ? 'review' : 'learning';
      }
      rNow = 1;
    } else {
      const elapsed = diffDays(migrated.lastReviewed, today);
      const prevS = Math.max(0.1, Number(migrated.s) || 1);
      const prevD = clamp(Number(migrated.d) || 5, 1, 10);
      rNow = retrievability(elapsed, prevS);
      d = nextDifficulty(prevD, rating);

      if (elapsed < 1) {
        // FSRS-6 Same-day / short-term stability update
        s = shortTermStability(prevS, rating);
      } else if (rating === 1) {
        s = nextForgetStability(prevD, prevS, rNow);
      } else {
        s = nextRecallStability(prevD, prevS, rNow, rating);
      }

      if (rating === 1) {
        reps = 0;
        lapses = (migrated.lapses || 0) + 1;
        state = 'relearning';
      } else {
        reps = (migrated.reps || 0) + 1;
        if (opts.isQuizOutcome && rating >= 3 && reps < 2) reps = 2;
        lapses = migrated.lapses || 0;
        state = 'review';
      }
    }

    let intervalDays;
    if (rating === 1) {
      intervalDays = 1;
    } else {
      intervalDays = nextInterval(s, retention);
      // For quiz direct-mastery (correct answer), guarantee >= 3 days so card graduates out of active quiz pool
      if (opts.isQuizOutcome && rating >= 3 && intervalDays < 3) {
        intervalDays = Math.max(3, Math.round(s) || 3);
      }
    }

    const dueDate = rating === 1 ? today : addDaysStr(today, intervalDays);

    return {
      fsrsVersion: 6,
      s: Number(s.toFixed(2)),
      d: Number(d.toFixed(2)),
      r: Number(rNow.toFixed(3)),
      state,
      reps,
      lapses,
      intervalDays,
      ease: difficultyToCompatEase(d),
      dueDate,
      lastReviewed: today
    };
  }

  function createMasteredRecord(desiredRetention, todayStr) {
    const today = todayStr || getTodayStr();
    const s = 8.3;
    const d = 4.2;
    const ivl = Math.max(7, nextInterval(s, desiredRetention || DEFAULT_RETENTION));
    return {
      fsrsVersion: 6,
      s,
      d,
      r: 1,
      state: 'review',
      reps: 3,
      lapses: 0,
      intervalDays: ivl,
      ease: difficultyToCompatEase(d),
      dueDate: addDaysStr(today, ivl),
      lastReviewed: today
    };
  }

  function getRetrievability(rec, todayStr) {
    const m = migrateRecord(rec);
    if (!m) return 0;
    const elapsed = diffDays(m.lastReviewed, todayStr || getTodayStr());
    return retrievability(elapsed, m.s);
  }

  function previewIntervals(prevRec, desiredRetention, todayStr) {
    const out = {};
    [1, 2, 3, 4].forEach((g) => {
      const res = reviewCard(prevRec, g, { desiredRetention, todayStr });
      out[g] = g === 1 ? 'Hôm nay' : `${res.intervalDays} ngày`;
    });
    return out;
  }

  function migrateStoreSrs(srsObj) {
    if (!srsObj || typeof srsObj !== 'object') return 0;
    let upgraded = 0;
    Object.keys(srsObj).forEach((k) => {
      const rec = srsObj[k];
      if (rec && rec.fsrsVersion !== 6) {
        srsObj[k] = migrateRecord(rec);
        upgraded++;
      }
    });
    return upgraded;
  }

  global.FSRS6 = {
    VERSION: 6,
    WEIGHTS: W,
    DEFAULT_RETENTION,
    mapQualityToRating,
    migrateRecord,
    migrateStoreSrs,
    reviewCard,
    createMasteredRecord,
    getRetrievability,
    previewIntervals,
    nextInterval
  };
})(typeof window !== 'undefined' ? window : this);
