const test = require('node:test');
const assert = require('node:assert/strict');
const wsLib = require('../lib/worksheets.js');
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

test('index.html loads lib/worksheets.js and ui/worksheets-finance.js before app.js', () => {
  const srcs = extractScriptSrcs(html);
  const appIdx = srcs.indexOf('app.js');
  const wsUiIdx = srcs.indexOf('ui/worksheet.js');
  for (const dep of ['lib/worksheets.js', 'ui/worksheets-system.js', 'ui/worksheets-finance.js']) {
    const depIdx = srcs.indexOf(dep);
    assert.ok(depIdx !== -1, `${dep} script tag should exist`);
    assert.ok(depIdx < appIdx, `${dep} must load before app.js`);
  }
  assert.ok(srcs.indexOf('ui/worksheets-finance.js') > wsUiIdx, 'ui/worksheets-finance.js must load after ui/worksheet.js');
});

test('AMORT worksheet (2ND PV) computes year-1 mortgage BAL/PRN/INT with auto-computed PMT and defaults P1=1, P2=P/Y', () => {
  const ui = createHarness();

  // Mortgage: N=360, I/Y=6, P/Y=12, PV=200000 (leave PMT=0 to verify TVM auto-compute)
  ui.enterNumber('12');
  ui.pressKey('P/Y');
  ui.enterNumber('360');
  ui.pressKey('N');
  ui.enterNumber('6');
  ui.pressKey('I/Y');
  ui.enterNumber('200000');
  ui.pressKey('PV');

  ui.pressKey('AMORT');
  assert.equal(ui.mode.textContent, 'Mode: AMORT');
  assert.equal(ui.display.textContent, 'P1= 1');

  ui.pressKey('↓');
  assert.equal(ui.display.textContent, 'P2= 12');

  // Recomputes when shown on navigation
  ui.pressKey('↓');
  let parsed = parseDisplayValue(ui.display.textContent);
  assert.equal(parsed.label, 'BAL');
  closeTo(parsed.value, 197543.976575, 1e-2);

  // Also recomputes via CPT
  ui.pressKey('CPT');
  assert.ok(ui.annCpt.classList.contains('active'));
  parsed = parseDisplayValue(ui.display.textContent);
  assert.equal(parsed.label, 'BAL');
  closeTo(parsed.value, 197543.976575, 1e-2);

  ui.pressKey('↓');
  parsed = parseDisplayValue(ui.display.textContent);
  assert.equal(parsed.label, 'PRN');
  closeTo(parsed.value, -2456.023425, 1e-2);

  ui.pressKey('↓');
  parsed = parseDisplayValue(ui.display.textContent);
  assert.equal(parsed.label, 'INT');
  closeTo(parsed.value, -11933.189179, 1e-2);

  // Year 2 (P1=13, P2=24)
  ui.pressKey('↓'); // wraps to P1
  ui.enterNumber('13');
  ui.pressKey('ENTER');
  ui.pressKey('↓');
  ui.enterNumber('24');
  ui.pressKey('ENTER');
  ui.pressKey('↓');
  closeTo(parseDisplayValue(ui.display.textContent).value, 194936.47100018, 1e-4);
});

test('AMORT worksheet handles error cases on invalid periods or missing TVM inputs', () => {
  const ui = createHarness();

  // N=0, PMT=0 -> CPT on BAL fails
  ui.pressKey('AMORT');
  ui.pressKey('↓'); // P2
  ui.pressKey('↓'); // BAL
  ui.pressKey('CPT');
  assert.equal(ui.display.textContent, 'Error');

  // P1 > P2 with valid TVM -> Error on CPT
  ui.pressKey('QUIT');
  ui.enterNumber('12');
  ui.pressKey('P/Y');
  ui.enterNumber('360');
  ui.pressKey('N');
  ui.enterNumber('6');
  ui.pressKey('I/Y');
  ui.enterNumber('200000');
  ui.pressKey('PV');

  ui.pressKey('AMORT');
  ui.enterNumber('10');
  ui.pressKey('ENTER');
  ui.pressKey('↓'); // P2
  ui.enterNumber('5');
  ui.pressKey('ENTER');
  ui.pressKey('↓'); // BAL
  ui.pressKey('CPT');
  assert.equal(ui.display.textContent, 'Error');
  assert.equal(ui.status.textContent, 'p2 must be an integer >= p1');
});

