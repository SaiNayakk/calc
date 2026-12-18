const test = require('node:test');
const assert = require('node:assert/strict');
const { html, extractScriptSrcs, createHarness } = require('./helpers/fake-dom.js');

function parseDisplayValue(displayText) {
  const idx = displayText.indexOf('=');
  assert.notEqual(idx, -1, `expected LABEL= value format, got: ${displayText}`);
  return {
    label: displayText.slice(0, idx).trim(),
    value: displayText.slice(idx + 1).trim(),
  };
}

function closeTo(actual, expected, eps = 1e-6) {
  const num = Number(actual);
  assert.ok(Number.isFinite(num), `expected finite number, got ${actual}`);
  assert.ok(Math.abs(num - expected) <= eps, `expected ${num} within ${eps} of ${expected}`);
}

test('index.html loads lib/cashflow.js, lib/stats.js, and ui/worksheet.js before app.js', () => {
  const srcs = extractScriptSrcs(html);
  const appIdx = srcs.indexOf('app.js');
  for (const dep of ['lib/tvm.js', 'lib/cashflow.js', 'lib/stats.js', 'ui/worksheet.js']) {
    const depIdx = srcs.indexOf(dep);
    assert.ok(depIdx !== -1, `${dep} script tag should exist`);
    assert.ok(depIdx < appIdx, `${dep} must load before app.js`);
  }
});

test('CF worksheet computes NPV, NFV, PB, IRR, and MIRR for textbook cash flows', () => {
  const ui = createHarness();

  ui.pressKey('CF');
  assert.equal(ui.mode.textContent, 'Mode: CF');
  assert.match(ui.stored.textContent, /^CF Row 1\/3$/);
  assert.equal(parseDisplayValue(ui.display.textContent).label, 'CF0');

  ui.enterNumber('-1000');
  ui.pressKey('ENTER');
  assert.equal(ui.display.textContent, 'CF0= -1000');

  ui.pressKey('↓');
  assert.equal(parseDisplayValue(ui.display.textContent).label, 'C01');
  ui.enterNumber('300');
  ui.pressKey('ENTER');

  ui.pressKey('↓');
  assert.equal(ui.display.textContent, 'F01= 1');
  ui.pressKey('↓');
  assert.equal(parseDisplayValue(ui.display.textContent).label, 'C02');
  ui.enterNumber('400');
  ui.pressKey('ENTER');

  ui.pressKey('↓');
  ui.pressKey('↓');
  assert.equal(parseDisplayValue(ui.display.textContent).label, 'C03');
  ui.enterNumber('500');
  ui.pressKey('ENTER');

  // Open NPV worksheet and set I=10
  ui.pressKey('NPV');
  assert.equal(ui.mode.textContent, 'Mode: NPV');
  assert.equal(parseDisplayValue(ui.display.textContent).label, 'I');
  ui.enterNumber('10');
  ui.pressKey('ENTER');
  assert.equal(ui.display.textContent, 'I= 10');

  ui.pressKey('↓');
  assert.equal(parseDisplayValue(ui.display.textContent).label, 'NPV');
  ui.pressKey('CPT');
  assert.ok(ui.annCpt.classList.contains('active'));
  const npvParsed = parseDisplayValue(ui.display.textContent);
  assert.equal(npvParsed.label, 'NPV');
  closeTo(npvParsed.value, -21.0368144252, 1e-6);
  assert.equal(Number(npvParsed.value).toFixed(2), '-21.04');

  // NFV
  ui.pressKey('↓');
  ui.pressKey('CPT');
  closeTo(parseDisplayValue(ui.display.textContent).value, -28, 1e-6);

  // PB
  ui.pressKey('↓');
  ui.pressKey('CPT');
  closeTo(parseDisplayValue(ui.display.textContent).value, 2.6, 1e-6);

  // DPB never pays back at 10%
  ui.pressKey('↓');
  ui.pressKey('CPT');
  assert.equal(ui.display.textContent, 'Error');
  assert.equal(ui.status.textContent, 'Cash flows never pay back');

  // IRR clears error and opens IRR worksheet
  ui.pressKey('IRR');
  assert.equal(ui.mode.textContent, 'Mode: IRR');
  assert.equal(parseDisplayValue(ui.display.textContent).label, 'IRR');
  ui.pressKey('CPT');
  const irrParsed = parseDisplayValue(ui.display.textContent);
  assert.equal(irrParsed.label, 'IRR');
  closeTo(irrParsed.value, 8.896339, 1e-4);

  // MIRR with RI = 12 (finance rate uses NPV I = 10)
  ui.pressKey('↓');
  assert.equal(parseDisplayValue(ui.display.textContent).label, 'RI');
  ui.enterNumber('12');
  ui.pressKey('ENTER');
  ui.pressKey('↓');
  ui.pressKey('CPT');
  const mirrParsed = parseDisplayValue(ui.display.textContent);
  assert.equal(mirrParsed.label, 'MIRR');
  const expectedMirr = (Math.pow((300 * 1.12 * 1.12 + 400 * 1.12 + 500) / 1000, 1 / 3) - 1) * 100;
  closeTo(mirrParsed.value, expectedMirr, 1e-6);
});

