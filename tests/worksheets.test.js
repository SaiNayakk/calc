const test = require('node:test');
const assert = require('node:assert/strict');
const ws = require('../lib/worksheets.js');

function closeTo(actual, expected, tol = 1e-6, label = '') {
  assert.equal(typeof actual, 'number', `${label} expected number, got ${typeof actual}`);
  assert.ok(Number.isFinite(actual), `${label} expected finite number, got ${actual}`);
  assert.ok(
    Math.abs(actual - expected) <= tol,
    `${label} expected ${actual} to be within ${tol} of ${expected}`
  );
}

test('module attaches to globalThis.FinanceKey.worksheets', () => {
  assert.ok(globalThis.FinanceKey && globalThis.FinanceKey.worksheets);
  assert.equal(globalThis.FinanceKey.worksheets, ws);
});

// --- 1. Amortization & Schedule ---

test('amortize 30-year 6% $200,000 loan matches BA II Plus year-1 numbers', () => {
  const res = ws.amortize({
    IY: 6,
    PY: 12,
    PV: 200000,
    PMT: -1199.10,
    BGN: false,
    p1: 1,
    p2: 12
  });
  assert.equal(res.error, undefined);
  closeTo(res.balance, 197543.99, 0.02, 'balance after payment 12');
  closeTo(res.interest, -11933.19, 0.02, 'year-1 interest');
  closeTo(res.principal, -2456.01, 0.02, 'year-1 principal');
  // interest + principal equals total payments
  closeTo(res.interest + res.principal, 12 * -1199.10, 1e-9);
});

test('amortize full 360-period exact loan pays off to zero and matches schedule', () => {
  const r = 0.06 / 12;
  const exactPmt = (-200000 * r) / (1 - Math.pow(1 + r, -360));
  const full = ws.amortize({ IY: 6, PY: 12, PV: 200000, PMT: exactPmt, p1: 1, p2: 360 });
  closeTo(full.balance, 0, 1e-8, 'final balance');
  closeTo(full.principal, -200000, 1e-8, 'total principal');

  const rows = ws.schedule({ IY: 6, PY: 12, PV: 200000, PMT: exactPmt, p1: 13, p2: 24 });
  assert.equal(rows.length, 12);
  assert.equal(rows[0].period, 13);
  assert.equal(rows[11].period, 24);

  const yr2 = ws.amortize({ IY: 6, PY: 12, PV: 200000, PMT: exactPmt, p1: 13, p2: 24 });
  const sumInt = rows.reduce((s, row) => s + row.interest, 0);
  const sumPrn = rows.reduce((s, row) => s + row.principal, 0);
  closeTo(yr2.interest, sumInt, 1e-12);
  closeTo(yr2.principal, sumPrn, 1e-12);
  closeTo(yr2.balance, rows[11].balance, 1e-12);
});

test('amortize supports BGN mode and zero interest', () => {
  const r = 0.1;
  // 2-period annuity due: 1000 * 1.1^2 + PMT * 1.1 * (1.1^2 - 1)/0.1 = 0 => PMT = -1210 / 2.31
  const pmt = -1210 / 2.31;
  const p1 = ws.amortize({ IY: 10, PY: 1, PV: 1000, PMT: pmt, BGN: true, p1: 1, p2: 1 });
  closeTo(p1.interest, 0, 1e-12, 'BGN period 1 interest');
  closeTo(p1.principal, pmt, 1e-12, 'BGN period 1 principal');
  closeTo(p1.balance, 1000 + pmt, 1e-12, 'BGN period 1 balance');

  const p12 = ws.amortize({ IY: 10, PY: 1, PV: 1000, PMT: pmt, BGN: true, p1: 1, p2: 2 });
  closeTo(p12.balance, 0, 1e-10, 'BGN final balance');

  const zero = ws.amortize({ IY: 0, PY: 12, PV: 1200, PMT: -100, p1: 1, p2: 12 });
  closeTo(zero.interest, 0, 1e-12);
  closeTo(zero.principal, -1200, 1e-12);
  closeTo(zero.balance, 0, 1e-12);
});