test('DEPR worksheet (2ND 4) supports SL, SYD, DB, DBX and rejects invalid inputs', () => {
  const ui = createHarness();

  // SL: CST=10000, SAL=1000, LIFE=5, M01=1, YR=1 -> DEP=1800, RBV=8200, RDV=7200
  ui.pressKey('DEPR');
  assert.equal(ui.mode.textContent, 'Mode: DEPR');
  assert.equal(ui.display.textContent, 'METHOD= SL');

  ui.pressKey('↓'); // LIFE
  ui.enterNumber('5');
  ui.pressKey('ENTER');
  ui.pressKey('↓'); // M01
  assert.equal(ui.display.textContent, 'M01= 1');
  ui.pressKey('↓'); // CST
  ui.enterNumber('10000');
  ui.pressKey('ENTER');
  ui.pressKey('↓'); // SAL
  ui.enterNumber('1000');
  ui.pressKey('ENTER');
  ui.pressKey('↓'); // YR
  assert.equal(ui.display.textContent, 'YR= 1');
  ui.pressKey('↓'); // DB%
  assert.equal(ui.display.textContent, 'DB%= 200');
  ui.pressKey('↓'); // DEP
  ui.pressKey('CPT');
  assert.equal(ui.display.textContent, 'DEP= 1800');
  ui.pressKey('↓'); // RBV
  assert.equal(ui.display.textContent, 'RBV= 8200');
  ui.pressKey('↓'); // RDV
  assert.equal(ui.display.textContent, 'RDV= 7200');

  // SYD: CST=16000, SAL=1000, LIFE=5, YR=1 -> DEP=5000
  ui.pressKey('↓'); // METHOD
  ui.pressKey('SET');
  assert.equal(ui.display.textContent, 'METHOD= SYD');
  ui.pressKey('↓'); // LIFE
  ui.pressKey('↓'); // M01
  ui.pressKey('↓'); // CST
  ui.enterNumber('16000');
  ui.pressKey('ENTER');
  ui.pressKey('↓'); // SAL
  ui.pressKey('↓'); // YR
  ui.pressKey('↓'); // DB%
  ui.pressKey('↓'); // DEP
  ui.pressKey('CPT');
  assert.equal(ui.display.textContent, 'DEP= 5000');

  // DB: CST=10000, SAL=1000, LIFE=5, YR=5, DB%=200 -> DEP=296, RBV=1000, RDV=0
  ui.pressKey('↑'); // DB%
  ui.pressKey('↑'); // YR
  ui.enterNumber('5');
  ui.pressKey('ENTER');
  ui.pressKey('↑'); // SAL
  ui.pressKey('↑'); // CST
  ui.enterNumber('10000');
  ui.pressKey('ENTER');
  ui.pressKey('↑'); // M01
  ui.pressKey('↑'); // LIFE
  ui.pressKey('↑'); // METHOD
  ui.pressKey('SET');
  assert.equal(ui.display.textContent, 'METHOD= DB');

  for (let i = 0; i < 7; i++) ui.pressKey('↓'); // DEP
  ui.pressKey('CPT');
  assert.equal(ui.display.textContent, 'DEP= 296');
  ui.pressKey('↓');
  assert.equal(ui.display.textContent, 'RBV= 1000');
  ui.pressKey('↓');
  assert.equal(ui.display.textContent, 'RDV= 0');

  // DBX: CST=10000, SAL=0, LIFE=5, YR=4, DB%=200 -> switches to SL (1080)
  ui.pressKey('↓'); // METHOD (wraps from RDV)
  ui.pressKey('SET');
  assert.equal(ui.display.textContent, 'METHOD= DBX');
  ui.pressKey('↓'); // LIFE
  ui.pressKey('↓'); // M01
  ui.pressKey('↓'); // CST
  ui.pressKey('↓'); // SAL
  ui.enterNumber('0');
  ui.pressKey('ENTER');
  ui.pressKey('↓'); // YR
  ui.enterNumber('4');
  ui.pressKey('ENTER');
  ui.pressKey('↓'); // DB%
  ui.pressKey('↓'); // DEP
  ui.pressKey('CPT');
  assert.equal(ui.display.textContent, 'DEP= 1080');

  // Error case: M01 = 13 rejected
  ui.pressKey('↓'); // RBV
  ui.pressKey('↓'); // RDV
  ui.pressKey('↓'); // METHOD
  ui.pressKey('↓'); // LIFE
  ui.pressKey('↓'); // M01
  ui.enterNumber('13');
  ui.pressKey('ENTER');
  assert.equal(ui.display.textContent, 'Error');

  // Error case: SAL > CST fails on CPT
  ui.pressKey('↓'); // CST (clears error)
  ui.pressKey('↓'); // SAL
  ui.enterNumber('20000');
  ui.pressKey('ENTER');
  ui.pressKey('↓'); // YR
  ui.pressKey('↓'); // DB%
  ui.pressKey('↓'); // DEP
  ui.pressKey('CPT');
  assert.equal(ui.display.textContent, 'Error');
  assert.equal(ui.status.textContent, 'Require 0 <= salvage <= cost');
});

