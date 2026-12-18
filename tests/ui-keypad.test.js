const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

function extractScriptSrcs(markup) {
  const srcs = [];
  const re = /<script\s+[^>]*src="([^"]+)"[^>]*><\/script>/gi;
  let match;
  while ((match = re.exec(markup)) !== null) {
    srcs.push(match[1]);
  }
  return srcs;
}

function camelCaseAttr(attr) {
  return attr.replace(/^data-/, '').replace(/-([a-z])/g, (_, ch) => ch.toUpperCase());
}

function parseAttributes(rawAttrs) {
  const attrs = {};
  const re = /([a-zA-Z0-9:-]+)="([^"]*)"/g;
  let match;
  while ((match = re.exec(rawAttrs)) !== null) {
    attrs[match[1]] = match[2];
  }
  return attrs;
}

function makeClassList(initial = []) {
  const set = new Set(initial);
  return {
    add(...names) {
      for (const n of names) set.add(n);
    },
    remove(...names) {
      for (const n of names) set.delete(n);
    },
    toggle(name, force) {
      if (force === undefined) {
        if (set.has(name)) {
          set.delete(name);
          return false;
        }
        set.add(name);
        return true;
      }
      if (force) {
        set.add(name);
        return true;
      }
      set.delete(name);
      return false;
    },
    contains(name) {
      return set.has(name);
    },
  };
}

function makeElement(tagName, attrs = {}) {
  const listeners = new Map();
  const dataset = {};
  for (const [k, v] of Object.entries(attrs)) {
    if (k.startsWith('data-')) {
      dataset[camelCaseAttr(k)] = v;
    }
  }
  const el = {
    tagName: tagName.toUpperCase(),
    id: attrs.id || '',
    dataset,
    textContent: '',
    classList: makeClassList((attrs.class || '').split(/\s+/).filter(Boolean)),
    addEventListener(type, fn) {
      if (!listeners.has(type)) listeners.set(type, []);
      listeners.get(type).push(fn);
    },
    dispatchEvent(type, event) {
      for (const fn of listeners.get(type) || []) {
        fn(event);
      }
    },
    closest(selector) {
      return selector === 'button' && this.tagName === 'BUTTON' ? this : null;
    },
  };
  return el;
}

