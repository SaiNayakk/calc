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
    const primaryMatch = inner.match(/<span class="label-primary">([\s\S]*?)<\/span>/);
    const secondaryMatch = inner.match(/<span class="label-secondary">([\s\S]*?)<\/span>/);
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
    'xP/Y': { secondValue: 'xP/Y mode' },
    K: { secondValue: 'K mode' },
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
    'Δ%': { secondaryLabel: '&Delta;%' },
    DATE: { secondaryLabel: 'DATE' },
    MEM: { secondaryLabel: 'MEM' },
    FORMAT: { secondaryLabel: 'FORMAT' },
    RESET: { secondaryLabel: 'RESET' },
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
    '→': { action: 'status', value: 'Right arrow' },
    '(': { action: 'status', value: 'Open parenthesis' },
    ')': { action: 'status', value: 'Close parenthesis' },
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

test('memory STO stores and RCL recalls a value into calculations', () => {
  const ui = createHarness();
  ui.enterNumber('12.5');
  ui.pressKey('STO');
  ui.pressKey('CE/C');
  assert.equal(ui.display.textContent, '0');

  ui.pressKey('RCL');
  assert.equal(ui.display.textContent, '12.5');

  ui.pressKey('CE/C');
  ui.enterNumber('3');
  ui.pressKey('*');
  ui.pressKey('RCL');
  ui.pressKey('=');
  assert.equal(ui.display.textContent, '37.5');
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

// --- Currently incorrect / unimplemented behaviours compared to a real financial calculator ---

test(
  'division by zero shows Error instead of returning 0',
  { todo: 'Division by zero currently returns 0 instead of Error' },
  () => {
    const ui = createHarness();
    ui.enterNumber('6');
    ui.pressKey('/');
    ui.enterNumber('0');
    ui.pressKey('=');
    assert.equal(ui.display.textContent, 'Error');
  }
);

test(
  'square root of a negative number shows Error instead of returning 0',
  { todo: 'Square root of a negative number currently returns 0 instead of Error' },
  () => {
    const ui = createHarness();
    ui.enterNumber('-9');
    ui.pressKey('√x');
    assert.equal(ui.display.textContent, 'Error');
  }
);

test(
  'reciprocal 1/x of zero shows Error instead of returning 0',
  { todo: 'Reciprocal (1/x) of 0 currently returns 0 instead of Error' },
  () => {
    const ui = createHarness();
    ui.enterNumber('0');
    ui.pressKey('1/x');
    assert.equal(ui.display.textContent, 'Error');
  }
);

test(
  'LN of zero or a negative number shows Error instead of returning 0',
  { todo: 'LN of 0 or a negative number currently returns 0 instead of Error' },
  () => {
    const ui = createHarness();
    ui.enterNumber('0');
    ui.pressKey('LN');
    assert.equal(ui.display.textContent, 'Error');

    ui.enterNumber('-5');
    ui.pressKey('LN');
    assert.equal(ui.display.textContent, 'Error');
  }
);

test(
  'factorial of negative or non-integer input shows Error',
  { todo: 'x! currently returns 0 for negatives and floors non-integers instead of showing Error' },
  () => {
    const ui = createHarness();
    ui.enterNumber('-3');
    ui.pressKey('x!');
    assert.equal(ui.display.textContent, 'Error');

    ui.enterNumber('3.5');
    ui.pressKey('x!');
    assert.equal(ui.display.textContent, 'Error');
  }
);

test(
  'INV SIN and INV COS outside [-1, 1] show Error instead of NaN',
  { todo: 'Out-of-domain INV SIN/COS currently displays NaN instead of Error' },
  () => {
    const ui = createHarness();
    ui.enterNumber('2');
    ui.pressKey('INV');
    ui.pressKey('SIN');
    assert.equal(ui.display.textContent, 'Error');
  }
);

test(
  'fractional power of a negative base shows Error instead of NaN',
  { todo: 'Negative base with fractional exponent currently displays NaN instead of Error' },
  () => {
    const ui = createHarness();
    ui.enterNumber('-2');
    ui.pressKey('y^x');
    ui.enterNumber('0.5');
    ui.pressKey('=');
    assert.equal(ui.display.textContent, 'Error');
  }
);

test(
  'nPr and nCr work as binary keypad operators (n, 2ND nPr/nCr, r, =)',
  { todo: 'nPr/nCr currently evaluate immediately against state.previous instead of waiting for r and =' },
  () => {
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
  }
);

test(
  'memory m+ and m- actions are reachable from the keypad',
  { todo: 'm+ and m- actions exist in app.js but have no buttons on the keypad' },
  () => {
    const ui = createHarness();
    assert.ok(ui.findButton({ action: 'memory', value: 'm+' }));
    assert.ok(ui.findButton({ action: 'memory', value: 'm-' }));
  }
);

test(
  'parentheses ( and ) group sub-expressions instead of only setting status',
  { todo: 'Parenthesis keys currently only set a status message and do not group expressions' },
  () => {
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
  }
);

test(
  '2ND xP/Y multiplies the display by P/Y and stores the result in N',
  { todo: 'xP/Y currently only sets a status message instead of storing value * P/Y into N' },
  () => {
    const ui = createHarness();
    ui.enterNumber('12');
    ui.pressKey('P/Y');
    ui.enterNumber('30');
    ui.pressKey('xP/Y');
    assert.equal(ui.display.textContent, '360');
    assert.match(ui.stored.textContent, /\bN=360\b/);
  }
);

test(
  '2ND K stores a constant operator instead of only setting status',
  { todo: 'K mode key currently only sets a status message' },
  () => {
    const ui = createHarness();
    ui.enterNumber('5');
    ui.pressKey('+');
    ui.enterNumber('10');
    ui.pressKey('K');
    ui.enterNumber('3');
    ui.pressKey('=');
    assert.equal(ui.display.textContent, '13');
  }
);

test(
  '2ND HYP enables hyperbolic trig functions (sinh, cosh, tanh)',
  { todo: 'HYP toggles state.hyp and its annunciator, but SIN/COS/TAN ignore state.hyp' },
  () => {
    const ui = createHarness();
    ui.enterNumber('0');
    ui.pressKey('HYP');
    assert.ok(ui.annHyp.classList.contains('active'));
    ui.pressKey('COS');
    assert.equal(ui.display.textContent, '1');

    ui.enterNumber('1');
    ui.pressKey('SIN');
    assert.equal(ui.display.textContent, String(Math.round((Math.sinh(1) + Number.EPSILON) * 1e10) / 1e10));
  }
);

test(
  'right arrow key acts as backspace on current entry',
  { todo: 'Right arrow currently only sets a status message while up arrow performs backspace' },
  () => {
    const ui = createHarness();
    ui.enterNumber('123');
    ui.pressKey('→');
    assert.equal(ui.display.textContent, '12');
  }
);

test(
  '2ND secondary utility and worksheet keys (SET, DATA, ICONV, DATE, MEM, FORMAT, RESET, Δ%) perform their functions instead of falling through or setting status only',
  { todo: 'SET/DATA/ICONV/INS only set status, DATE/MEM/FORMAT/RESET lack data-second-action, and Δ% invokes percent' },
  () => {
    const ui = createHarness();
    assert.ok(ui.findButton({ secondaryLabel: 'DATE' }).dataset.secondAction);
    assert.ok(ui.findButton({ secondaryLabel: 'MEM' }).dataset.secondAction);
    assert.ok(ui.findButton({ secondaryLabel: 'FORMAT' }).dataset.secondAction);
    assert.ok(ui.findButton({ secondaryLabel: 'RESET' }).dataset.secondAction);
  }
);