test('BOND worksheet (2ND 9) formats MM.DDYY dates, prices par and non-par bonds, and solves YLD', () => {
  const ui = createHarness();

  // Set FORMAT DEC=2 first to verify MM.DDYY dates still render full MM.DDYY
  ui.pressKey('FORMAT');
  ui.enterNumber('2');
  ui.pressKey('ENTER');
  ui.pressKey('QUIT');

  // Par bond on coupon date: SDT=06.1525, RDT=06.1530, CPN=6, YLD=6 -> PRI=100, AI=0
  ui.pressKey('BOND');
  assert.equal(ui.mode.textContent, 'Mode: BOND');
  assert.equal(ui.display.textContent, 'SDT= 12.3190');

  ui.enterNumber('06.1525');
  ui.pressKey('ENTER');
  assert.equal(ui.display.textContent, 'SDT= 06.1525');

  ui.pressKey('↓'); // CPN
  ui.enterNumber('6');
  ui.pressKey('ENTER');

  ui.pressKey('↓'); // RDT
  ui.enterNumber('06.1530');
  ui.pressKey('ENTER');
  assert.equal(ui.display.textContent, 'RDT= 06.1530');

  ui.pressKey('↓'); // RV
  assert.equal(ui.display.textContent, 'RV= 100.00');
  ui.pressKey('↓'); // DAY
  assert.equal(ui.display.textContent, 'DAY= ACT');
  ui.pressKey('↓'); // FREQ
  assert.equal(ui.display.textContent, 'FREQ= 2/Y');

  ui.pressKey('↓'); // YLD
  ui.enterNumber('6');
  ui.pressKey('ENTER');

  ui.pressKey('↓'); // PRI
  ui.pressKey('CPT');
  assert.equal(ui.display.textContent, 'PRI= 100.00');

  ui.pressKey('↓'); // AI
  assert.equal(ui.display.textContent, 'AI= 0.00');

  // Reset DEC=9 for full precision comparison against lib/worksheets.js
  ui.pressKey('QUIT');
  ui.pressKey('FORMAT');
  ui.enterNumber('9');
  ui.pressKey('ENTER');
  ui.pressKey('QUIT');

  // Non-par case: 2024-05-15 to 2028-08-15, CPN=5, YLD=6.25, ACT, 2/Y
  const libExpected = wsLib.bondPrice({
    settlement: '2024-05-15',
    maturity: '2028-08-15',
    couponPct: 5,
    yieldPct: 6.25,
    frequency: 2,
    dayCount: 'ACT',
  });

  ui.pressKey('BOND');
  ui.enterNumber('05.1524');
  ui.pressKey('ENTER');
  ui.pressKey('↓'); // CPN
  ui.enterNumber('5');
  ui.pressKey('ENTER');
  ui.pressKey('↓'); // RDT
  ui.enterNumber('08.1528');
  ui.pressKey('ENTER');
  ui.pressKey('↓'); // RV
  ui.pressKey('↓'); // DAY (ACT)
  ui.pressKey('↓'); // FREQ (2/Y)
  ui.pressKey('↓'); // YLD
  ui.enterNumber('6.25');
  ui.pressKey('ENTER');
  ui.pressKey('↓'); // PRI
  ui.pressKey('CPT');
  closeTo(parseDisplayValue(ui.display.textContent).value, libExpected.price, 1e-8);

  ui.pressKey('↓'); // AI
  closeTo(parseDisplayValue(ui.display.textContent).value, libExpected.accrued, 1e-8);

  // Solve YLD back from PRI
  ui.pressKey('↑'); // PRI
  ui.pressKey('↑'); // YLD
  ui.enterNumber('0');
  ui.pressKey('ENTER');
  ui.pressKey('CPT');
  closeTo(parseDisplayValue(ui.display.textContent).value, 6.25, 1e-8);

  // Year 50-99 -> 19xx, 00-49 -> 20xx, and error when SDT >= RDT
  ui.pressKey('↑'); // FREQ
  ui.pressKey('↑'); // DAY
  ui.pressKey('↑'); // RV
  ui.pressKey('↑'); // RDT
  ui.enterNumber('12.3199');
  ui.pressKey('ENTER');
  assert.equal(ui.display.textContent, 'RDT= 12.3199'); // 1999 < 2024
  ui.pressKey('↓'); // RV
  ui.pressKey('↓'); // DAY
  ui.pressKey('↓'); // FREQ
  ui.pressKey('↓'); // YLD
  ui.pressKey('↓'); // PRI
  ui.pressKey('CPT');
  assert.equal(ui.display.textContent, 'Error');
  assert.equal(ui.status.textContent, 'settlement must be strictly before maturity');
});