function createHarness(initialStorage = {}) {
  const byId = new Map();
  const buttons = [];

  for (const id of [
    'display',
    'statusText',
    'storedValues',
    'modeDisplay',
    'secondKey',
    'invKey',
    'buttonGrid',
    'ann-2nd',
    'ann-bgn',
    'ann-inv',
    'ann-hyp',
    'ann-cpt',
  ]) {
    byId.set(id, makeElement('div', { id }));
  }

  const buttonRe = /<button\s+([^>]*)>([\s\S]*?)<\/button>/gi;
  let bMatch;
  while ((bMatch = buttonRe.exec(html)) !== null) {
    const attrs = parseAttributes(bMatch[1]);
    const inner = bMatch[2];
    const btn = makeElement('button', attrs);
    const primaryMatch = inner.match(/<span\b[^>]*class="label-primary"[^>]*>([\s\S]*?)<\/span>/);
    const secondaryMatch = inner.match(/<span\b[^>]*class="label-secondary"[^>]*>([\s\S]*?)<\/span>/);
    btn.primaryLabel = primaryMatch ? primaryMatch[1].replace(/<[^>]+>/g, '').trim() : '';
    btn.secondaryLabel = secondaryMatch ? secondaryMatch[1].replace(/<[^>]+>/g, '').trim() : '';
    buttons.push(btn);
    if (btn.id) {
      byId.set(btn.id, btn);
    }
  }

  const storageData = new Map(Object.entries(initialStorage));
  const localStorage = {
    getItem(key) {
      return storageData.has(key) ? storageData.get(key) : null;
    },
    setItem(key, value) {
      storageData.set(key, String(value));
    },
    removeItem(key) {
      storageData.delete(key);
    },
    clear() {
      storageData.clear();
    },
  };

  const windowListeners = new Map();
  const document = {
    activeElement: null,
    getElementById(id) {
      return byId.get(id) || null;
    },
    querySelectorAll(selector) {
      if (selector === 'button') return buttons;
      return [];
    },
  };

  const windowObj = {
    addEventListener(type, fn) {
      if (!windowListeners.has(type)) windowListeners.set(type, []);
      windowListeners.get(type).push(fn);
    },
  };

  const context = {
    console,
    Math,
    Number,
    String,
    Boolean,
    JSON,
    parseFloat,
    parseInt,
    isFinite,
    isNaN,
    document,
    window: windowObj,
    localStorage,
  };
  context.globalThis = context;
  vm.createContext(context);

  const scriptSrcs = extractScriptSrcs(html);
  for (const src of scriptSrcs) {
    const code = fs.readFileSync(path.join(ROOT, src), 'utf8');
    vm.runInContext(code, context, { filename: src });
  }

  const buttonGrid = byId.get('buttonGrid');

  function findButton({ action, value, secondValue, secondaryLabel }) {
    return buttons.find((btn) => {
      if (action !== undefined && btn.dataset.action !== action) return false;
      if (value !== undefined && btn.dataset.value !== value) return false;
      if (secondValue !== undefined && btn.dataset.secondValue !== secondValue) return false;
      if (secondaryLabel !== undefined && btn.secondaryLabel !== secondaryLabel) return false;
      return true;
    });
  }

  function clickButton(btn) {
    assert.ok(btn, 'expected button to exist');
    buttonGrid.dispatchEvent('click', { target: btn });
  }

  const secondaryMap = {
    'P/Y': { secondValue: 'py' },
    'C/Y': { secondValue: 'cy' },
    BGN: { secondValue: 'bgn' },
    'CLR TVM': { secondValue: 'clr-tvm' },
    QUIT: { secondValue: 'quit' },
    SET: { secondValue: 'set' },
    DATA: { secondValue: 'data' },
    ICONV: { secondValue: 'iconv' },
    HYP: { secondValue: 'hyp' },
    'xP/Y': { secondValue: 'xpy' },
    K: { secondValue: 'k' },
    SIN: { secondValue: 'sin' },
    COS: { secondValue: 'cos' },
    TAN: { secondValue: 'tan' },
    'e^x': { secondValue: 'exp' },
    'x!': { secondValue: 'factorial' },
    nPr: { secondValue: 'npr' },
    nCr: { secondValue: 'ncr' },
    RAND: { secondValue: 'rand' },
    ANS: { secondValue: 'ans' },
    ROUND: { secondValue: 'round' },
    'CLR WORK': { secondValue: 'clrwork' },
    'Δ%': { secondValue: 'pctchange' },
    DATE: { secondValue: 'date' },
    AMORT: { secondValue: 'amort' },
    DEPR: { secondValue: 'dep' },
    BOND: { secondValue: 'bond' },
    BRKEVN: { secondValue: 'breakeven' },
    PROFIT: { secondValue: 'profit' },
    MEM: { secondValue: 'mem' },
    FORMAT: { secondValue: 'format' },
    RESET: { secondValue: 'reset' },
  };

  const primaryMap = {
    '+': { action: 'operator', value: '+' },
    '-': { action: 'operator', value: '-' },
    '*': { action: 'operator', value: '*' },
    '/': { action: 'operator', value: '/' },
    '=': { action: 'equals' },
    ENTER: { action: 'equals', secondValue: 'set' },
    '+/-': { action: 'sign' },
    'CE/C': { action: 'system', value: 'clear-entry' },
    'ON/OFF': { action: 'system', value: 'power' },
    DEL: { action: 'edit', value: 'del' },
    '↑': { action: 'edit', value: 'del' },
    '↓': { action: 'system', value: 'ins' },
    '→': { action: 'edit', value: 'backspace' },
    '(': { action: 'paren', value: 'open' },
    ')': { action: 'paren', value: 'close' },
    STO: { action: 'memory', value: 'sto' },
    RCL: { action: 'memory', value: 'mrc' },
    '%': { action: 'special', value: 'percent' },
    '√x': { action: 'special', value: 'sqrt' },
    'x²': { action: 'special', value: 'square' },
    '1/x': { action: 'special', value: 'inv' },
    LN: { action: 'special', value: 'ln' },
    'y^x': { action: 'func', value: 'xpowy' },
    '2ND': { action: 'toggle-second' },
    INV: { action: 'toggle-inv' },
    N: { action: 'func', value: 'n' },
    'I/Y': { action: 'func', value: 'iy' },
    PV: { action: 'func', value: 'pv' },
    PMT: { action: 'func', value: 'pmt' },
    FV: { action: 'func', value: 'fv' },
    CPT: { action: 'func', value: 'cpt' },
  };

  function pressKey(label) {
    if (/^[0-9.]+$/.test(label)) {
      for (const ch of label) {
        if (ch === '.') {
          clickButton(findButton({ action: 'decimal' }));
        } else {
          clickButton(findButton({ action: 'digit', value: ch }));
        }
      }
      return;
    }
    if (secondaryMap[label]) {
      clickButton(findButton(primaryMap['2ND']));
      clickButton(findButton(secondaryMap[label]));
      return;
    }
    const spec = primaryMap[label];
    assert.ok(spec, `unknown key ${label}`);
    clickButton(findButton(spec));
  }

  function enterNumber(numStr) {
    const negative = numStr.startsWith('-');
    const body = negative ? numStr.slice(1) : numStr;
    pressKey(body);
    if (negative) {
      pressKey('+/-');
    }
  }

  function pressPhysicalKey(key, extra = {}) {
    let defaultPrevented = false;
    const event = {
      key,
      ctrlKey: false,
      altKey: false,
      metaKey: false,
      preventDefault() {
        defaultPrevented = true;
      },
      ...extra,
    };
    for (const fn of windowListeners.get('keydown') || []) {
      fn(event);
    }
    return { defaultPrevented };
  }

  return {
    buttons,
    context,
    storageData,
    document,
    findButton,
    display: byId.get('display'),
    status: byId.get('statusText'),
    stored: byId.get('storedValues'),
    mode: byId.get('modeDisplay'),
    ann2nd: byId.get('ann-2nd'),
    annInv: byId.get('ann-inv'),
    annHyp: byId.get('ann-hyp'),
    pressKey,
    enterNumber,
    pressPhysicalKey,
  };
}