test('amortize and schedule reject invalid inputs', () => {
  assert.ok(ws.amortize({ IY: 6, PY: 12, PV: 1000, PMT: -100, p1: 0, p2: 5 }).error);
  assert.ok(ws.amortize({ IY: 6, PY: 12, PV: 1000, PMT: -100, p1: 5, p2: 3 }).error);
  assert.ok(ws.amortize({ IY: 6, PY: 0, PV: 1000, PMT: -100, p1: 1, p2: 2 }).error);
  assert.ok(ws.schedule({ IY: 6, PY: 12, PV: 1000, PMT: -100 }).error);
});

// --- 2. Depreciation ---

test('depreciate SL full year and partial first year', () => {
  const y1 = ws.depreciate({ method: 'SL', cost: 10000, salvage: 1000, life: 5, year: 1 });
  closeTo(y1.dep, 1800, 1e-9);
  closeTo(y1.rbv, 8200, 1e-9);
  closeTo(y1.rdv, 7200, 1e-9);

  // Half-year first year (startMonth = 7 => 6/12)
  const py1 = ws.depreciate({ method: 'SL', cost: 10000, salvage: 1000, life: 5, year: 1, startMonth: 7 });
  closeTo(py1.dep, 900, 1e-9);
  closeTo(py1.rbv, 9100, 1e-9);
  closeTo(py1.rdv, 8100, 1e-9);

  const py6 = ws.depreciate({ method: 'SL', cost: 10000, salvage: 1000, life: 5, year: 6, startMonth: 7 });
  closeTo(py6.dep, 900, 1e-9);
  closeTo(py6.rbv, 1000, 1e-9);
  closeTo(py6.rdv, 0, 1e-9);

  const py7 = ws.depreciate({ method: 'SL', cost: 10000, salvage: 1000, life: 5, year: 7, startMonth: 7 });
  closeTo(py7.dep, 0, 1e-9);
  closeTo(py7.rbv, 1000, 1e-9);
  closeTo(py7.rdv, 0, 1e-9);
});

test('depreciate SYD full year and partial first year', () => {
  // Cost 16000, salvage 1000, life 5 => base 15000, sum 15 => 5000, 4000, 3000, 2000, 1000
  const expected = [5000, 4000, 3000, 2000, 1000];
  let total = 0;
  for (let y = 1; y <= 5; y++) {
    const res = ws.depreciate({ method: 'SYD', cost: 16000, salvage: 1000, life: 5, year: y });
    total += res.dep;
    closeTo(res.dep, expected[y - 1], 1e-9, `SYD year ${y}`);
  }
  closeTo(total, 15000, 1e-9);

  // Partial first year startMonth = 7 (f1 = 0.5): 2500, 4500, 3500, 2500, 1500, 500
  const partialExpected = [2500, 4500, 3500, 2500, 1500, 500];
  for (let y = 1; y <= 6; y++) {
    const res = ws.depreciate({ method: 'SYD', cost: 16000, salvage: 1000, life: 5, year: y, startMonth: 7 });
    closeTo(res.dep, partialExpected[y - 1], 1e-9, `SYD partial year ${y}`);
  }
  const end = ws.depreciate({ method: 'SYD', cost: 16000, salvage: 1000, life: 5, year: 6, startMonth: 7 });
  closeTo(end.rbv, 1000, 1e-9);
  closeTo(end.rdv, 0, 1e-9);
});

test('depreciate DB respects salvage floor and DBX switches to SL', () => {
  // DB 200% on 10000, salvage 1000, life 5: 4000, 2400, 1440, 864, 296 (capped at salvage!)
  const db5 = ws.depreciate({ method: 'DB', cost: 10000, salvage: 1000, life: 5, year: 5, dbRate: 200 });
  closeTo(db5.dep, 296, 1e-9, 'DB year 5 capped by salvage');
  closeTo(db5.rbv, 1000, 1e-9);
  closeTo(db5.rdv, 0, 1e-9);

  // DBX 200% on 10000, salvage 0, life 5, startMonth 1: 4000, 2400, 1440, 1080, 1080
  const dbxExpected = [4000, 2400, 1440, 1080, 1080];
  for (let y = 1; y <= 5; y++) {
    const res = ws.depreciate({ method: 'DBX', cost: 10000, salvage: 0, life: 5, year: y });
    closeTo(res.dep, dbxExpected[y - 1], 1e-9, `DBX year ${y}`);
  }

  // DBX half-year MACRS 5-year table: 20%, 32%, 19.2%, 11.52%, 11.52%, 5.76%
  const macrs = [2000, 3200, 1920, 1152, 1152, 576];
  for (let y = 1; y <= 6; y++) {
    const res = ws.depreciate({ method: 'DBX', cost: 10000, salvage: 0, life: 5, year: y, startMonth: 7 });
    closeTo(res.dep, macrs[y - 1], 1e-9, `DBX MACRS year ${y}`);
  }
});