test('DATE worksheet (2ND 1) computes DBD (ACT leap year and 360) and solves DT2 from DT1 + DBD', () => {
  const ui = createHarness();

  ui.pressKey('DATE');
  assert.equal(ui.mode.textContent, 'Mode: DATE');
  assert.equal(ui.display.textContent, 'DT1= 12.3190');

  // Days between 01.0124 and 03.0124 = 60 (ACT, 2024 leap year)
  ui.enterNumber('01.0124');
  ui.pressKey('ENTER');
  assert.equal(ui.display.textContent, 'DT1= 01.0124');

  ui.pressKey('↓'); // DT2
  ui.enterNumber('03.0124');
  ui.pressKey('ENTER');
  assert.equal(ui.display.textContent, 'DT2= 03.0124');

  ui.pressKey('↓'); // DBD
  ui.pressKey('CPT');
  assert.equal(ui.display.textContent, 'DBD= 60');

  // Switch to 360 mode: 02.0124 -> 03.0124 = 30
  ui.pressKey('↓'); // DAY
  ui.pressKey('SET');
  assert.equal(ui.display.textContent, 'DAY= 360');
  ui.pressKey('↑'); // DBD
  ui.pressKey('↑'); // DT2
  ui.pressKey('↑'); // DT1
  ui.enterNumber('02.0124');
  ui.pressKey('ENTER');
  ui.pressKey('↓'); // DT2
  ui.pressKey('↓'); // DBD
  ui.pressKey('CPT');
  assert.equal(ui.display.textContent, 'DBD= 30');

  // Compute DT2 from DT1=01.0124 and DBD=60 -> 03.0124
  ui.enterNumber('60');
  ui.pressKey('ENTER');
  ui.pressKey('↑'); // DT2
  ui.pressKey('↑'); // DT1
  ui.enterNumber('01.0124');
  ui.pressKey('ENTER');
  ui.pressKey('↓'); // DT2
  ui.pressKey('CPT');
  assert.equal(ui.display.textContent, 'DT2= 03.0124');

  // Error case: invalid calendar date 02.2923
  ui.enterNumber('02.2923');
  ui.pressKey('ENTER');
  assert.equal(ui.display.textContent, 'Error');
  assert.equal(ui.status.textContent, 'Invalid calendar date');
});