// --- Working keypad behaviour ---

test('digit entry replaces initial zero and builds multi-digit values', () => {
  const ui = createHarness();
  assert.equal(ui.display.textContent, '0');
  ui.pressKey('0');
  assert.equal(ui.display.textContent, '0');
  ui.pressKey('7');
  assert.equal(ui.display.textContent, '7');
  ui.pressKey('8');
  ui.pressKey('9');
  ui.pressKey('0');
  assert.equal(ui.display.textContent, '7890');
});

test('decimal point ignores duplicate dots and starts 0. after an operation', () => {
  const ui = createHarness();
  ui.pressKey('.');
  assert.equal(ui.display.textContent, '0.');
  ui.pressKey('.');
  assert.equal(ui.display.textContent, '0.');
  ui.pressKey('5');
  ui.pressKey('.');
  ui.pressKey('2');
  assert.equal(ui.display.textContent, '0.52');

  ui.pressKey('+');
  ui.pressKey('.');
  assert.equal(ui.display.textContent, '0.');
  ui.pressKey('4');
  ui.pressKey('8');
  ui.pressKey('=');
  assert.equal(ui.display.textContent, '1');
});

test('+/- toggles sign on non-zero numbers and leaves 0 unchanged', () => {
  const ui = createHarness();
  ui.pressKey('+/-');
  assert.equal(ui.display.textContent, '0');

  ui.enterNumber('42.5');
  assert.equal(ui.display.textContent, '42.5');
  ui.pressKey('+/-');
  assert.equal(ui.display.textContent, '-42.5');
  ui.pressKey('+/-');
  assert.equal(ui.display.textContent, '42.5');
});

test('chained arithmetic evaluates left to right (BA II Plus default Chn mode)', () => {
  const ui = createHarness();
  ui.enterNumber('2');
  ui.pressKey('+');
  ui.enterNumber('3');
  ui.pressKey('*');
  assert.equal(ui.display.textContent, '5');
  ui.enterNumber('4');
  ui.pressKey('=');
  assert.equal(ui.display.textContent, '20');

  // Subtraction, division, and ENTER key as equals
  ui.enterNumber('15');
  ui.pressKey('-');
  ui.enterNumber('3');
  ui.pressKey('/');
  assert.equal(ui.display.textContent, '12');
  ui.enterNumber('5');
  ui.pressKey('ENTER');
  assert.equal(ui.display.textContent, '2.4');
});

