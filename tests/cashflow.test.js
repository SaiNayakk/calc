const test = require('node:test');
const assert = require('node:assert/strict');
const cashflow = require('../lib/cashflow.js');

function closeTo(actual, expected, eps = 1e-6, msg) {
  assert.equal(typeof actual, 'number', msg || `expected number, got ${typeof actual}`);
  assert.ok(Number.isFinite(actual), msg || `expected finite number, got ${actual}`);
  assert.ok(
    Math.abs(actual - expected) <= eps,
    msg || `expected ${actual} to be within ${eps} of ${expected}`
  );
}

test('cashflow module registers on globalThis.FinanceKey.cashflow', () => {
  assert.equal(globalThis.FinanceKey.cashflow, cashflow);
});

test('expand flattens grouped cash flows and applies default count=1', () => {
  assert.deepEqual(
    cashflow.expand({
      cf0: -1000,
      flows: [
        { amount: 300, count: 1 },
        { amount: 400, count: 2 },
        { amount: 500 },
      ],
    }),
    [-1000, 300, 400, 400, 500]
  );

  assert.deepEqual(cashflow.expand({ cf0: -250, flows: [] }), [-250]);
  assert.throws(() => cashflow.expand({ cf0: -100, flows: [{ amount: 50, count: 0 }] }));
  assert.throws(() => cashflow.expand({ cf0: -100, flows: [{ amount: 50, count: 1.5 }] }));
});

test('npv computes textbook present value and matches expanded grouped flows', () => {
  const textbook = {
    cf0: -1000,
    flows: [
      { amount: 300, count: 1 },
      { amount: 400, count: 1 },
      { amount: 500, count: 1 },
    ],
  };
  closeTo(cashflow.npv(textbook, 10).value, -21.0368144252, 1e-6);
  closeTo(cashflow.npv(textbook, 0).value, 200, 1e-9);

  const grouped = {
    cf0: -5000,
    flows: [
      { amount: 1500, count: 3 },
      { amount: 2000, count: 2 },
    ],
  };
  const ungrouped = {
    cf0: -5000,
    flows: [
      { amount: 1500, count: 1 },
      { amount: 1500, count: 1 },
      { amount: 1500, count: 1 },
      { amount: 2000, count: 1 },
      { amount: 2000, count: 1 },
    ],
  };
  closeTo(cashflow.npv(grouped, 8).value, 1696.87158053, 1e-6);
  closeTo(cashflow.npv(grouped, 8).value, cashflow.npv(ungrouped, 8).value, 1e-10);
});

test('nfv computes net future value matching npv * (1 + r)^n', () => {
  const textbook = {
    cf0: -1000,
    flows: [
      { amount: 300, count: 1 },
      { amount: 400, count: 1 },
      { amount: 500, count: 1 },
    ],
  };
  closeTo(cashflow.nfv(textbook, 10).value, -28, 1e-9);
  closeTo(cashflow.nfv(textbook, 10).value, cashflow.npv(textbook, 10).value * Math.pow(1.1, 3), 1e-9);
  closeTo(cashflow.nfv({ cf0: -500, flows: [] }, 10).value, -500, 1e-9);
});

test('irr solves textbook, negative, high, leading-zero, and grouped cases', () => {
  const textbook = {
    cf0: -1000,
    flows: [
      { amount: 300, count: 1 },
      { amount: 400, count: 1 },
      { amount: 500, count: 1 },
    ],
  };
  const resTextbook = cashflow.irr(textbook);
  closeTo(resTextbook.value, 8.896339, 1e-4);
  closeTo(cashflow.npv(textbook, resTextbook.value).value, 0, 1e-7);

  // Single future flow: -1000 -> 1250 => 25%
  closeTo(cashflow.irr({ cf0: -1000, flows: [{ amount: 1250, count: 1 }] }).value, 25, 1e-8);

  // Negative IRR: -1000, 400, 400 => -13.667504%
  const negIrr = cashflow.irr({ cf0: -1000, flows: [{ amount: 400, count: 2 }] });
  closeTo(negIrr.value, -13.66750419, 1e-6);

  // High IRR (>100%): -100, 300, 400 => 300%
  const highIrr = cashflow.irr({
    cf0: -100,
    flows: [{ amount: 300, count: 1 }, { amount: 400, count: 1 }],
  });
  closeTo(highIrr.value, 300, 1e-6);

  // Very negative IRR (-95%): -1000, 50
  const deepNeg = cashflow.irr({ cf0: -1000, flows: [{ amount: 50, count: 1 }] });
  closeTo(deepNeg.value, -95, 1e-6);

  // Leading zero cash flow: 0, -100, 120 => 20%
  const leadingZero = cashflow.irr({
    cf0: 0,
    flows: [{ amount: -100, count: 1 }, { amount: 120, count: 1 }],
  });
  closeTo(leadingZero.value, 20, 1e-6);

  // Grouped equals expanded
  const grouped = { cf0: -5000, flows: [{ amount: 1500, count: 5 }] };
  const expanded = { cf0: -5000, flows: Array.from({ length: 5 }, () => ({ amount: 1500, count: 1 })) };
  closeTo(cashflow.irr(grouped).value, cashflow.irr(expanded).value, 1e-9);
  closeTo(cashflow.irr(grouped).value, 15.238237, 1e-4);
});