test('depreciate rejects invalid inputs', () => {
  assert.ok(ws.depreciate({ method: 'UNKNOWN', cost: 1000, salvage: 0, life: 5, year: 1 }).error);
  assert.ok(ws.depreciate({ method: 'SL', cost: 1000, salvage: 2000, life: 5, year: 1 }).error);
  assert.ok(ws.depreciate({ method: 'SL', cost: 1000, salvage: 0, life: 5, year: 1, startMonth: 13 }).error);
  assert.ok(ws.depreciate({ method: 'SL', cost: 1000, salvage: 0, life: 0, year: 1 }).error);
  assert.ok(ws.depreciate({ method: 'SL', cost: 1000, salvage: 0, life: 5, year: 0 }).error);
});

// --- 3. Bonds ---

test('bond whose coupon equals yield prices at 100 on a coupon date', () => {
  const res = ws.bondPrice({
    settlement: '2025-06-15',
    maturity: '2030-06-15',
    couponPct: 6,
    yieldPct: 6,
    frequency: 2,
    dayCount: 'ACT'
  });
  closeTo(res.price, 100, 1e-10, 'par bond clean price');
  closeTo(res.accrued, 0, 1e-10, 'par bond accrued on coupon date');
  closeTo(res.dirty, 100, 1e-10, 'par bond dirty price');

  const yld = ws.bondYield({
    settlement: '2025-06-15',
    maturity: '2030-06-15',
    couponPct: 6,
    price: res.price,
    frequency: 2,
    dayCount: 'ACT'
  });
  closeTo(yld.value, 6, 1e-9, 'par bond yield');
});

test('bondPrice and bondYield round-trip between coupon dates for ACT and 360', () => {
  // 2024-02-15 to 2024-08-15 is 182 actual days (leap year Feb has 29 days)
  // Settlement 2024-05-15: prevCoupon = 2024-02-15, A_ACT = 90, E_ACT = 182
  const actRes = ws.bondPrice({
    settlement: '2024-05-15',
    maturity: '2028-08-15',
    couponPct: 5,
    yieldPct: 6.25,
    frequency: 2,
    dayCount: 'ACT'
  });
  // Coupon per period = 2.5, A = 90, E = 182 => accrued = 2.5 * 90 / 182
  closeTo(actRes.accrued, (2.5 * 90) / 182, 1e-10, 'ACT accrued');
  closeTo(actRes.dirty - actRes.accrued, actRes.price, 1e-12);

  const actYld = ws.bondYield({
    settlement: '2024-05-15',
    maturity: '2028-08-15',
    couponPct: 5,
    price: actRes.price,
    frequency: 2,
    dayCount: 'ACT'
  });
  closeTo(actYld.value, 6.25, 1e-8, 'ACT yield round-trip');

  // 30/360: 2024-02-15 to 2024-05-15 = 90 days, E = 180 => accrued = 2.5 * 90 / 180 = 1.25
  const res360 = ws.bondPrice({
    settlement: '2024-05-15',
    maturity: '2028-08-15',
    couponPct: 5,
    yieldPct: 6.25,
    frequency: 2,
    dayCount: '360'
  });
  closeTo(res360.accrued, 1.25, 1e-10, '30/360 accrued');

  const yld360 = ws.bondYield({
    settlement: '2024-05-15',
    maturity: '2028-08-15',
    couponPct: 5,
    price: res360.price,
    frequency: 2,
    dayCount: '360'
  });
  closeTo(yld360.value, 6.25, 1e-8, '30/360 yield round-trip');
});