test('backspace deletes trailing digits down to 0 and ignores completed results', () => {
  const ui = createHarness();
  ui.enterNumber('123');
  ui.pressKey('DEL');
  assert.equal(ui.display.textContent, '12');
  ui.pressKey('DEL');
  assert.equal(ui.display.textContent, '1');
  ui.pressKey('DEL');
  assert.equal(ui.display.textContent, '0');
  ui.pressKey('DEL');
  assert.equal(ui.display.textContent, '0');

  // Completed result waits for new operand, so backspace does not truncate it
  ui.enterNumber('6');
  ui.pressKey('*');
  ui.enterNumber('7');
  ui.pressKey('=');
  assert.equal(ui.display.textContent, '42');
  ui.pressKey('DEL');
  assert.equal(ui.display.textContent, '42');
});

test('CE/C clears current entry while preserving pending operator; QUIT clears all', () => {
  const ui = createHarness();
  ui.enterNumber('5');
  ui.pressKey('+');
  ui.enterNumber('99');
  ui.pressKey('CE/C');
  assert.equal(ui.display.textContent, '0');
  ui.enterNumber('4');
  ui.pressKey('=');
  assert.equal(ui.display.textContent, '9');

  ui.enterNumber('5');
  ui.pressKey('+');
  ui.pressKey('QUIT');
  assert.equal(ui.display.textContent, '0');
  ui.enterNumber('4');
  ui.pressKey('=');
  assert.equal(ui.display.textContent, '4');
});

test('memory STO 0-9 stores and RCL 0-9 recalls values into calculations', () => {
  const ui = createHarness();
  ui.enterNumber('12.5');
  ui.pressKey('STO');
  ui.pressKey('0');
  ui.pressKey('CE/C');
  assert.equal(ui.display.textContent, '0');

  ui.enterNumber('4');
  ui.pressKey('STO');
  ui.pressKey('3');
  ui.pressKey('CE/C');

  ui.pressKey('RCL');
  ui.pressKey('0');
  assert.equal(ui.display.textContent, '12.5');

  ui.pressKey('CE/C');
  ui.enterNumber('3');
  ui.pressKey('*');
  ui.pressKey('RCL');
  ui.pressKey('0');
  ui.pressKey('+');
  ui.pressKey('RCL');
  ui.pressKey('3');
  ui.pressKey('=');
  assert.equal(ui.display.textContent, '41.5');
});

test('percent, square root, square, and reciprocal compute expected values on valid inputs', () => {
  const ui = createHarness();
  ui.enterNumber('50');
  ui.pressKey('%');
  assert.equal(ui.display.textContent, '0.5');

  ui.enterNumber('9');
  ui.pressKey('√x');
  assert.equal(ui.display.textContent, '3');

  ui.enterNumber('-4');
  ui.pressKey('x²');
  assert.equal(ui.display.textContent, '16');

  ui.enterNumber('4');
  ui.pressKey('1/x');
  assert.equal(ui.display.textContent, '0.25');
});

test('LN, e^x, and y^x compute expected values on valid inputs', () => {
  const ui = createHarness();
  ui.enterNumber('1');
  ui.pressKey('LN');
  assert.equal(ui.display.textContent, '0');

  ui.enterNumber('1');
  ui.pressKey('e^x');
  assert.equal(ui.display.textContent, '2.7182818285');
  ui.pressKey('LN');
  assert.equal(ui.display.textContent, '1');

  ui.enterNumber('2');
  ui.pressKey('y^x');
  ui.enterNumber('5');
  ui.pressKey('=');
  assert.equal(ui.display.textContent, '32');
});

test('SIN, COS, TAN in degrees and INV inverse trig variants', () => {
  const ui = createHarness();

  ui.enterNumber('30');
  ui.pressKey('SIN');
  assert.equal(ui.display.textContent, '0.5');

  ui.enterNumber('60');
  ui.pressKey('COS');
  assert.equal(ui.display.textContent, '0.5');

  ui.enterNumber('45');
  ui.pressKey('TAN');
  assert.equal(ui.display.textContent, '1');

  ui.enterNumber('0.5');
  ui.pressKey('INV');
  assert.ok(ui.annInv.classList.contains('active'));
  ui.pressKey('SIN');
  assert.equal(ui.display.textContent, '30');
  assert.ok(!ui.annInv.classList.contains('active'));

  ui.enterNumber('0.5');
  ui.pressKey('INV');
  ui.pressKey('COS');
  assert.equal(ui.display.textContent, '60');

  ui.enterNumber('1');
  ui.pressKey('INV');
  ui.pressKey('TAN');
  assert.equal(ui.display.textContent, '45');
});