test('irr returns { error } and never NaN when no sign change or no solution', () => {
  const allPos = cashflow.irr({ cf0: 100, flows: [{ amount: 200, count: 2 }] });
  assert.ok(allPos.error);
  assert.equal(allPos.value, undefined);

  const allNeg = cashflow.irr({ cf0: -100, flows: [{ amount: -200, count: 1 }] });
  assert.ok(allNeg.error);

  const allZero = cashflow.irr({ cf0: 0, flows: [{ amount: 0, count: 3 }] });
  assert.ok(allZero.error);

  const singleOnly = cashflow.irr({ cf0: -1000, flows: [] });
  assert.ok(singleOnly.error);
});

test('payback and discountedPayback interpolate within period and report error if unpaid', () => {
  const cf = {
    cf0: -1000,
    flows: [
      { amount: 300, count: 1 },
      { amount: 400, count: 1 },
      { amount: 500, count: 1 },
    ],
  };
  closeTo(cashflow.payback(cf).value, 2.6, 1e-9);

  const even = { cf0: -1000, flows: [{ amount: 500, count: 3 }] };
  closeTo(cashflow.payback(even).value, 2, 1e-9);
  closeTo(cashflow.discountedPayback(even, 10).value, 2.352, 1e-9);

  closeTo(cashflow.payback({ cf0: 50, flows: [{ amount: 10, count: 1 }] }).value, 0, 1e-9);

  const neverPaid = cashflow.payback({ cf0: -1000, flows: [{ amount: 300, count: 2 }] });
  assert.ok(neverPaid.error);

  const paidUndiscUnpaidDisc = {
    cf0: -1000,
    flows: [{ amount: 300, count: 1 }, { amount: 400, count: 2 }],
  };
  closeTo(cashflow.payback(paidUndiscUnpaidDisc).value, 2.75, 1e-9);
  assert.ok(cashflow.discountedPayback(paidUndiscUnpaidDisc, 10).error);
});

test('mirr computes textbook modified internal rate of return and handles invalid inputs', () => {
  const cf = {
    cf0: -1000,
    flows: [
      { amount: 300, count: 1 },
      { amount: 400, count: 1 },
      { amount: 500, count: 1 },
    ],
  };
  closeTo(cashflow.mirr(cf, 10, 12).value, 9.8156692446, 1e-6);

  const mixed = {
    cf0: -1000,
    flows: [
      { amount: 500, count: 1 },
      { amount: -200, count: 1 },
      { amount: 1000, count: 1 },
    ],
  };
  const expectedMixed = (Math.pow(1605 / (1000 + 200 / 1.21), 1 / 3) - 1) * 100;
  closeTo(cashflow.mirr(mixed, 10, 10).value, expectedMixed, 1e-8);

  // When finance & reinvest rates equal IRR and only CF0 < 0, MIRR == IRR
  const irrVal = cashflow.irr(cf).value;
  closeTo(cashflow.mirr(cf, irrVal, irrVal).value, irrVal, 1e-7);

  assert.ok(cashflow.mirr({ cf0: 100, flows: [{ amount: 200, count: 2 }] }, 10, 10).error);
  assert.ok(cashflow.mirr({ cf0: -100, flows: [{ amount: -200, count: 2 }] }, 10, 10).error);
  assert.ok(cashflow.mirr(cf, -100, 10).error);
  assert.ok(cashflow.npv(cf, -100).error);
});