test('BRKEVN worksheet (2ND 6) computes Q, PFT, FC, P, VC and rejects invalid divides', () => {
  const ui = createHarness();

  ui.pressKey('BRKEVN');
  assert.equal(ui.mode.textContent, 'Mode: BRKEVN');
  assert.equal(ui.display.textContent, 'FC= 0');

  ui.enterNumber('10000');
  ui.pressKey('ENTER');
  ui.pressKey('↓'); // VC
  ui.enterNumber('30');
  ui.pressKey('ENTER');
  ui.pressKey('↓'); // P
  ui.enterNumber('50');
  ui.pressKey('ENTER');
  ui.pressKey('↓'); // PFT
  ui.enterNumber('4000');
  ui.pressKey('ENTER');
  ui.pressKey('↓'); // Q
  ui.pressKey('CPT');
  assert.equal(ui.display.textContent, 'Q= 700');

  // Solve PFT back after changing Q to 500 -> 0
  ui.enterNumber('500');
  ui.pressKey('ENTER');
  ui.pressKey('↑'); // PFT
  ui.pressKey('CPT');
  assert.equal(ui.display.textContent, 'PFT= 0');

  // Solve FC back with Q=700, PFT=4000
  ui.pressKey('↓'); // Q
  ui.enterNumber('700');
  ui.pressKey('ENTER');
  ui.pressKey('↑'); // PFT
  ui.enterNumber('4000');
  ui.pressKey('ENTER');
  ui.pressKey('↑'); // P
  ui.pressKey('↑'); // VC
  ui.pressKey('↑'); // FC
  ui.enterNumber('0');
  ui.pressKey('ENTER');
  ui.pressKey('CPT');
  assert.equal(ui.display.textContent, 'FC= 10000');

  // Error case: P == VC when solving Q
  ui.pressKey('↓'); // VC
  ui.enterNumber('50');
  ui.pressKey('ENTER');
  ui.pressKey('↓'); // P
  ui.pressKey('↓'); // PFT
  ui.pressKey('↓'); // Q
  ui.pressKey('CPT');
  assert.equal(ui.display.textContent, 'Error');
  assert.equal(ui.status.textContent, 'price and varCost cannot be equal when solving for quantity');
});

test('PROFIT worksheet (2ND 3) solves CST, SEL, and MAR and reports errors', () => {
  const ui = createHarness();

  ui.pressKey('PROFIT');
  assert.equal(ui.mode.textContent, 'Mode: PROFIT');
  assert.equal(ui.display.textContent, 'CST= 0');

  ui.enterNumber('75');
  ui.pressKey('ENTER');
  ui.pressKey('↓'); // SEL
  ui.enterNumber('100');
  ui.pressKey('ENTER');
  ui.pressKey('↓'); // MAR
  ui.pressKey('CPT');
  assert.equal(ui.display.textContent, 'MAR= 25');

  // Solve CST from SEL=100, MAR=25
  ui.pressKey('↑'); // SEL
  ui.pressKey('↑'); // CST
  ui.enterNumber('0');
  ui.pressKey('ENTER');
  ui.pressKey('CPT');
  assert.equal(ui.display.textContent, 'CST= 75');

  // Solve SEL from CST=75, MAR=25
  ui.pressKey('↓'); // SEL
  ui.enterNumber('0');
  ui.pressKey('ENTER');
  ui.pressKey('CPT');
  assert.equal(ui.display.textContent, 'SEL= 100');

  // Error case: SEL=0 when solving MAR
  ui.enterNumber('0');
  ui.pressKey('ENTER');
  ui.pressKey('↓'); // MAR
  ui.pressKey('CPT');
  assert.equal(ui.display.textContent, 'Error');
  assert.equal(ui.status.textContent, 'selling cannot be 0 when solving for margin');
});

