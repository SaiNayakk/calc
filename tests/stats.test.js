const test = require('node:test');
const assert = require('node:assert/strict');
const stats = require('../lib/stats.js');

function closeTo(actual, expected, eps = 1e-6, msg) {
  assert.equal(typeof actual, 'number', msg || `expected number, got ${typeof actual}`);
  assert.ok(Number.isFinite(actual), msg || `expected finite number, got ${actual}`);
  assert.ok(
    Math.abs(actual - expected) <= eps,
    msg || `expected ${actual} to be within ${eps} of ${expected}`
  );
}

test('stats module registers on globalThis.FinanceKey.stats', () => {
  assert.equal(globalThis.FinanceKey.stats, stats);
});

test('oneVar computes textbook summary stats and matches frequency-weighted input', () => {
  const ungrouped = stats.oneVar([2, 4, 4, 4, 5, 5, 7, 9]);
  assert.equal(ungrouped.n, 8);
  closeTo(ungrouped.mean, 5, 1e-9);
  closeTo(ungrouped.sumX, 40, 1e-9);
  closeTo(ungrouped.sumX2, 232, 1e-9);
  closeTo(ungrouped.sigmaX, 2, 1e-9);
  closeTo(ungrouped.sx, Math.sqrt(32 / 7), 1e-9);

  const grouped = stats.oneVar([2, 4, 5, 7, 9], [1, 3, 2, 1, 1]);
  assert.equal(grouped.n, ungrouped.n);
  closeTo(grouped.mean, ungrouped.mean, 1e-9);
  closeTo(grouped.sumX, ungrouped.sumX, 1e-9);
  closeTo(grouped.sumX2, ungrouped.sumX2, 1e-9);
  closeTo(grouped.sigmaX, ungrouped.sigmaX, 1e-9);
  closeTo(grouped.sx, ungrouped.sx, 1e-9);

  const single = stats.oneVar([10]);
  assert.equal(single.n, 1);
  assert.equal(single.mean, 10);
  assert.equal(single.sigmaX, 0);
  assert.equal(single.sx, null);
});

test('oneVar returns { error } for invalid inputs', () => {
  assert.ok(stats.oneVar([]).error);
  assert.ok(stats.oneVar([1, 2], [1]).error);
  assert.ok(stats.oneVar([1, 2], [1, -1]).error);
  assert.ok(stats.oneVar([1, 2], [0, 0]).error);
  assert.ok(stats.oneVar([1, Number.NaN]).error);
});

test('twoVar computes sums, means, and sample/population standard deviations', () => {
  const pts = [
    { x: 1, y: 2 },
    { x: 2, y: 4 },
    { x: 3, y: 5 },
    { x: 4, y: 4 },
    { x: 5, y: 5 },
  ];
  const res = stats.twoVar(pts);
  assert.equal(res.n, 5);
  closeTo(res.meanX, 3, 1e-9);
  closeTo(res.meanY, 4, 1e-9);
  closeTo(res.sumX, 15, 1e-9);
  closeTo(res.sumY, 20, 1e-9);
  closeTo(res.sumX2, 55, 1e-9);
  closeTo(res.sumY2, 86, 1e-9);
  closeTo(res.sumXY, 66, 1e-9);
  closeTo(res.sigmaX, Math.sqrt(2), 1e-9);
  closeTo(res.sigmaY, Math.sqrt(1.2), 1e-9);
  closeTo(res.sx, Math.sqrt(2.5), 1e-9);
  closeTo(res.sy, Math.sqrt(1.5), 1e-9);

  assert.ok(stats.twoVar([]).error);
});

