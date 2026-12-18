const test = require('node:test');
const assert = require('node:assert/strict');
const { html, extractScriptSrcs, createHarness } = require('./helpers/fake-dom.js');

test('index.html loads lib/tvm.js before app.js', () => {
  const srcs = extractScriptSrcs(html);
  const tvmIndex = srcs.indexOf('lib/tvm.js');
  const appIndex = srcs.indexOf('app.js');
  assert.ok(tvmIndex !== -1, 'lib/tvm.js script tag should exist');
  assert.ok(appIndex !== -1, 'app.js script tag should exist');
  assert.ok(tvmIndex < appIndex, 'lib/tvm.js must be loaded before app.js');
});

test('computes mortgage PMT via button handler and updates C/Y with P/Y', () => {
  const ui = createHarness();
  ui.enterNumber('360');
  ui.pressKey('N');
  ui.enterNumber('6');
  ui.pressKey('I/Y');
  ui.enterNumber('12');
  ui.pressKey('P/Y');
  ui.enterNumber('200000');
  ui.pressKey('PV');
  ui.enterNumber('0');
  ui.pressKey('FV');
  ui.pressKey('CPT');
  ui.pressKey('PMT');

  assert.equal(ui.display.textContent, '-1199.10105');
  const savedPmt = JSON.parse(ui.storageData.get('financekey_tvm_registers')).PMT;
  assert.ok(Math.abs(savedPmt - (-1199.1010503055)) < 1e-10);
  assert.match(ui.stored.textContent, /\bP\/Y=12\b/);
  assert.match(ui.stored.textContent, /\bC\/Y=12\b/);
});

test('BGN mode changes the computed TVM result', () => {
  const ui = createHarness();
  ui.enterNumber('360');
  ui.pressKey('N');
  ui.enterNumber('6');
  ui.pressKey('I/Y');
  ui.enterNumber('12');
  ui.pressKey('P/Y');
  ui.enterNumber('200000');
  ui.pressKey('PV');
  ui.enterNumber('0');
  ui.pressKey('FV');

  ui.pressKey('CPT');
  ui.pressKey('PMT');
  const endPayment = ui.display.textContent;

  ui.pressKey('BGN');
  assert.ok(ui.annBgn.classList.contains('active'));
  assert.match(ui.stored.textContent, /\bBGN=ON\b/);

  ui.pressKey('CPT');
  ui.pressKey('PMT');
  const bgnPayment = ui.display.textContent;

  assert.notEqual(bgnPayment, endPayment);
  assert.equal(bgnPayment, '-1193.135373');
  const savedBgnPmt = JSON.parse(ui.storageData.get('financekey_tvm_registers')).PMT;
  assert.ok(Math.abs(savedBgnPmt - (-1193.1353734383)) < 1e-10);
});

test('C/Y can be set independently, persists, and survives CLR TVM', () => {
  const ui = createHarness();
  ui.enterNumber('300');
  ui.pressKey('N');
  ui.enterNumber('6');
  ui.pressKey('I/Y');
  ui.enterNumber('12');
  ui.pressKey('P/Y');
  ui.enterNumber('2');
  ui.pressKey('C/Y');
  ui.enterNumber('100000');
  ui.pressKey('PV');
  ui.enterNumber('0');
  ui.pressKey('FV');
  ui.pressKey('CPT');
  ui.pressKey('PMT');

  assert.equal(ui.display.textContent, '-639.8066237');
  assert.match(ui.stored.textContent, /\bP\/Y=12\b/);
  assert.match(ui.stored.textContent, /\bC\/Y=2\b/);

  const savedRaw = ui.storageData.get('financekey_tvm_registers');
  assert.ok(savedRaw);
  assert.equal(JSON.parse(savedRaw).CY, 2);
  assert.ok(Math.abs(JSON.parse(savedRaw).PMT - (-639.8066236767)) < 1e-10);

  // Reload in a fresh context with saved localStorage
  const reloaded = createHarness({ financekey_tvm_registers: savedRaw });
  assert.match(reloaded.stored.textContent, /\bP\/Y=12\b/);
  assert.match(reloaded.stored.textContent, /\bC\/Y=2\b/);

  reloaded.pressKey('CLR TVM');
  assert.match(reloaded.stored.textContent, /\bN=0\b/);
  assert.match(reloaded.stored.textContent, /\bP\/Y=12\b/);
  assert.match(reloaded.stored.textContent, /\bC\/Y=2\b/);
});

test('impossible CPT shows Error, preserves register, and clears on next key press', () => {
  const ui = createHarness();
  ui.enterNumber('50');
  ui.pressKey('PMT');
  ui.enterNumber('0');
  ui.pressKey('N');
  ui.enterNumber('1000');
  ui.pressKey('PV');
  ui.enterNumber('0');
  ui.pressKey('FV');

  ui.pressKey('CPT');
  ui.pressKey('PMT');

  assert.equal(ui.display.textContent, 'Error');
  assert.equal(ui.status.textContent, 'N must not be 0');
  assert.match(ui.stored.textContent, /\bPMT=50\b/);

  // Next key press clears the error state
  ui.pressKey('5');
  assert.equal(ui.display.textContent, '5');
  assert.notEqual(ui.status.textContent, 'N must not be 0');
});