test('x! factorial computes non-negative integer factorials', () => {
  const ui = createHarness();
  ui.enterNumber('0');
  ui.pressKey('x!');
  assert.equal(ui.display.textContent, '1');

  ui.enterNumber('5');
  ui.pressKey('x!');
  assert.equal(ui.display.textContent, '120');
});

test('RAND produces finite numbers within [0, 1]', () => {
  const ui = createHarness();
  for (let i = 0; i < 20; i++) {
    ui.pressKey('RAND');
    const val = Number(ui.display.textContent);
    assert.ok(Number.isFinite(val), `expected finite random number, got ${ui.display.textContent}`);
    assert.ok(val >= 0 && val <= 1, `expected RAND in [0, 1], got ${val}`);
  }
});

test('ANS recalls the previous = result for display and further arithmetic', () => {
  const ui = createHarness();
  ui.enterNumber('6');
  ui.pressKey('+');
  ui.enterNumber('7');
  ui.pressKey('=');
  assert.equal(ui.display.textContent, '13');

  ui.pressKey('CE/C');
  assert.equal(ui.display.textContent, '0');
  ui.pressKey('ANS');
  assert.equal(ui.display.textContent, '13');

  ui.pressKey('*');
  ui.enterNumber('2');
  ui.pressKey('=');
  assert.equal(ui.display.textContent, '26');
});

test('physical keyboard keydown drives digits, operators, equals, backspace, and Escape', () => {
  const ui = createHarness();

  const d1 = ui.pressPhysicalKey('1');
  assert.equal(d1.defaultPrevented, true);
  ui.pressPhysicalKey('2');
  ui.pressPhysicalKey('.');
  ui.pressPhysicalKey('5');
  assert.equal(ui.display.textContent, '12.5');

  ui.pressPhysicalKey('Backspace');
  assert.equal(ui.display.textContent, '12.');

  ui.pressPhysicalKey('5');
  ui.pressPhysicalKey('*');
  ui.pressPhysicalKey('4');
  ui.pressPhysicalKey('Enter');
  assert.equal(ui.display.textContent, '50');

  ui.pressPhysicalKey('+');
  ui.pressPhysicalKey('7');
  ui.pressPhysicalKey('=');
  assert.equal(ui.display.textContent, '57');

  ui.pressPhysicalKey('Escape');
  assert.equal(ui.display.textContent, '0');

  // Modifier keys and focused form elements are ignored
  ui.pressPhysicalKey('9', { ctrlKey: true });
  assert.equal(ui.display.textContent, '0');
  ui.document.activeElement = { tagName: 'INPUT' };
  ui.pressPhysicalKey('9');
  assert.equal(ui.display.textContent, '0');
});

// --- Error handling, scientific operators, grouping, and system worksheets ---

test('division by zero shows Error and clears on next key', () => {
  const ui = createHarness();
  ui.enterNumber('6');
  ui.pressKey('/');
  ui.enterNumber('0');
  ui.pressKey('=');
  assert.equal(ui.display.textContent, 'Error');

  ui.pressKey('5');
  assert.equal(ui.display.textContent, '5');
});

test('square root of a negative number shows Error', () => {
  const ui = createHarness();
  ui.enterNumber('-9');
  ui.pressKey('√x');
  assert.equal(ui.display.textContent, 'Error');
});

test('reciprocal 1/x of zero shows Error', () => {
  const ui = createHarness();
  ui.enterNumber('0');
  ui.pressKey('1/x');
  assert.equal(ui.display.textContent, 'Error');
});

test('LN of zero or a negative number shows Error', () => {
  const ui = createHarness();
  ui.enterNumber('0');
  ui.pressKey('LN');
  assert.equal(ui.display.textContent, 'Error');

  ui.enterNumber('-5');
  ui.pressKey('LN');
  assert.equal(ui.display.textContent, 'Error');
});

