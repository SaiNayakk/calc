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

  for (const id of ['display', 'statusText', 'storedValues', 'modeDisplay', 'secondKey', 'invKey', 'buttonGrid', 'ann-2nd', 'ann-bgn', 'ann-inv', 'ann-hyp', 'ann-cpt']) {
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

  function findButton({ action, value, secondValue }) {
    return buttons.find((btn) => {
      if (action !== undefined && btn.dataset.action !== action) return false;
      if (value !== undefined && btn.dataset.value !== value) return false;
      if (secondValue !== undefined && btn.dataset.secondValue !== secondValue) return false;
      return true;
    });
  }

  function clickButton(btn) {
    assert.ok(btn, 'expected button to exist');
    buttonGrid.dispatchEvent('click', { target: btn });
  }

  function pressKey(label) {
    if (/^[0-9.]$/.test(label)) {
      for (const ch of label) {
        if (ch === '.') {
          clickButton(findButton({ action: 'decimal' }));
        } else {
          clickButton(findButton({ action: 'digit', value: ch }));
        }
      }
      return;
    }
    const map = {
      N: { action: 'func', value: 'n' },
      'I/Y': { action: 'func', value: 'iy' },
      PV: { action: 'func', value: 'pv' },
      PMT: { action: 'func', value: 'pmt' },
      FV: { action: 'func', value: 'fv' },
      CPT: { action: 'func', value: 'cpt' },
      '2ND': { action: 'toggle-second' },
      'P/Y': { secondValue: 'py' },
      'C/Y': { secondValue: 'cy' },
      BGN: { secondValue: 'bgn' },
      'CLR TVM': { secondValue: 'clr-tvm' },
      'CE/C': { action: 'system', value: 'clear-entry' },
      '+/-': { action: 'sign' },
    };
    if (['P/Y', 'C/Y', 'BGN', 'CLR TVM'].includes(label)) {
      clickButton(findButton(map['2ND']));
      clickButton(findButton(map[label]));
      return;
    }
    const spec = map[label];
    assert.ok(spec, `unknown key ${label}`);
    clickButton(findButton(spec));
  }

  function enterNumber(numStr) {
    const negative = numStr.startsWith('-');
    const digits = negative ? numStr.slice(1) : numStr;
    for (const ch of digits) {
      pressKey(ch);
    }
    if (negative) {
      pressKey('+/-');
    }
  }

  return {
    scriptSrcs,
    context,
    storageData,
    display: byId.get('display'),
    status: byId.get('statusText'),
    stored: byId.get('storedValues'),
    annBgn: byId.get('ann-bgn'),
    pressKey,
    enterNumber,
  };
}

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

  assert.equal(ui.display.textContent, '-1199.1010503055');
  assert.ok(Math.abs(Number(ui.display.textContent) - (-1199.1010503)) < 1e-7);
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
  assert.equal(bgnPayment, '-1193.1353734383');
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

  assert.equal(ui.display.textContent, '-639.8066236767');
  assert.match(ui.stored.textContent, /\bP\/Y=12\b/);
  assert.match(ui.stored.textContent, /\bC\/Y=2\b/);

  const savedRaw = ui.storageData.get('financekey_tvm_registers');
  assert.ok(savedRaw);
  assert.equal(JSON.parse(savedRaw).CY, 2);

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