test('regress fits LIN, LN, EXP, PWR models and predicts X/Y accurately', () => {
  // Exact linear positive & negative
  const linPos = stats.regress(
    [{ x: 1, y: 5 }, { x: 2, y: 8 }, { x: 3, y: 11 }, { x: 4, y: 14 }],
    'LIN'
  );
  closeTo(linPos.a, 2, 1e-9);
  closeTo(linPos.b, 3, 1e-9);
  closeTo(linPos.r, 1, 1e-9);

  const linNeg = stats.regress(
    [{ x: 1, y: 8 }, { x: 2, y: 6 }, { x: 3, y: 4 }],
    'LIN'
  );
  closeTo(linNeg.a, 10, 1e-9);
  closeTo(linNeg.b, -2, 1e-9);
  closeTo(linNeg.r, -1, 1e-9);

  // Textbook noisy linear
  const noisy = stats.regress(
    [{ x: 1, y: 2 }, { x: 2, y: 4 }, { x: 3, y: 5 }, { x: 4, y: 4 }, { x: 5, y: 5 }],
    'LIN'
  );
  closeTo(noisy.a, 2.2, 1e-9);
  closeTo(noisy.b, 0.6, 1e-9);
  closeTo(noisy.r, 6 / Math.sqrt(60), 1e-9);
  closeTo(stats.predictY('LIN', noisy.a, noisy.b, 10).value, 8.2, 1e-9);
  closeTo(stats.predictX('LIN', noisy.a, noisy.b, 8.2).value, 10, 1e-9);

  // LN: y = 3 + 2 ln(x)
  const lnFit = stats.regress(
    [
      { x: 1, y: 3 },
      { x: Math.E, y: 5 },
      { x: Math.E * Math.E, y: 7 },
    ],
    'LN'
  );
  closeTo(lnFit.a, 3, 1e-9);
  closeTo(lnFit.b, 2, 1e-9);
  closeTo(lnFit.r, 1, 1e-9);
  closeTo(stats.predictY('LN', lnFit.a, lnFit.b, Math.E).value, 5, 1e-9);
  closeTo(stats.predictX('LN', lnFit.a, lnFit.b, 5).value, Math.E, 1e-9);

  // EXP: y = 5 * 2^x
  const expFit = stats.regress(
    [{ x: 0, y: 5 }, { x: 1, y: 10 }, { x: 2, y: 20 }, { x: 3, y: 40 }],
    'EXP'
  );
  closeTo(expFit.a, 5, 1e-9);
  closeTo(expFit.b, 2, 1e-9);
  closeTo(expFit.r, 1, 1e-9);
  closeTo(stats.predictY('EXP', expFit.a, expFit.b, 4).value, 80, 1e-9);
  closeTo(stats.predictX('EXP', expFit.a, expFit.b, 80).value, 4, 1e-9);

  // PWR: y = 3 * x^2
  const pwrFit = stats.regress(
    [{ x: 1, y: 3 }, { x: 2, y: 12 }, { x: 3, y: 27 }, { x: 4, y: 48 }],
    'PWR'
  );
  closeTo(pwrFit.a, 3, 1e-9);
  closeTo(pwrFit.b, 2, 1e-9);
  closeTo(pwrFit.r, 1, 1e-9);
  closeTo(stats.predictY('PWR', pwrFit.a, pwrFit.b, 5).value, 75, 1e-9);
  closeTo(stats.predictX('PWR', pwrFit.a, pwrFit.b, 75).value, 5, 1e-9);
});

test('regress, predictY, and predictX return { error } for invalid domains', () => {
  assert.ok(stats.regress([{ x: 1, y: 2 }], 'LIN').error);
  assert.ok(stats.regress([{ x: 2, y: 1 }, { x: 2, y: 5 }], 'LIN').error);
  assert.ok(stats.regress([{ x: 0, y: 1 }, { x: 2, y: 3 }], 'LN').error);
  assert.ok(stats.regress([{ x: -1, y: 1 }, { x: 2, y: 3 }], 'LN').error);
  assert.ok(stats.regress([{ x: 1, y: 0 }, { x: 2, y: 3 }], 'EXP').error);
  assert.ok(stats.regress([{ x: 1, y: -2 }, { x: 2, y: 3 }], 'EXP').error);
  assert.ok(stats.regress([{ x: 0, y: 2 }, { x: 2, y: 3 }], 'PWR').error);
  assert.ok(stats.regress([{ x: 1, y: 0 }, { x: 2, y: 3 }], 'PWR').error);
  assert.ok(stats.regress([{ x: 1, y: 2 }, { x: 2, y: 4 }], 'QUAD').error);

  assert.ok(stats.predictY('LN', 1, 2, 0).error);
  assert.ok(stats.predictY('LN', 1, 2, -5).error);
  assert.ok(stats.predictY('PWR', 1, 2, 0).error);
  assert.ok(stats.predictY('EXP', 1, -2, 0.5).error);

  assert.ok(stats.predictX('LIN', 1, 0, 5).error);
  assert.ok(stats.predictX('LN', 1, 0, 5).error);
  assert.ok(stats.predictX('EXP', 5, 1, 5).error);
  assert.ok(stats.predictX('EXP', 5, 2, -5).error);
  assert.ok(stats.predictX('PWR', 3, 0, 10).error);
  assert.ok(stats.predictX('PWR', 3, 2, -10).error);
});