test('factorial allows up to 69! and shows Error for negative, non-integer, or > 69', () => {
  const ui = createHarness();
  ui.enterNumber('-3');
  ui.pressKey('x!');
  assert.equal(ui.display.textContent, 'Error');

  ui.enterNumber('3.5');
  ui.pressKey('x!');
  assert.equal(ui.display.textContent, 'Error');

  ui.enterNumber('69');
  ui.pressKey('x!');
  assert.notEqual(ui.display.textContent, 'Error');
  assert.ok(Number.isFinite(Number(ui.display.textContent)));

  ui.enterNumber('70');
  ui.pressKey('x!');
  assert.equal(ui.display.textContent, 'Error');
});

test('INV SIN and INV COS outside [-1, 1] show Error instead of NaN', () => {
  const ui = createHarness();
  ui.enterNumber('2');
  ui.pressKey('INV');
  ui.pressKey('SIN');
  assert.equal(ui.display.textContent, 'Error');

  ui.enterNumber('-1.5');
  ui.pressKey('INV');
  ui.pressKey('COS');
  assert.equal(ui.display.textContent, 'Error');
});

test('fractional power of a negative base and overflow never show NaN or Infinity', () => {
  const ui = createHarness();
  ui.enterNumber('-2');
  ui.pressKey('y^x');
  ui.enterNumber('0.5');
  ui.pressKey('=');
  assert.equal(ui.display.textContent, 'Error');

  ui.enterNumber('1000');
  ui.pressKey('e^x');
  assert.equal(ui.display.textContent, 'Error');
});

test('nPr and nCr work as binary keypad operators (n, 2ND nPr/nCr, r, =)', () => {
  const ui = createHarness();
  ui.enterNumber('5');
  ui.pressKey('nPr');
  ui.enterNumber('2');
  ui.pressKey('=');
  assert.equal(ui.display.textContent, '20');

  ui.enterNumber('5');
  ui.pressKey('nCr');
  ui.enterNumber('2');
  ui.pressKey('=');
  assert.equal(ui.display.textContent, '10');

  ui.enterNumber('3');
  ui.pressKey('nCr');
  ui.enterNumber('5');
  ui.pressKey('=');
  assert.equal(ui.display.textContent, 'Error');
});

test('parentheses ( and ) group sub-expressions up to 15 levels in chain mode', () => {
  const ui = createHarness();
  ui.enterNumber('2');
  ui.pressKey('*');
  ui.pressKey('(');
  ui.enterNumber('3');
  ui.pressKey('+');
  ui.enterNumber('4');
  ui.pressKey(')');
  ui.pressKey('=');
  assert.equal(ui.display.textContent, '14');

  // Nested parentheses with chain mode
  ui.pressKey('(');
  ui.enterNumber('2');
  ui.pressKey('+');
  ui.enterNumber('3');
  ui.pressKey(')');
  ui.pressKey('*');
  ui.pressKey('(');
  ui.enterNumber('4');
  ui.pressKey('+');
  ui.pressKey('(');
  ui.enterNumber('1');
  ui.pressKey('+');
  ui.enterNumber('2');
  ui.pressKey(')');
  ui.pressKey(')');
  ui.pressKey('=');
  assert.equal(ui.display.textContent, '35');

  // Up to 15 levels allowed; 16th level triggers Error
  for (let i = 0; i < 15; i++) {
    ui.pressKey('(');
  }
  ui.enterNumber('7');
  for (let i = 0; i < 15; i++) {
    ui.pressKey(')');
  }
  assert.equal(ui.display.textContent, '7');

  for (let i = 0; i < 16; i++) {
    ui.pressKey('(');
  }
  assert.equal(ui.display.textContent, 'Error');
});

test('2ND xP/Y multiplies the display by P/Y, which can then be stored in N', () => {
  const ui = createHarness();
  ui.enterNumber('12');
  ui.pressKey('P/Y');
  ui.enterNumber('30');
  ui.pressKey('xP/Y');
  assert.equal(ui.display.textContent, '360');
  assert.match(ui.stored.textContent, /\bN=0\b/);

  ui.pressKey('N');
  assert.match(ui.stored.textContent, /\bN=360\b/);
});

test('2ND K stores a constant operator and repeats it on =', () => {
  const ui = createHarness();
  ui.enterNumber('5');
  ui.pressKey('+');
  ui.enterNumber('10');
  ui.pressKey('K');
  ui.enterNumber('3');
  ui.pressKey('=');
  assert.equal(ui.display.textContent, '13');

  ui.pressKey('=');
  assert.equal(ui.display.textContent, '23');

  ui.enterNumber('7');
  ui.pressKey('=');
  assert.equal(ui.display.textContent, '17');

  // Toggle K off
  ui.pressKey('K');
  ui.enterNumber('4');
  ui.pressKey('=');
  assert.equal(ui.display.textContent, '4');
});