test('CF worksheet supports grouped frequency entry and rejects invalid frequencies', () => {
  const ui = createHarness();

  ui.pressKey('CF');
  ui.enterNumber('-5000');
  ui.pressKey('ENTER');

  ui.pressKey('↓'); // C01
  ui.enterNumber('1500');
  ui.pressKey('ENTER');
  ui.pressKey('↓'); // F01
  ui.enterNumber('3');
  ui.pressKey('ENTER');
  assert.equal(ui.display.textContent, 'F01= 3');

  ui.pressKey('↓'); // C02
  ui.enterNumber('2000');
  ui.pressKey('ENTER');
  ui.pressKey('↓'); // F02
  ui.enterNumber('0');
  ui.pressKey('ENTER');
  assert.equal(ui.display.textContent, 'Error');
  assert.equal(ui.status.textContent, 'Frequency must be an integer >= 1');

  ui.enterNumber('2');
  ui.pressKey('ENTER');
  assert.equal(ui.display.textContent, 'F02= 2');

  ui.pressKey('NPV');
  ui.enterNumber('8');
  ui.pressKey('ENTER');
  ui.pressKey('↓');
  ui.pressKey('CPT');
  closeTo(parseDisplayValue(ui.display.textContent).value, 1696.87158053, 1e-6);
});

test('navigation up/down, ArrowUp/ArrowDown, CLR WORK, QUIT, and CE/C work in worksheets without altering outside keys', () => {
  const ui = createHarness();

  // Outside worksheet: up (DEL) backspaces, down (INS) reports INS mode
  ui.enterNumber('123');
  ui.pressKey('↑');
  assert.equal(ui.display.textContent, '12');
  ui.pressKey('↓');
  assert.equal(ui.status.textContent, 'INS mode');
  ui.pressKey('CE/C');

  // Inside CF worksheet: button arrows and keyboard arrows navigate rows
  ui.pressKey('CF');
  ui.enterNumber('-100');
  ui.pressKey('ENTER');
  ui.pressKeyboard('ArrowDown');
  assert.equal(parseDisplayValue(ui.display.textContent).label, 'C01');
  ui.enterNumber('60');
  ui.pressKey('ENTER');
  ui.pressKeyboard('ArrowUp');
  assert.equal(ui.display.textContent, 'CF0= -100');

  // CLR WORK resets CF data
  ui.pressKey('CLR WORK');
  assert.equal(ui.display.textContent, 'CF0= 0');
  ui.pressKey('↓');
  assert.equal(ui.display.textContent, 'C01= 0');

  // CE/C on dirty entry clears entry; CE/C on empty entry closes worksheet
  ui.enterNumber('55');
  assert.equal(ui.display.textContent, 'C01= 55');
  ui.pressKey('CE/C');
  assert.equal(ui.display.textContent, 'C01= 0');
  ui.pressKey('CE/C');
  assert.equal(ui.mode.textContent, 'Mode: BASIC');
  assert.equal(ui.display.textContent, '0');

  // QUIT closes worksheet
  ui.pressKey('CF');
  assert.equal(ui.mode.textContent, 'Mode: CF');
  ui.pressKey('QUIT');
  assert.equal(ui.mode.textContent, 'Mode: BASIC');
  assert.equal(ui.display.textContent, '0');
});

test('IRR error case displays Error and message in status line', () => {
  const ui = createHarness();

  ui.pressKey('CF');
  ui.enterNumber('100');
  ui.pressKey('ENTER');
  ui.pressKey('↓');
  ui.enterNumber('200');
  ui.pressKey('ENTER');

  ui.pressKey('IRR');
  ui.pressKey('CPT');
  assert.equal(ui.display.textContent, 'Error');
  assert.equal(ui.status.textContent, 'No sign change in cash flows');

  // Next key clears error and stays in worksheet
  ui.pressKey('↓');
  assert.equal(ui.mode.textContent, 'Mode: IRR');
  assert.equal(parseDisplayValue(ui.display.textContent).label, 'RI');
});

