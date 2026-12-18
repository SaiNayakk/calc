const test = require('node:test');
const assert = require('node:assert/strict');
const { createHarness } = require('./helpers/fake-dom.js');

function typeKeys(ui, seq) {
  for (const ch of seq) {
    ui.pressKeyboard(ch);
  }
}

test('1/1000000000000 renders in scientific notation as 1E-12 and preserves internal precision', () => {
  const ui = createHarness();
  typeKeys(ui, '1/1000000/1000000=');
  assert.equal(ui.display.textContent, '1E-12');

  // Internal value keeps 1e-12 rather than clamping to 0
  typeKeys(ui, '*1000000000=');
  assert.equal(ui.display.textContent, '0.001');

  // Boundary at 1e-9 stays fixed decimal in floating mode, while < 1e-9 switches to scientific
  ui.pressKey('CE/C');
  typeKeys(ui, '1/1000000000=');
  assert.equal(ui.display.textContent, '0.000000001');

  typeKeys(ui, '/10=');
  assert.equal(ui.display.textContent, '1E-10');
});

test('12345678 * 98765432 renders with at most 10 significant digits in scientific notation', () => {
  const ui = createHarness();
  typeKeys(ui, '12345678*98765432=');
  assert.equal(ui.display.textContent, '1.219326221E15');

  // Boundary at 1e10 switches to scientific while 9999999999 fits in 10 digits
  ui.pressKey('CE/C');
  typeKeys(ui, '9999999999');
  assert.equal(ui.display.textContent, '9999999999');
  typeKeys(ui, '+1=');
  assert.equal(ui.display.textContent, '1E10');
});

test('1/3 displays 0.3333333333 then * 3 = 1 using full internal precision, and 2/3 displays 0.6666666667', () => {
  const ui = createHarness();
  typeKeys(ui, '1/3=');
  assert.equal(ui.display.textContent, '0.3333333333');

  typeKeys(ui, '*3=');
  assert.equal(ui.display.textContent, '1');

  // Also works mid-chain without pressing = first
  typeKeys(ui, '1/3*3=');
  assert.equal(ui.display.textContent, '1');

  typeKeys(ui, '2/3=');
  assert.equal(ui.display.textContent, '0.6666666667');
});

test('typed digit entry is capped at 10 digits via buttons, keyboard, and inside worksheets', () => {
  const ui = createHarness();

  // Button entry cap (13 digits entered -> capped at 10)
  ui.enterNumber('1234567890123');
  assert.equal(ui.display.textContent, '1234567890');

  // Deleting a digit frees a slot up to 10 digits
  ui.pressKeyboard('Backspace');
  assert.equal(ui.display.textContent, '123456789');
  ui.pressKey('7');
  assert.equal(ui.display.textContent, '1234567897');
  ui.pressKey('8');
  assert.equal(ui.display.textContent, '1234567897');

  // Starting a new operand after = is not blocked by the previous 10-digit operand
  typeKeys(ui, '+5=');
  assert.equal(ui.display.textContent, '1234567902');

  // Physical keyboard entry cap with decimal point (decimal does not consume a digit slot)
  ui.pressKey('CE/C');
  typeKeys(ui, '12345.6789012');
  assert.equal(ui.display.textContent, '12345.67890');

  // Worksheet entry cap
  ui.pressKey('CF');
  ui.enterNumber('987654321098');
  assert.equal(ui.display.textContent, 'CF0= 9876543210');
});

test('DEC=2 shows 2 decimals for 1/3 and switches to scientific for 1e15, overflow, and sub-precision values', () => {
  const ui = createHarness();
  ui.pressKey('FORMAT');
  ui.enterNumber('2');
  ui.pressKey('ENTER');
  ui.pressKey('QUIT');

  typeKeys(ui, '1/3=');
  assert.equal(ui.display.textContent, '0.33');
  typeKeys(ui, '*3=');
  assert.equal(ui.display.textContent, '1.00');

  // 1e15 -> scientific
  typeKeys(ui, '1000000000*1000000=');
  assert.equal(ui.display.textContent, '1E15');

  // Fixed format exceeding 10 digits falls back to scientific
  typeKeys(ui, '12345678.9+0=');
  assert.equal(ui.display.textContent, '12345678.90');
  typeKeys(ui, '123456789.1+0=');
  assert.equal(ui.display.textContent, '1.234567891E8');

  // Non-zero value whose fixed DEC=2 rounds to 0.00 falls back to scientific
  typeKeys(ui, '1/1000=');
  assert.equal(ui.display.textContent, '1E-3');
});