test('2ND HYP enables hyperbolic trig functions (sinh, cosh, tanh) and INV+HYP inverses', () => {
  const ui = createHarness();
  ui.enterNumber('0');
  ui.pressKey('HYP');
  assert.ok(ui.annHyp.classList.contains('active'));
  ui.pressKey('COS');
  assert.equal(ui.display.textContent, '1');

  ui.enterNumber('1');
  ui.pressKey('SIN');
  assert.equal(ui.display.textContent, String(Math.round((Math.sinh(1) + Number.EPSILON) * 1e10) / 1e10));

  ui.enterNumber('0');
  ui.pressKey('TAN');
  assert.equal(ui.display.textContent, '0');

  // INV + HYP inverse hyperbolic
  ui.enterNumber('1');
  ui.pressKey('INV');
  ui.pressKey('COS');
  assert.equal(ui.display.textContent, '0');

  ui.enterNumber('0');
  ui.pressKey('INV');
  ui.pressKey('SIN');
  assert.equal(ui.display.textContent, '0');

  ui.enterNumber('0.5');
  ui.pressKey('INV');
  ui.pressKey('TAN');
  assert.equal(ui.display.textContent, String(Math.round((Math.atanh(0.5) + Number.EPSILON) * 1e10) / 1e10));

  // Domain error for acosh(< 1) and atanh(>= 1)
  ui.enterNumber('0.5');
  ui.pressKey('INV');
  ui.pressKey('COS');
  assert.equal(ui.display.textContent, 'Error');

  ui.enterNumber('1');
  ui.pressKey('INV');
  ui.pressKey('TAN');
  assert.equal(ui.display.textContent, 'Error');
});

test('right arrow key acts as backspace on current entry; up/down outside worksheet are harmless', () => {
  const ui = createHarness();
  ui.enterNumber('123');
  ui.pressKey('→');
  assert.equal(ui.display.textContent, '12');

  // Physical ArrowRight also backspaces
  ui.pressPhysicalKey('ArrowRight');
  assert.equal(ui.display.textContent, '1');

  // Up/down outside worksheet do not corrupt value or enter Error
  ui.pressKey('↓');
  assert.equal(ui.display.textContent, '1');
  ui.pressKey('↑');
  assert.equal(ui.display.textContent, '0');
});

test('MEM worksheet (2ND 0) manages M0-M9 registers and syncs with STO/RCL and localStorage', () => {
  const ui = createHarness();
  ui.enterNumber('42.5');
  ui.pressKey('STO');
  ui.pressKey('2');

  ui.pressKey('MEM');
  assert.equal(ui.mode.textContent, 'Mode: MEM');
  assert.equal(ui.display.textContent, 'M0= 0');

  ui.pressKey('↓');
  ui.enterNumber('99');
  ui.pressKey('ENTER');
  assert.equal(ui.display.textContent, 'M1= 99');

  ui.pressKey('↓');
  assert.equal(ui.display.textContent, 'M2= 42.5');

  ui.pressKey('QUIT');
  ui.pressKey('RCL');
  ui.pressKey('1');
  assert.equal(ui.display.textContent, '99');

  const savedRaw = ui.storageData.get('financekey_worksheets_data');
  assert.ok(savedRaw);
  const reloaded = createHarness({ financekey_worksheets_data: savedRaw });
  reloaded.pressKey('RCL');
  reloaded.pressKey('2');
  assert.equal(reloaded.display.textContent, '42.5');
});