test('bondPrice final coupon period uses simple interest and bondYield solves it', () => {
  // Final period N=1: settlement 2025-09-15, maturity 2025-12-15, 30/360 => A=90, E=180, w=0.5
  const res = ws.bondPrice({
    settlement: '2025-09-15',
    maturity: '2025-12-15',
    couponPct: 8,
    yieldPct: 6,
    frequency: 2,
    dayCount: '360'
  });
  // C = 4, y = 0.03, w = 0.5 => dirty = 104 / (1 + 0.5 * 0.03) = 104 / 1.015
  closeTo(res.dirty, 104 / 1.015, 1e-10, 'N=1 dirty');
  closeTo(res.accrued, 2, 1e-10, 'N=1 accrued');
  closeTo(res.price, 104 / 1.015 - 2, 1e-10, 'N=1 clean');

  const yld = ws.bondYield({
    settlement: '2025-09-15',
    maturity: '2025-12-15',
    couponPct: 8,
    price: res.price,
    frequency: 2,
    dayCount: '360'
  });
  closeTo(yld.value, 6, 1e-9, 'N=1 yield round-trip');
});

test('bondPrice and bondYield handle zero-coupon, negative yield, and quarterly frequency', () => {
  // Zero-coupon 2-year annual bond priced at 4% yield: 100 / 1.04^2
  const zc = ws.bondPrice({
    settlement: '2025-01-01',
    maturity: '2027-01-01',
    couponPct: 0,
    yieldPct: 4,
    frequency: 1,
    dayCount: 'ACT'
  });
  closeTo(zc.price, 100 / Math.pow(1.04, 2), 1e-10, 'zero-coupon price');
  closeTo(zc.accrued, 0, 1e-12);
  closeTo(
    ws.bondYield({
      settlement: '2025-01-01',
      maturity: '2027-01-01',
      couponPct: 0,
      price: zc.price,
      frequency: 1,
      dayCount: 'ACT'
    }).value,
    4,
    1e-9,
    'zero-coupon yield'
  );

  // Negative yield bond (quarterly, redemption 105)
  const neg = ws.bondPrice({
    settlement: '2025-03-15',
    maturity: '2027-06-15',
    couponPct: 2,
    redemption: 105,
    yieldPct: -1.5,
    frequency: 4,
    dayCount: '360'
  });
  const negYld = ws.bondYield({
    settlement: '2025-03-15',
    maturity: '2027-06-15',
    couponPct: 2,
    redemption: 105,
    price: neg.price,
    frequency: 4,
    dayCount: '360'
  });
  closeTo(negYld.value, -1.5, 1e-8, 'negative yield round-trip');
});

test('bondPrice and bondYield handle errors', () => {
  assert.ok(
    ws.bondPrice({
      settlement: '2025-06-15',
      maturity: '2025-06-15',
      couponPct: 5,
      yieldPct: 5
    }).error
  );
  assert.ok(
    ws.bondPrice({
      settlement: '2026-06-15',
      maturity: '2025-06-15',
      couponPct: 5,
      yieldPct: 5
    }).error
  );
  assert.ok(
    ws.bondPrice({
      settlement: '2023-02-29',
      maturity: '2025-06-15',
      couponPct: 5,
      yieldPct: 5
    }).error
  );
  assert.ok(
    ws.bondYield({
      settlement: '2024-06-15',
      maturity: '2025-06-15',
      couponPct: 5,
      price: -10
    }).error
  );
});

// --- 4. Dates ---

test('dateDiff compares ACT vs 360 across Feb and leap years and DST', () => {
  assert.equal(ws.dateDiff('2024-02-01', '2024-03-01', 'ACT'), 29);
  assert.equal(ws.dateDiff('2024-02-01', '2024-03-01', '360'), 30);

  assert.equal(ws.dateDiff('2023-02-01', '2023-03-01', 'ACT'), 28);
  assert.equal(ws.dateDiff('2023-02-01', '2023-03-01', '360'), 30);

  // 31st-of-month rule in 30/360
  assert.equal(ws.dateDiff('2024-01-31', '2024-03-31', 'ACT'), 60);
  assert.equal(ws.dateDiff('2024-01-31', '2024-03-31', '360'), 60);
  assert.equal(ws.dateDiff('2023-01-31', '2023-03-31', 'ACT'), 59);
  assert.equal(ws.dateDiff('2023-01-31', '2023-03-31', '360'), 60);

  // Antisymmetry
  assert.equal(ws.dateDiff('2024-03-15', '2024-01-31', '360'), -ws.dateDiff('2024-01-31', '2024-03-15', '360'));

  // Across US/EU DST boundary (no local-TZ off-by-one)
  assert.equal(ws.dateDiff('2024-03-09', '2024-03-11', 'ACT'), 2);
});

