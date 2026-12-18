const test = require('node:test');
const assert = require('node:assert/strict');
const tvm = require('../lib/tvm.js');

function closeTo(actual, expected, tol = 0.005) {
  assert.ok(Number.isFinite(actual), `expected a finite number, got ${actual}`);
  assert.ok(Math.abs(actual - expected) <= tol, `${actual} is not within ${tol} of ${expected}`);
}

function value(target, values) {
  const r = tvm.solve(target, values);
  assert.equal(r.error, undefined, `unexpected error: ${r.error}`);
  return r.value;
}

const mortgage = { N: 360, IY: 6, PV: 200000, FV: 0, PY: 12 };
// Closed form: 200000 * r / (1 - (1+r)^-360), r = 0.005
const mortgagePmt = -(200000 * 0.005) / (1 - Math.pow(1.005, -360));

test('mortgage payment uses the cash-sign convention', () => {
  closeTo(mortgagePmt, -1199.10, 0.01);
  closeTo(value('PMT', mortgage), mortgagePmt, 1e-6);
});

test('solves N, PV and IY back from the mortgage payment', () => {
  const full = { ...mortgage, PMT: mortgagePmt };
  closeTo(value('N', full), 360, 1e-6);
  closeTo(value('PV', full), 200000, 1e-4);
  closeTo(value('IY', full), 6, 1e-6);
  closeTo(value('FV', full), 0, 1e-4);
});

test('savings future value, end and begin mode', () => {
  const r = 0.05 / 12;
  const end = 100 * (Math.pow(1 + r, 120) - 1) / r;
  closeTo(end, 15528.23, 0.01);
  const base = { N: 120, IY: 5, PV: 0, PMT: -100, PY: 12 };
  closeTo(value('FV', base), end, 1e-6);
  closeTo(value('FV', { ...base, BGN: true }), end * (1 + r), 1e-6);
});

test('begin mode payment is the end payment divided by (1+i)', () => {
  const end = value('PMT', mortgage);
  const bgn = value('PMT', { ...mortgage, BGN: true });
  closeTo(bgn, end / 1.005, 1e-6);
});

test('single sum compounding with no payments', () => {
  closeTo(value('FV', { N: 10, IY: 8, PV: -1000, PMT: 0 }), 1000 * Math.pow(1.08, 10), 1e-6);
  closeTo(value('PV', { N: 10, IY: 8, PMT: 0, FV: 2158.92 }), -2158.92 / Math.pow(1.08, 10), 1e-6);
  closeTo(value('N', { IY: 8, PV: -1000, PMT: 0, FV: 2000 }), Math.log(2) / Math.log(1.08), 1e-9);
  closeTo(value('IY', { N: 10, PV: -1000, PMT: 0, FV: 2000 }), 100 * (Math.pow(2, 0.1) - 1), 1e-7);
});

test('zero interest rate', () => {
  closeTo(value('PMT', { N: 10, IY: 0, PV: 1000, FV: 0 }), -100, 1e-9);
  closeTo(value('FV', { N: 10, IY: 0, PV: 1000, PMT: -50 }), -500, 1e-9);
  closeTo(value('PV', { N: 10, IY: 0, PMT: -50, FV: -500 }), 1000, 1e-9);
  closeTo(value('N', { IY: 0, PV: 1000, PMT: -50, FV: -500 }), 10, 1e-9);
});

test('car loan interest rate', () => {
  const r = 0.05 / 12;
  const pmt = -(20000 * r) / (1 - Math.pow(1 + r, -60));
  closeTo(value('IY', { N: 60, PV: 20000, PMT: pmt, FV: 0, PY: 12 }), 5, 1e-6);
});

test('compounding frequency different from payment frequency', () => {
  // Monthly payments, semi-annual compounding.
  const i = Math.pow(1 + 0.06 / 2, 2 / 12) - 1;
  closeTo(tvm.periodicRate(6, 12, 2), i, 1e-12);
  const expected = -(100000 * i) / (1 - Math.pow(1 + i, -300));
  const base = { N: 300, IY: 6, PV: 100000, FV: 0, PY: 12, CY: 2 };
  closeTo(value('PMT', base), expected, 1e-6);
  closeTo(value('IY', { ...base, PMT: expected }), 6, 1e-6);
});

test('balloon loan with a future value', () => {
  const r = 0.07 / 12;
  const g = Math.pow(1 + r, 60);
  const pmt = -(150000 * g - 100000) * r / (g - 1);
  const base = { N: 60, IY: 7, PV: 150000, FV: -100000, PY: 12 };
  closeTo(value('PMT', base), pmt, 1e-6);
  closeTo(value('IY', { ...base, PMT: pmt }), 7, 1e-6);
  closeTo(value('N', { ...base, PMT: pmt, N: 0 }), 60, 1e-6);
});

test('round trip through every target', () => {
  const start = { N: 48, IY: 9.5, PV: 35000, PMT: 0, FV: -5000, PY: 12, BGN: true };
  const pmt = value('PMT', start);
  const all = { ...start, PMT: pmt };
  for (const t of tvm.TARGETS) {
    const solved = value(t, { ...all, [t]: 0 });
    closeTo(solved, all[t], 1e-5);
  }
});

test('effective and nominal rate conversion', () => {
  closeTo(tvm.effectiveRate(12, 12), 100 * (Math.pow(1.01, 12) - 1), 1e-10);
  closeTo(tvm.effectiveRate(12, 12), 12.6825, 1e-4);
  closeTo(tvm.nominalRate(tvm.effectiveRate(7.3, 4), 4), 7.3, 1e-10);
  closeTo(tvm.effectiveRate(5, 1), 5, 1e-12);
});

test('errors instead of NaN for impossible inputs', () => {
  assert.ok(tvm.solve('IY', { N: 10, PV: 1000, PMT: 100, FV: 1000 }).error);
  assert.ok(tvm.solve('IY', { N: 0, PV: -1000, FV: 2000 }).error);
  assert.ok(tvm.solve('N', { IY: 5, PV: 1000, PMT: 100, FV: 0 }).error);
  assert.ok(tvm.solve('N', { IY: 0, PV: 1000, PMT: 0, FV: -1000 }).error);
  assert.ok(tvm.solve('PMT', { N: 0, IY: 5, PV: 1000 }).error);
  assert.ok(tvm.solve('XYZ', {}).error);
  assert.ok(tvm.solve('PV', { N: 10, IY: -150, PMT: -1 }).error);
});

test('missing or junk inputs are treated as defaults', () => {
  closeTo(value('FV', { N: '2', IY: '10', PV: '-100', PMT: undefined, PY: 0 }), 121, 1e-9);
});