test('FORMAT worksheet (2ND .) configures DEC 0-9 display precision while keeping full precision internally', () => {
  const ui = createHarness();

  // Default DEC is 9 (floating)
  ui.pressKey('FORMAT');
  assert.equal(ui.mode.textContent, 'Mode: FORMAT');
  assert.equal(ui.display.textContent, 'DEC= 9');

  // Invalid DEC shows Error
  ui.enterNumber('10');
  ui.pressKey('ENTER');
  assert.equal(ui.display.textContent, 'Error');

  // Set DEC = 2
  ui.enterNumber('2');
  ui.pressKey('ENTER');
  assert.equal(ui.display.textContent, 'DEC= 2');
  ui.pressKey('QUIT');

  // Display shows 2 decimals, internal arithmetic keeps full precision
  ui.enterNumber('1');
  ui.pressKey('/');
  ui.enterNumber('3');
  ui.pressKey('=');
  assert.equal(ui.display.textContent, '0.33');

  ui.pressKey('*');
  ui.enterNumber('3');
  ui.pressKey('=');
  assert.equal(ui.display.textContent, '1.00');

  // Persists in localStorage
  const savedRaw = ui.storageData.get('financekey_worksheets_data');
  const reloaded = createHarness({ financekey_worksheets_data: savedRaw });
  reloaded.pressKey('FORMAT');
  assert.equal(reloaded.display.textContent, 'DEC= 2');
});

test('RESET (2ND +/-) prompts for ENTER confirmation and clears everything including localStorage', () => {
  const ui = createHarness();
  ui.enterNumber('12');
  ui.pressKey('P/Y');
  ui.enterNumber('500');
  ui.pressKey('PV');
  ui.enterNumber('77');
  ui.pressKey('STO');
  ui.pressKey('0');
  ui.pressKey('FORMAT');
  ui.enterNumber('2');
  ui.pressKey('ENTER');
  ui.pressKey('QUIT');

  // Cancelling RESET preserves data
  ui.pressKey('RESET');
  assert.equal(ui.display.textContent, 'RST ?');
  ui.pressKey('CE/C');
  ui.pressKey('RCL');
  ui.pressKey('0');
  assert.equal(ui.display.textContent, '77.00');

  // Confirming RESET with ENTER clears TVM, worksheets, memory, FORMAT, and localStorage
  ui.pressKey('RESET');
  assert.equal(ui.display.textContent, 'RST ?');
  ui.pressKey('ENTER');
  assert.equal(ui.display.textContent, '0');
  assert.match(ui.stored.textContent, /\bPV=0\b/);
  assert.match(ui.stored.textContent, /\bP\/Y=1\b/);
  assert.equal(ui.storageData.get('financekey_tvm_registers'), undefined);
  assert.equal(ui.storageData.get('financekey_worksheets_data'), undefined);

  ui.pressKey('RCL');
  ui.pressKey('0');
  assert.equal(ui.display.textContent, '0');
  ui.pressKey('FORMAT');
  assert.equal(ui.display.textContent, 'DEC= 9');
});

test('2ND SET outside a worksheet leaves state intact', () => {
  const ui = createHarness();
  ui.enterNumber('123');
  ui.pressKey('SET');
  assert.equal(ui.display.textContent, '123');
  assert.equal(ui.mode.textContent, 'Mode: BASIC');
});

test('remaining 2ND worksheet keys (ICONV, DATE, Δ%, AMORT, DEPR, BOND, BRKEVN, PROFIT) wire to full worksheets', () => {
  const ui = createHarness();

  const dateBtn = ui.findButton({ secondaryLabel: 'DATE' });
  assert.equal(dateBtn.dataset.secondAction, 'func');
  assert.equal(dateBtn.dataset.secondValue, 'date');

  const deltaBtn = ui.findButton({ secondaryLabel: '&Delta;%' });
  assert.equal(deltaBtn.dataset.secondAction, 'func');
  assert.equal(deltaBtn.dataset.secondValue, 'pctchange');

  const expectedModes = [
    ['ICONV', 'Mode: ICONV', 'NOM= 0'],
    ['DATE', 'Mode: DATE', 'DT1= 12.3190'],
    ['Δ%', 'Mode: Δ%', 'OLD= 0'],
    ['AMORT', 'Mode: AMORT', 'P1= 1'],
    ['DEPR', 'Mode: DEPR', 'METHOD= SL'],
    ['BOND', 'Mode: BOND', 'SDT= 12.3190'],
    ['BRKEVN', 'Mode: BRKEVN', 'FC= 0'],
    ['PROFIT', 'Mode: PROFIT', 'CST= 0'],
  ];

  for (const [key, modeText, firstRowText] of expectedModes) {
    ui.pressKey(key);
    assert.equal(ui.mode.textContent, modeText);
    assert.equal(ui.display.textContent, firstRowText);
    ui.pressKey('QUIT');
    assert.equal(ui.mode.textContent, 'Mode: BASIC');
  }
});
