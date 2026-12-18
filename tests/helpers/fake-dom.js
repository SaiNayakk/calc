const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.join(__dirname, '..', '..');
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
  const attributes = new Map(Object.entries(attrs));
  const dataset = {};
  for (const [k, v] of Object.entries(attrs)) {
    if (k.startsWith('data-')) {
      dataset[camelCaseAttr(k)] = v;
    }
  }
  return {
    tagName: tagName.toUpperCase(),
    id: attrs.id || '',
    dataset,
    textContent: '',
    classList: makeClassList((attrs.class || '').split(/\s+/).filter(Boolean)),
    getAttribute(name) {
      return attributes.has(name) ? attributes.get(name) : null;
    },
    setAttribute(name, value) {
      attributes.set(name, String(value));
    },
    hasAttribute(name) {
      return attributes.has(name);
    },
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
    'srAnnouncement',
    'annunciatorStatus',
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
    dispatchEvent(type, event) {
      for (const fn of windowListeners.get(type) || []) {
        fn(event);
      }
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
    setTimeout(fn, ms) {
      const id = setTimeout(fn, ms);
      if (id && typeof id.unref === 'function') id.unref();
      return id;
    },
    clearTimeout,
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
      CF: { action: 'func', value: 'cf' },
      NPV: { action: 'func', value: 'npv' },
      IRR: { action: 'func', value: 'irr' },
      ENTER: { action: 'equals', secondValue: 'set' },
      '=': { action: 'equals', secondValue: 'ans' },
      '↑': { action: 'edit', value: 'del' },
      UP: { action: 'edit', value: 'del' },
      '↓': { action: 'system', value: 'ins' },
      DOWN: { action: 'system', value: 'ins' },
      '2ND': { action: 'toggle-second' },
      'P/Y': { secondValue: 'py' },
      'C/Y': { secondValue: 'cy' },
      BGN: { secondValue: 'bgn' },
      'CLR TVM': { secondValue: 'clr-tvm' },
      QUIT: { secondValue: 'quit' },
      SET: { secondValue: 'set' },
      'CLR WORK': { secondValue: 'clrwork' },
      DATA: { secondValue: 'data' },
      STAT: { secondValue: 'stats' },
      AMORT: { secondValue: 'amort' },
      DEPR: { secondValue: 'dep' },
      BOND: { secondValue: 'bond' },
      DATE: { secondValue: 'date' },
      BRKEVN: { secondValue: 'breakeven' },
      PROFIT: { secondValue: 'profit' },
      'Δ%': { secondValue: 'pctchange' },
      ICONV: { secondValue: 'iconv' },
      MEM: { secondValue: 'mem' },
      FORMAT: { secondValue: 'format' },
      RESET: { secondValue: 'reset' },
      'CE/C': { action: 'system', value: 'clear-entry' },
      '+/-': { action: 'sign' },
    };
    const secondKeys = [
      'P/Y',
      'C/Y',
      'BGN',
      'CLR TVM',
      'QUIT',
      'SET',
      'CLR WORK',
      'DATA',
      'STAT',
      'AMORT',
      'DEPR',
      'BOND',
      'DATE',
      'BRKEVN',
      'PROFIT',
      'Δ%',
      'ICONV',
      'MEM',
      'FORMAT',
      'RESET',
    ];
    if (secondKeys.includes(label)) {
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

  function pressKeyboard(key) {
    windowObj.dispatchEvent('keydown', {
      key,
      preventDefault() {},
    });
  }

  return {
    scriptSrcs,
    context,
    storageData,
    display: byId.get('display'),
    status: byId.get('statusText'),
    stored: byId.get('storedValues'),
    mode: byId.get('modeDisplay'),
    annBgn: byId.get('ann-bgn'),
    annCpt: byId.get('ann-cpt'),
    ann2nd: byId.get('ann-2nd'),
    secondKey: byId.get('secondKey'),
    invKey: byId.get('invKey'),
    announcement: byId.get('srAnnouncement'),
    annunciatorStatus: byId.get('annunciatorStatus'),
    pressKey,
    enterNumber,
    pressKeyboard,
  };
}

module.exports = {
  html,
  extractScriptSrcs,
  createHarness,
};