test('DATA and STAT LIN compute exact regression parameters and predictions', () => {
  const ui = createHarness();

  ui.pressKey('DATA');
  assert.equal(ui.mode.textContent, 'Mode: DATA');

  // Exact line y = 2 + 3x for (1,5), (2,8), (3,11), (4,14)
  const pts = [
    ['1', '5'],
    ['2', '8'],
    ['3', '11'],
    ['4', '14'],
  ];
  for (let i = 0; i < pts.length; i++) {
    if (i > 0) ui.pressKey('↓');
    ui.enterNumber(pts[i][0]);
    ui.pressKey('ENTER');
    ui.pressKey('↓');
    ui.enterNumber(pts[i][1]);
    ui.pressKey('ENTER');
  }

  ui.pressKey('STAT');
  assert.equal(ui.mode.textContent, 'Mode: STAT');
  assert.equal(ui.display.textContent, 'MODE= LIN');

  const expected = [
    ['n', 4],
    ['x\u0304', 2.5],
    ['Sx', Math.sqrt(5 / 3)],
    ['\u03c3x', Math.sqrt(1.25)],
    ['y\u0304', 9.5],
    ['Sy', Math.sqrt(15)],
    ['\u03c3y', Math.sqrt(11.25)],
    ['a', 2],
    ['b', 3],
    ['r', 1],
  ];

  for (const [label, val] of expected) {
    ui.pressKey('↓');
    assert.equal(parseDisplayValue(ui.display.textContent).label, label);
    ui.pressKey('CPT');
    const parsed = parseDisplayValue(ui.display.textContent);
    assert.equal(parsed.label, label);
    closeTo(parsed.value, val, 1e-6);
  }

  // Predict Y' from X' = 10 -> 32
  ui.pressKey('↓');
  assert.equal(parseDisplayValue(ui.display.textContent).label, "X'");
  ui.enterNumber('10');
  ui.pressKey('ENTER');
  ui.pressKey('↓');
  assert.equal(parseDisplayValue(ui.display.textContent).label, "Y'");
  ui.pressKey('CPT');
  closeTo(parseDisplayValue(ui.display.textContent).value, 32, 1e-6);

  // Predict X' from Y' = 20 -> 6
  ui.enterNumber('20');
  ui.pressKey('ENTER');
  ui.pressKey('↑');
  ui.pressKey('CPT');
  closeTo(parseDisplayValue(ui.display.textContent).value, 6, 1e-6);
});

test('STAT 1-V uses Y values as frequencies (default 1) and computes mean and Sx', () => {
  const ui = createHarness();

  ui.pressKey('DATA');
  // (2, freq=1 default), (4, freq=3), (5, freq=2), (7, freq=1 default), (9, freq=1 default)
  ui.enterNumber('2');
  ui.pressKey('ENTER');
  ui.pressKey('↓'); // Y01 defaults to 1
  assert.equal(ui.display.textContent, 'Y01= 1');

  ui.pressKey('↓'); // X02
  ui.enterNumber('4');
  ui.pressKey('ENTER');
  ui.pressKey('↓'); // Y02
  ui.enterNumber('3');
  ui.pressKey('ENTER');

  ui.pressKey('↓'); // X03
  ui.enterNumber('5');
  ui.pressKey('ENTER');
  ui.pressKey('↓'); // Y03
  ui.enterNumber('2');
  ui.pressKey('ENTER');

  ui.pressKey('↓'); // X04
  ui.enterNumber('7');
  ui.pressKey('ENTER');
  ui.pressKey('↓'); // Y04 defaults to 1

  ui.pressKey('↓'); // X05
  ui.enterNumber('9');
  ui.pressKey('ENTER');

  ui.pressKey('STAT');
  // Cycle LIN -> LN -> EXP -> PWR -> 1-V using 2ND SET
  for (const mode of ['LN', 'EXP', 'PWR', '1-V']) {
    ui.pressKey('SET');
    assert.equal(ui.display.textContent, `MODE= ${mode}`);
  }

  ui.pressKey('↓');
  ui.pressKey('CPT');
  assert.equal(ui.display.textContent, 'n= 8');

  ui.pressKey('↓');
  ui.pressKey('CPT');
  assert.equal(ui.display.textContent, 'x\u0304= 5');

  ui.pressKey('↓');
  ui.pressKey('CPT');
  closeTo(parseDisplayValue(ui.display.textContent).value, Math.sqrt(32 / 7), 1e-6);

  ui.pressKey('↓');
  ui.pressKey('CPT');
  closeTo(parseDisplayValue(ui.display.textContent).value, 2, 1e-6);
});