test('addDays handles leap years, negative offsets, and errors', () => {
  assert.equal(ws.addDays('2024-02-28', 2), '2024-03-01');
  assert.equal(ws.addDays('2023-02-28', 1), '2023-03-01');
  assert.equal(ws.addDays('2024-03-01', -2), '2024-02-28');

  assert.ok(ws.dateDiff('2023-02-29', '2023-03-01').error);
  assert.ok(ws.dateDiff('2024-01-01', '2024-02-01', '365').error);
  assert.ok(ws.addDays('2024-04-31', 1).error);
  assert.ok(ws.addDays('2024-01-01', 1.5).error);
});

// --- 5. Breakeven, Profit Margin, Percent Change ---

test('breakeven and solveBreakeven solve all 5 targets', () => {
  closeTo(ws.breakeven({ fixed: 10000, price: 50, varCost: 30 }).value, 500, 1e-12);
  closeTo(ws.breakeven({ fixed: 10000, price: 50, varCost: 30, profit: 4000 }).value, 700, 1e-12);

  closeTo(ws.solveBreakeven('profit', { fixed: 10000, price: 50, varCost: 30, quantity: 700 }).value, 4000, 1e-12);
  closeTo(ws.solveBreakeven('fixed', { price: 50, varCost: 30, quantity: 700, profit: 4000 }).value, 10000, 1e-12);
  closeTo(ws.solveBreakeven('price', { fixed: 10000, varCost: 30, quantity: 700, profit: 4000 }).value, 50, 1e-12);
  closeTo(ws.solveBreakeven('varCost', { fixed: 10000, price: 50, quantity: 700, profit: 4000 }).value, 30, 1e-12);

  assert.ok(ws.breakeven({ fixed: 1000, price: 25, varCost: 25 }).error);
  assert.ok(ws.solveBreakeven('price', { fixed: 1000, varCost: 10, quantity: 0 }).error);
  assert.ok(ws.solveBreakeven('bogus', { fixed: 1000, price: 50, varCost: 30 }).error);
});

test('profitMargin solves missing cost, selling, or margin', () => {
  closeTo(ws.profitMargin({ cost: 75, selling: 100 }).value, 25, 1e-12);
  closeTo(ws.profitMargin({ cost: 75, margin: 25 }).value, 100, 1e-12);
  closeTo(ws.profitMargin({ selling: 100, margin: 25 }).value, 75, 1e-12);

  assert.ok(ws.profitMargin({ cost: 75, selling: 0 }).error);
  assert.ok(ws.profitMargin({ cost: 75, margin: 100 }).error);
  assert.ok(ws.profitMargin({ cost: 75, selling: 100, margin: 25 }).error);
});

test('percentChange solves single-period and compound multi-period values', () => {
  closeTo(ws.percentChange({ old: 100, new: 125 }).value, 25, 1e-12);
  closeTo(ws.percentChange({ old: 100, pct: 25 }).value, 125, 1e-12);
  closeTo(ws.percentChange({ new: 125, pct: 25 }).value, 100, 1e-12);

  // Compound over 2 periods: 100 -> 121 is 10%/period
  closeTo(ws.percentChange({ old: 100, new: 121, periods: 2 }).value, 10, 1e-10);
  closeTo(ws.percentChange({ old: 100, pct: 10, periods: 2 }).value, 121, 1e-10);
  closeTo(ws.percentChange({ new: 121, pct: 10, periods: 2 }).value, 100, 1e-10);

  assert.ok(ws.percentChange({ old: 0, new: 100 }).error);
  assert.ok(ws.percentChange({ new: 100, pct: -100 }).error);
  assert.ok(ws.percentChange({ old: 100, new: -100, periods: 2 }).error);
  assert.ok(ws.percentChange({ old: 100, new: 120, pct: 20 }).error);
});