test('Δ% worksheet (2ND 5) computes %CH, NEW, OLD, and #PD and reports errors', () => {
  const ui = createHarness();

  ui.pressKey('Δ%');
  assert.equal(ui.mode.textContent, 'Mode: Δ%');
  assert.equal(ui.display.textContent, 'OLD= 0');

  // Single period: 100 -> 125 = 25%
  ui.enterNumber('100');
  ui.pressKey('ENTER');
  ui.pressKey('↓'); // NEW
  ui.enterNumber('125');
  ui.pressKey('ENTER');
  ui.pressKey('↓'); // %CH
  ui.pressKey('CPT');
  assert.equal(ui.display.textContent, '%CH= 25');

  // Compound 2 periods: 100 -> 121 => %CH = 10
  ui.pressKey('↓'); // #PD
  assert.equal(ui.display.textContent, '#PD= 1');
  ui.enterNumber('2');
  ui.pressKey('ENTER');
  ui.pressKey('↑'); // %CH
  ui.pressKey('↑'); // NEW
  ui.enterNumber('121');
  ui.pressKey('ENTER');
  ui.pressKey('↓'); // %CH
  ui.pressKey('CPT');
  closeTo(parseDisplayValue(ui.display.textContent).value, 10, 1e-8);

  // Compute #PD back from OLD=100, NEW=121, %CH=10 -> 2
  ui.pressKey('↓'); // #PD
  ui.enterNumber('1');
  ui.pressKey('ENTER');
  ui.pressKey('CPT');
  closeTo(parseDisplayValue(ui.display.textContent).value, 2, 1e-8);

  // Error case: OLD=0 when solving %CH
  ui.pressKey('↓'); // OLD
  ui.enterNumber('0');
  ui.pressKey('ENTER');
  ui.pressKey('↓'); // NEW
  ui.pressKey('↓'); // %CH
  ui.pressKey('CPT');
  assert.equal(ui.display.textContent, 'Error');
  assert.equal(ui.status.textContent, 'old cannot be 0 when solving for pct');
});

test('ICONV worksheet (2ND 2) converts NOM <-> EFF for C/Y and reports errors', () => {
  const ui = createHarness();

  ui.pressKey('ICONV');
  assert.equal(ui.mode.textContent, 'Mode: ICONV');
  assert.equal(ui.display.textContent, 'NOM= 0');

  // 12% nominal, C/Y = 12 -> 12.6825% effective
  ui.enterNumber('12');
  ui.pressKey('ENTER');
  ui.pressKey('↓'); // EFF
  ui.pressKey('↓'); // C/Y
  assert.equal(ui.display.textContent, 'C/Y= 1');
  ui.enterNumber('12');
  ui.pressKey('ENTER');
  ui.pressKey('↑'); // EFF
  ui.pressKey('CPT');
  const effParsed = parseDisplayValue(ui.display.textContent);
  assert.equal(effParsed.label, 'EFF');
  closeTo(effParsed.value, 12.6825030132, 1e-6);

  // Convert back to NOM
  ui.pressKey('↑'); // NOM
  ui.enterNumber('0');
  ui.pressKey('ENTER');
  ui.pressKey('CPT');
  closeTo(parseDisplayValue(ui.display.textContent).value, 12, 1e-8);

  // Error case: C/Y <= 0
  ui.pressKey('↓'); // EFF
  ui.pressKey('↓'); // C/Y
  ui.enterNumber('0');
  ui.pressKey('ENTER');
  assert.equal(ui.display.textContent, 'Error');
  assert.equal(ui.status.textContent, 'C/Y must be > 0');
});

test('finance worksheets persist across reload and clear on CLR WORK', () => {
  const ui = createHarness();

  ui.pressKey('ICONV');
  ui.enterNumber('12');
  ui.pressKey('ENTER');
  ui.pressKey('↓');
  ui.pressKey('↓');
  ui.enterNumber('12');
  ui.pressKey('ENTER');
  ui.pressKey('QUIT');

  ui.pressKey('DATE');
  ui.enterNumber('01.0124');
  ui.pressKey('ENTER');
  ui.pressKey('QUIT');

  const savedRaw = ui.storageData.get('financekey_worksheets_data');
  assert.ok(savedRaw);

  const reloaded = createHarness({ financekey_worksheets_data: savedRaw });
  reloaded.pressKey('ICONV');
  assert.equal(reloaded.display.textContent, 'NOM= 12');
  reloaded.pressKey('DATE');
  assert.equal(reloaded.display.textContent, 'DT1= 01.0124');

  reloaded.pressKey('CLR WORK');
  assert.equal(reloaded.display.textContent, 'DT1= 12.3190');
});