test('worksheet cash flow and statistics data persist across reload', () => {
  const ui = createHarness();

  ui.pressKey('CF');
  ui.enterNumber('-1000');
  ui.pressKey('ENTER');
  ui.pressKey('↓');
  ui.enterNumber('300');
  ui.pressKey('ENTER');
  ui.pressKey('NPV');
  ui.enterNumber('10');
  ui.pressKey('ENTER');
  ui.pressKey('QUIT');

  ui.pressKey('DATA');
  ui.enterNumber('10');
  ui.pressKey('ENTER');
  ui.pressKey('↓');
  ui.enterNumber('2');
  ui.pressKey('ENTER');
  ui.pressKey('STAT');
  for (let i = 0; i < 4; i++) ui.pressKey('SET'); // 1-V
  assert.equal(ui.display.textContent, 'MODE= 1-V');

  const savedRaw = ui.storageData.get('financekey_worksheets_data');
  assert.ok(savedRaw);

  const reloaded = createHarness({ financekey_worksheets_data: savedRaw });
  reloaded.pressKey('CF');
  assert.equal(reloaded.display.textContent, 'CF0= -1000');
  reloaded.pressKey('↓');
  assert.equal(reloaded.display.textContent, 'C01= 300');

  reloaded.pressKey('NPV');
  assert.equal(reloaded.display.textContent, 'I= 10');

  reloaded.pressKey('DATA');
  assert.equal(reloaded.display.textContent, 'X01= 10');
  reloaded.pressKey('↓');
  assert.equal(reloaded.display.textContent, 'Y01= 2');

  reloaded.pressKey('STAT');
  assert.equal(reloaded.display.textContent, 'MODE= 1-V');
  reloaded.pressKey('↓');
  reloaded.pressKey('CPT');
  assert.equal(reloaded.display.textContent, 'n= 2');
});

test('CF worksheet caps groups at 32', () => {
  const ui = createHarness();
  ui.pressKey('CF');
  ui.enterNumber('-100');
  ui.pressKey('ENTER');

  for (let i = 1; i <= 32; i++) {
    ui.pressKey('↓'); // C_i
    assert.equal(parseDisplayValue(ui.display.textContent).label, `C${String(i).padStart(2, '0')}`);
    ui.enterNumber('10');
    ui.pressKey('ENTER');
    ui.pressKey('↓'); // F_i
    assert.equal(parseDisplayValue(ui.display.textContent).label, `F${String(i).padStart(2, '0')}`);
  }

  // After 32 groups, pressing down on F32 wraps back to CF0 instead of adding C33
  ui.pressKey('↓');
  assert.equal(parseDisplayValue(ui.display.textContent).label, 'CF0');
});

test('custom worksheet definitions can be registered and driven through the framework', () => {
  const ui = createHarness();
  ui.context.FinanceKey.registerWorksheet('DEMO', {
    title: 'DEMO',
    initState: () => ({ a: 4, b: 0, mode: 'ADD', out: 0 }),
    resetState(s) {
      s.a = 0;
      s.b = 0;
      s.mode = 'ADD';
      s.out = 0;
    },
    rows: (s) => [
      { id: 'MODE', label: 'OP', kind: 'choice', choices: ['ADD', 'MUL'], get: () => s.mode, set: (v) => { s.mode = v; } },
      { id: 'A', label: 'A', kind: 'input', get: () => s.a, set: (v) => { s.a = v; } },
      { id: 'B', label: 'B', kind: 'input', get: () => s.b, set: (v) => { s.b = v; } },
      {
        id: 'OUT',
        label: 'RES',
        kind: 'computed',
        get: () => s.out,
        compute: () => {
          s.out = s.mode === 'ADD' ? s.a + s.b : s.a * s.b;
          return { value: s.out };
        },
      },
    ],
  });

  ui.context.openWorksheet('DEMO');
  assert.equal(ui.display.textContent, 'OP= ADD');
  ui.pressKey('SET');
  assert.equal(ui.display.textContent, 'OP= MUL');
  ui.pressKey('↓');
  assert.equal(ui.display.textContent, 'A= 4');
  ui.pressKey('↓');
  ui.enterNumber('5');
  ui.pressKey('ENTER');
  ui.pressKey('↓');
  ui.pressKey('CPT');
  assert.equal(ui.display.textContent, 'RES= 20');
});