test('results beyond +-9.999999999E99 and non-finite results display Error', () => {
  const ui = createHarness();

  // Build 9.999999999E99 via 9.999999999 * (1e9)^11
  ui.enterNumber('9.999999999');
  for (let i = 0; i < 11; i++) {
    typeKeys(ui, '*1000000000');
  }
  typeKeys(ui, '=');
  assert.equal(ui.display.textContent, '9.999999999E99');

  // Exceeding +9.999999999E99 -> Error
  typeKeys(ui, '*2=');
  assert.equal(ui.display.textContent, 'Error');

  // Exceeding -9.999999999E99 -> Error
  ui.enterNumber('-9.999999999');
  for (let i = 0; i < 11; i++) {
    typeKeys(ui, '*1000000000');
  }
  typeKeys(ui, '=');
  assert.equal(ui.display.textContent, '-9.999999999E99');
  typeKeys(ui, '*2=');
  assert.equal(ui.display.textContent, 'Error');

  // Division by zero never displays Infinity or NaN
  typeKeys(ui, '1/0=');
  assert.equal(ui.display.textContent, 'Error');
});

test('small negative numbers format cleanly and preserve sign toggling and full precision', () => {
  const ui = createHarness();

  typeKeys(ui, '1/1000000/1000000=');
  ui.pressKey('+/-');
  assert.equal(ui.display.textContent, '-1E-12');
  typeKeys(ui, '*1000000000=');
  assert.equal(ui.display.textContent, '-0.001');

  // -1e-9 stays fixed decimal in floating mode
  typeKeys(ui, '1/1000000000=');
  ui.pressKey('+/-');
  assert.equal(ui.display.textContent, '-0.000000001');

  // Small negative under DEC=2 uses scientific rather than -0.00
  ui.pressKey('FORMAT');
  ui.enterNumber('2');
  ui.pressKey('ENTER');
  ui.pressKey('QUIT');
  typeKeys(ui, '1/1000=');
  ui.pressKey('+/-');
  assert.equal(ui.display.textContent, '-1E-3');
});

test('worksheet values render in scientific notation and store unrounded small values', () => {
  const ui = createHarness();

  // BRKEVN: Q = (FC + PFT) / (P - VC)
  // Large result: FC = 1e9, P = 1e-6 -> Q = 1e15
  ui.pressKey('BRKEVN');
  ui.enterNumber('1000000000');
  ui.pressKey('ENTER');
  ui.pressKey('↓'); // VC = 0
  ui.pressKey('↓'); // P
  ui.enterNumber('0.000001');
  ui.pressKey('ENTER');
  ui.pressKey('↓'); // PFT = 0
  ui.pressKey('↓'); // Q
  ui.pressKey('CPT');
  assert.equal(ui.display.textContent, 'Q= 1E15');

  // Small result: FC = 0.001, P = 1e9 -> Q = 1e-12
  ui.pressKey('↓'); // wraps to FC
  ui.enterNumber('0.001');
  ui.pressKey('ENTER');
  ui.pressKey('↓'); // VC
  ui.pressKey('↓'); // P
  ui.enterNumber('1000000000');
  ui.pressKey('ENTER');
  ui.pressKey('↓'); // PFT
  ui.pressKey('↓'); // Q
  ui.pressKey('CPT');
  assert.equal(ui.display.textContent, 'Q= 1E-12');

  // Sign toggle on worksheet value preserves full precision (1e-12 -> -1e-12)
  ui.pressKey('+/-');
  assert.equal(ui.display.textContent, 'Q= -1E-12');
  ui.pressKey('ENTER');
  assert.equal(ui.display.textContent, 'Q= -1E-12');

  const saved = JSON.parse(ui.storageData.get('financekey_worksheets_data'));
  assert.equal(saved.brkevn.q, -1e-12);

  // Solve FC back using unrounded Q = -1e-12 -> -0.001
  ui.pressKey('↓'); // wraps to FC
  ui.enterNumber('0');
  ui.pressKey('ENTER');
  ui.pressKey('CPT');
  assert.equal(ui.display.textContent, 'FC= -0.001');
});

test('stored TVM summary line uses the display formatter', () => {
  const ui = createHarness();
  ui.enterNumber('360'); ui.pressKey('N');
  ui.enterNumber('6'); ui.pressKey('I/Y');
  ui.enterNumber('12'); ui.pressKey('P/Y');
  ui.enterNumber('200000'); ui.pressKey('PV');
  ui.enterNumber('0'); ui.pressKey('FV');
  ui.pressKey('CPT'); ui.pressKey('PMT');
  assert.match(ui.stored.textContent, /PMT=-1199\.10105 /);
});
