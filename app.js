const displayEl = document.getElementById('display');
const statusEl = document.getElementById('statusText');
const storedEl = document.getElementById('storedValues');
const modeEl = document.getElementById('modeDisplay');
const secondKey = document.getElementById('secondKey');

const state = {
  current: '0',
  waitingForOperand: false,
  operator: null,
  previous: null,
  memory: 0,
  mode: 'BASIC',
  second: false,
  inv: false,
  hyp: false,
  cptMode: false,
  cptFlash: false,
  error: false,
  tvm: { N: 0, IY: 0, PV: 0, PMT: 0, FV: 0, PY: 1, CY: 1, BGN: false },
  worksheet: null,
  worksheets: {},
  lastCptTarget: null,
  lastAnswer: 0,
};

const TVM_STORAGE_KEY = 'financekey_tvm_registers';
const WORKSHEETS_STORAGE_KEY = 'financekey_worksheets_data';

// Map key commands (from data-value / data-second-value) to registered worksheet IDs.
const WORKSHEET_TRIGGERS = {
  cf: 'CF',
  npv: 'NPV',
  irr: 'IRR',
  data: 'DATA',
  stats: 'STAT',
};

let cptFlashTimer = null;

function getWorksheetRegistry() {
  if (typeof WORKSHEETS !== 'undefined') return WORKSHEETS;
  if (typeof FinanceKey !== 'undefined' && FinanceKey.WORKSHEETS) return FinanceKey.WORKSHEETS;
  return {};
}

function getWorksheetStateKey(def) {
  return def.stateKey || def.id.toLowerCase();
}

function ensureWorksheetState(def) {
  const key = getWorksheetStateKey(def);
  if (!state.worksheets[key]) {
    state.worksheets[key] = typeof def.initState === 'function' ? def.initState() : {};
  }
  return state.worksheets[key];
}

function saveWorksheets() {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(WORKSHEETS_STORAGE_KEY, JSON.stringify(state.worksheets));
    }
  } catch (err) {
    // Ignore storage write errors in restricted environments
  }
}

function loadWorksheets() {
  const registry = getWorksheetRegistry();
  const seenKeys = new Set();
  for (const def of Object.values(registry)) {
    const key = getWorksheetStateKey(def);
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);
    state.worksheets[key] = typeof def.initState === 'function' ? def.initState() : {};
  }

  try {
    if (typeof localStorage !== 'undefined') {
      const saved = localStorage.getItem(WORKSHEETS_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === 'object') {
          const loadedKeys = new Set();
          for (const def of Object.values(registry)) {
            const key = getWorksheetStateKey(def);
            if (loadedKeys.has(key)) continue;
            loadedKeys.add(key);
            if (parsed[key] && typeof parsed[key] === 'object') {
              if (typeof def.loadState === 'function') {
                state.worksheets[key] = def.loadState(parsed[key]);
              } else {
                state.worksheets[key] = Object.assign({}, state.worksheets[key], parsed[key]);
              }
            }
          }
        }
      }
    }
  } catch (err) {
    // Ignore storage parse errors
  }
}

function saveTVM() {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(TVM_STORAGE_KEY, JSON.stringify(state.tvm));
    }
  } catch (err) {
    // Ignore storage write errors in restricted environments
  }
}

function loadTVM() {
  try {
    if (typeof localStorage !== 'undefined') {
      const saved = localStorage.getItem(TVM_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === 'object') {
          for (const key of ['N', 'IY', 'PV', 'PMT', 'FV', 'PY']) {
            if (typeof parsed[key] === 'number' && Number.isFinite(parsed[key])) {
              state.tvm[key] = parsed[key];
            }
          }
          if (typeof parsed.CY === 'number' && Number.isFinite(parsed.CY) && parsed.CY > 0) {
            state.tvm.CY = parsed.CY;
          } else {
            state.tvm.CY = state.tvm.PY;
          }
          if (typeof parsed.BGN === 'boolean') {
            state.tvm.BGN = parsed.BGN;
          }
        }
      }
    }
  } catch (err) {
    // Ignore storage parse errors
  }
}

function clearCptFlash() {
  if (cptFlashTimer !== null && typeof clearTimeout === 'function') {
    clearTimeout(cptFlashTimer);
    cptFlashTimer = null;
  }
  state.cptFlash = false;
}

function flashCptAnnunciator() {
  clearCptFlash();
  state.cptFlash = true;
  if (typeof setTimeout === 'function') {
    cptFlashTimer = setTimeout(() => {
      cptFlashTimer = null;
      state.cptFlash = false;
      updateAnnunciators();
    }, 600);
  }
}

function updateAnnunciators() {
  const ann2nd = document.getElementById('ann-2nd');
  const annBgn = document.getElementById('ann-bgn');
  const annInv = document.getElementById('ann-inv');
  const annHyp = document.getElementById('ann-hyp');
  const annCpt = document.getElementById('ann-cpt');

  if (ann2nd) ann2nd.classList.toggle('active', Boolean(state.second));
  if (annBgn) annBgn.classList.toggle('active', Boolean(state.tvm.BGN));
  if (annInv) annInv.classList.toggle('active', Boolean(state.inv));
  if (annHyp) annHyp.classList.toggle('active', Boolean(state.hyp));
  if (annCpt) annCpt.classList.toggle('active', Boolean(state.cptMode || state.cptFlash));
}

function formatWorksheetValue(value) {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' && Number.isFinite(value)) return String(round(value));
  return '0';
}

function getActiveWorksheetContext() {
  if (!state.worksheet) return null;
  const registry = getWorksheetRegistry();
  const def = registry[state.worksheet.id];
  if (!def) return null;
  const wsState = ensureWorksheetState(def);
  const rows = def.rows(wsState, state);
  if (!rows || rows.length === 0) return null;
  if (state.worksheet.rowIndex >= rows.length) {
    state.worksheet.rowIndex = rows.length - 1;
  }
  if (state.worksheet.rowIndex < 0) {
    state.worksheet.rowIndex = 0;
  }
  return { def, wsState, rows, row: rows[state.worksheet.rowIndex] };
}

function updateDisplay() {
  const ctx = !state.error ? getActiveWorksheetContext() : null;
  if (state.error) {
    displayEl.textContent = 'Error';
    displayEl.classList.remove('worksheet-display');
    const errCtx = getActiveWorksheetContext();
    if (errCtx) {
      storedEl.textContent = `${errCtx.def.title} Row ${state.worksheet.rowIndex + 1}/${errCtx.rows.length}`;
      modeEl.textContent = `Mode: ${errCtx.def.title}`;
    } else {
      storedEl.textContent = `N=${state.tvm.N} I/Y=${state.tvm.IY} PV=${state.tvm.PV} PMT=${state.tvm.PMT} FV=${state.tvm.FV} P/Y=${state.tvm.PY} C/Y=${state.tvm.CY} BGN=${state.tvm.BGN ? 'ON' : 'OFF'}`;
      modeEl.textContent = `Mode: ${state.mode}`;
    }
  } else if (ctx) {
    const valStr = state.worksheet.dirty ? state.worksheet.entry : formatWorksheetValue(ctx.row.get());
    displayEl.textContent = `${ctx.row.label}= ${valStr}`;
    displayEl.classList.add('worksheet-display');
    storedEl.textContent = `${ctx.def.title} Row ${state.worksheet.rowIndex + 1}/${ctx.rows.length}`;
    modeEl.textContent = `Mode: ${ctx.def.title}`;
  } else {
    displayEl.textContent = state.current;
    displayEl.classList.remove('worksheet-display');
    storedEl.textContent = `N=${state.tvm.N} I/Y=${state.tvm.IY} PV=${state.tvm.PV} PMT=${state.tvm.PMT} FV=${state.tvm.FV} P/Y=${state.tvm.PY} C/Y=${state.tvm.CY} BGN=${state.tvm.BGN ? 'ON' : 'OFF'}`;
    modeEl.textContent = `Mode: ${state.mode}`;
  }
  updateAnnunciators();
}

function triggerError(message) {
  state.error = true;
  state.cptMode = false;
  clearCptFlash();
  state.lastCptTarget = null;
  state.waitingForOperand = true;
  if (!state.worksheet) {
    state.current = 'Error';
  }
  setStatus(message);
  updateDisplay();
}

function clearError() {
  if (!state.error) return;
  state.error = false;
  if (state.worksheet) {
    state.worksheet.entry = '';
    state.worksheet.dirty = false;
    state.waitingForOperand = true;
  } else {
    state.current = '0';
    state.waitingForOperand = false;
  }
  setStatus('Ready');
  updateDisplay();
}

function setStatus(message) {
  statusEl.textContent = message;
}

function openWorksheet(id) {
  const registry = getWorksheetRegistry();
  const def = registry[id];
  if (!def) {
    setStatus(`Worksheet ${id} not implemented`);
    return false;
  }
  ensureWorksheetState(def);
  clearCptFlash();
  state.error = false;
  state.cptMode = false;
  state.waitingForOperand = true;
  state.worksheet = { id: def.id, rowIndex: 0, entry: '', dirty: false };
  state.mode = def.title;
  setStatus(`${def.title} worksheet`);
  updateDisplay();
  return true;
}

function closeWorksheet() {
  if (!state.worksheet) return;
  clearCptFlash();
  state.worksheet = null;
  state.mode = 'BASIC';
  state.current = '0';
  state.waitingForOperand = true;
  setStatus('Worksheet closed');
  updateDisplay();
}

function moveWorksheetRow(direction) {
  const ctx = getActiveWorksheetContext();
  if (!ctx) return;
  if (typeof ctx.def.onMove === 'function') {
    ctx.def.onMove(direction, state.worksheet.rowIndex, ctx.rows, ctx.wsState);
  }
  const rows = ctx.def.rows(ctx.wsState, state);
  const len = rows.length;
  state.worksheet.rowIndex = ((state.worksheet.rowIndex + direction) % len + len) % len;
  state.worksheet.entry = '';
  state.worksheet.dirty = false;
  state.waitingForOperand = true;
  const nextRow = rows[state.worksheet.rowIndex];
  setStatus(`${ctx.def.title}: ${nextRow.label}`);
  updateDisplay();
}

function enterWorksheetValue() {
  const ctx = getActiveWorksheetContext();
  if (!ctx) return;
  const { row } = ctx;
  if (typeof row.set !== 'function' || row.kind === 'choice') {
    setStatus(row.kind === 'choice' ? 'Press 2ND SET to change' : 'Press CPT to compute');
    return;
  }
  const raw = state.worksheet.dirty ? state.worksheet.entry : String(row.get());
  const num = parseFloat(raw);
  if (!Number.isFinite(num)) {
    triggerError('Invalid numeric entry');
    return;
  }
  const result = row.set(round(num));
  if (result && result.error) {
    triggerError(result.error);
    return;
  }
  state.worksheet.entry = '';
  state.worksheet.dirty = false;
  state.waitingForOperand = true;
  saveWorksheets();
  setStatus(`${row.label} set to ${formatWorksheetValue(row.get())}`);
  updateDisplay();
}

function computeWorksheetRow() {
  const ctx = getActiveWorksheetContext();
  if (!ctx) return;
  const { row } = ctx;
  if (typeof row.compute !== 'function') {
    setStatus('Press CPT on a computed row');
    return;
  }
  const result = row.compute();
  if (!result || result.error) {
    triggerError((result && result.error) || 'Computation error');
    return;
  }
  state.worksheet.entry = '';
  state.worksheet.dirty = false;
  state.waitingForOperand = true;
  state.lastAnswer = result.value;
  saveWorksheets();
  flashCptAnnunciator();
  setStatus(`Computed ${row.label}`);
  updateDisplay();
}

function cycleWorksheetChoice() {
  const ctx = getActiveWorksheetContext();
  if (!ctx) return;
  const { row } = ctx;
  if (row.kind !== 'choice' || !Array.isArray(row.choices) || row.choices.length === 0) {
    setStatus('SET applies to choice rows');
    return;
  }
  const idx = row.choices.indexOf(row.get());
  const next = row.choices[(idx + 1) % row.choices.length];
  row.set(next);
  state.worksheet.entry = '';
  state.worksheet.dirty = false;
  state.waitingForOperand = true;
  saveWorksheets();
  setStatus(`${row.label} set to ${next}`);
  updateDisplay();
}

function resetActiveWorksheet() {
  const ctx = getActiveWorksheetContext();
  if (!ctx) return;
  const { def, wsState } = ctx;
  if (typeof def.resetState === 'function') {
    def.resetState(wsState, state);
  } else if (typeof def.initState === 'function') {
    state.worksheets[getWorksheetStateKey(def)] = def.initState();
  }
  state.worksheet.rowIndex = 0;
  state.worksheet.entry = '';
  state.worksheet.dirty = false;
  state.waitingForOperand = true;
  saveWorksheets();
  setStatus(`${def.title} cleared`);
  updateDisplay();
}

function inputDigit(digit) {
  if (state.worksheet) {
    const ctx = getActiveWorksheetContext();
    if (!ctx || typeof ctx.row.set !== 'function' || ctx.row.kind === 'choice') {
      setStatus(ctx && ctx.row.kind === 'choice' ? 'Press 2ND SET to change' : 'Press CPT to compute');
      return;
    }
    if (!state.worksheet.dirty || state.worksheet.entry === '0') {
      state.worksheet.entry = digit;
    } else {
      state.worksheet.entry += digit;
    }
    state.worksheet.dirty = true;
    state.waitingForOperand = false;
    updateDisplay();
    return;
  }
  if (state.waitingForOperand || state.current === '0') {
    state.current = digit;
    state.waitingForOperand = false;
  } else {
    state.current += digit;
  }
  updateDisplay();
}

function inputDecimal() {
  if (state.worksheet) {
    const ctx = getActiveWorksheetContext();
    if (!ctx || typeof ctx.row.set !== 'function' || ctx.row.kind === 'choice') {
      setStatus(ctx && ctx.row.kind === 'choice' ? 'Press 2ND SET to change' : 'Press CPT to compute');
      return;
    }
    if (!state.worksheet.dirty) {
      state.worksheet.entry = '0.';
    } else if (!state.worksheet.entry.includes('.')) {
      state.worksheet.entry += '.';
    }
    state.worksheet.dirty = true;
    state.waitingForOperand = false;
    updateDisplay();
    return;
  }
  if (state.waitingForOperand) {
    state.current = '0.';
    state.waitingForOperand = false;
  } else if (!state.current.includes('.')) {
    state.current += '.';
  }
  updateDisplay();
}

function clearAll() {
  clearCptFlash();
  state.current = '0';
  state.previous = null;
  state.operator = null;
  state.waitingForOperand = false;
  state.worksheet = null;
  state.mode = 'BASIC';
  state.lastCptTarget = null;
  state.cptMode = false;
  state.error = false;
  state.inv = false;
  state.hyp = false;
  const invKeyEl = document.getElementById('invKey');
  if (invKeyEl) invKeyEl.classList.remove('active');
  setStatus('Cleared');
  updateDisplay();
}

function clearEntry() {
  if (state.worksheet) {
    if (state.worksheet.dirty) {
      state.worksheet.entry = '';
      state.worksheet.dirty = false;
      state.waitingForOperand = true;
      setStatus('Entry cleared');
      updateDisplay();
    } else {
      closeWorksheet();
    }
    return;
  }
  state.current = '0';
  state.waitingForOperand = false;
  setStatus('Entry cleared');
  updateDisplay();
}

function clearTVM() {
  state.tvm = {
    N: 0,
    IY: 0,
    PV: 0,
    PMT: 0,
    FV: 0,
    PY: state.tvm.PY,
    CY: state.tvm.CY,
    BGN: state.tvm.BGN,
  };
  saveTVM();
  setStatus('TVM cleared');
  updateDisplay();
}

function clearWork() {
  if (state.worksheet) {
    resetActiveWorksheet();
    return;
  }
  const registry = getWorksheetRegistry();
  const seenKeys = new Set();
  for (const def of Object.values(registry)) {
    const key = getWorksheetStateKey(def);
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);
    state.worksheets[key] = typeof def.initState === 'function' ? def.initState() : {};
  }
  saveWorksheets();
  state.current = '0';
  state.waitingForOperand = true;
  setStatus('Work memory cleared');
  updateDisplay();
}

function toggleBGN() {
  state.tvm.BGN = !state.tvm.BGN;
  saveTVM();
  setStatus(`BGN ${state.tvm.BGN ? 'enabled' : 'disabled'}`);
  updateDisplay();
}

function setPaymentPerYear() {
  const value = parseFloat(state.current);
  state.tvm.PY = Number.isFinite(value) && value > 0 ? value : 1;
  state.tvm.CY = state.tvm.PY;
  state.waitingForOperand = true;
  saveTVM();
  setStatus(`P/Y and C/Y set to ${state.tvm.PY}`);
  updateDisplay();
}

function setCompoundingPerYear() {
  const value = parseFloat(state.current);
  state.tvm.CY = Number.isFinite(value) && value > 0 ? value : state.tvm.PY;
  state.waitingForOperand = true;
  saveTVM();
  setStatus(`C/Y set to ${state.tvm.CY}`);
  updateDisplay();
}

function recallAnswer() {
  state.current = String(round(state.lastAnswer));
  state.waitingForOperand = true;
  setStatus('ANS recalled');
  updateDisplay();
}

function backspace() {
  if (state.worksheet) {
    if (!state.worksheet.dirty) return;
    const cur = state.worksheet.entry;
    if (cur.length > 1 && !(cur.length === 2 && cur.startsWith('-'))) {
      state.worksheet.entry = cur.slice(0, -1);
    } else {
      state.worksheet.entry = '0';
    }
    updateDisplay();
    return;
  }
  if (state.waitingForOperand) return;
  state.current = state.current.length > 1 ? state.current.slice(0, -1) : '0';
  updateDisplay();
}

function toggleSign() {
  if (state.worksheet) {
    const ctx = getActiveWorksheetContext();
    if (!ctx || typeof ctx.row.set !== 'function' || ctx.row.kind === 'choice') {
      return;
    }
    if (!state.worksheet.dirty) {
      const val = ctx.row.get();
      if (typeof val !== 'number' || val === 0) return;
      state.worksheet.entry = String(round(-val));
      state.worksheet.dirty = true;
      state.waitingForOperand = false;
    } else {
      const cur = state.worksheet.entry;
      if (cur === '0' || cur === '') return;
      state.worksheet.entry = cur.startsWith('-') ? cur.slice(1) : `-${cur}`;
    }
    updateDisplay();
    return;
  }
  if (state.current === '0') return;
  state.current = state.current.startsWith('-') ? state.current.slice(1) : `-${state.current}`;
  updateDisplay();
}

function applyOperator(operator) {
  if (state.worksheet) return;
  const value = parseFloat(state.current);
  if (state.previous === null) {
    state.previous = value;
  } else if (state.operator) {
    state.previous = compute(state.operator, state.previous, value);
    state.current = String(state.previous);
  }
  state.operator = operator;
  state.waitingForOperand = true;
  setStatus(`Operator ${operator}`);
  updateDisplay();
}

function compute(operator, left, right) {
  if (operator === '+') return left + right;
  if (operator === '-') return left - right;
  if (operator === '*') return left * right;
  if (operator === '/') return right === 0 ? 0 : left / right;
  if (operator === '^') return Math.pow(left, right);
  if (operator === 'yx') return Math.pow(right, left);
  return right;
}

function handleEquals() {
  if (state.worksheet) {
    enterWorksheetValue();
    return;
  }
  if (state.operator === null) return;
  const result = compute(state.operator, state.previous, parseFloat(state.current));
  state.current = String(round(result));
  state.lastAnswer = result;
  state.previous = null;
  state.operator = null;
  state.waitingForOperand = true;
  setStatus('Result');
  updateDisplay();
}

function round(value) {
  return Math.round((value + Number.EPSILON) * 1e10) / 1e10;
}

function memoryAction(type) {
  const value = parseFloat(state.current);
  if (type === 'mrc') {
    state.current = String(round(state.memory));
    setStatus('Memory recall');
  } else if (type === 'sto') {
    state.memory = value;
    setStatus('Stored to memory');
  } else if (type === 'm+') {
    state.memory += value;
    setStatus('Added to memory');
  } else if (type === 'm-') {
    state.memory -= value;
    setStatus('Subtracted from memory');
  }
  state.waitingForOperand = true;
  updateDisplay();
}

function specialFunction(name) {
  const value = parseFloat(state.current);
  let result = value;
  if (name === 'sqrt') {
    result = value < 0 ? 0 : Math.sqrt(value);
    setStatus('Square root');
  } else if (name === 'percent') {
    result = value / 100;
    setStatus('Percent');
  } else if (name === 'inv' || name === 'reciprocal') {
    result = value === 0 ? 0 : 1 / value;
    setStatus('Inverse (1/x)');
  } else if (name === 'square') {
    result = value * value;
    setStatus('Square');
  } else if (name === 'rand') {
    result = Math.random();
    setStatus('Random value');
  } else if (name === 'ln') {
    result = value <= 0 ? 0 : Math.log(value);
    setStatus('Natural log');
  } else if (name === 'exp10') {
    result = Math.pow(10, value);
    setStatus('10^x');
  } else if (name === 'exp') {
    result = Math.exp(value);
    setStatus('e^x');
  } else if (name === 'round') {
    result = round(value);
    setStatus('Rounded');
  } else if (name === 'factorial') {
    result = factorial(value);
    setStatus('Factorial');
  } else if (name === 'sin') {
    if (state.inv) {
      result = Math.asin(value) * (180 / Math.PI);
      setStatus('SIN inverse');
      state.inv = false;
      const invKeyEl = document.getElementById('invKey');
      if (invKeyEl) invKeyEl.classList.remove('active');
    } else {
      result = Math.sin((value * Math.PI) / 180);
      setStatus('SIN');
    }
  } else if (name === 'cos') {
    if (state.inv) {
      result = Math.acos(value) * (180 / Math.PI);
      setStatus('COS inverse');
      state.inv = false;
      const invKeyEl = document.getElementById('invKey');
      if (invKeyEl) invKeyEl.classList.remove('active');
    } else {
      result = Math.cos((value * Math.PI) / 180);
      setStatus('COS');
    }
  } else if (name === 'tan') {
    if (state.inv) {
      result = Math.atan(value) * (180 / Math.PI);
      setStatus('TAN inverse');
      state.inv = false;
      const invKeyEl = document.getElementById('invKey');
      if (invKeyEl) invKeyEl.classList.remove('active');
    } else {
      result = Math.tan((value * Math.PI) / 180);
      setStatus('TAN');
    }
  } else if (name === 'asin') {
    result = Math.asin(value) * (180 / Math.PI);
    setStatus('SIN inverse');
  } else if (name === 'acos') {
    result = Math.acos(value) * (180 / Math.PI);
    setStatus('COS inverse');
  } else if (name === 'atan') {
    result = Math.atan(value) * (180 / Math.PI);
    setStatus('TAN inverse');
  } else if (name === 'npr') {
    result = computePermutation(state.previous, value);
    setStatus('nPr');
  } else if (name === 'ncr') {
    result = computeCombination(state.previous, value);
    setStatus('nCr');
  }
  state.current = String(round(result));
  state.waitingForOperand = true;
  updateDisplay();
}

function factorial(n) {
  if (n < 0) return 0;
  let value = 1;
  for (let i = 2; i <= Math.floor(n); i++) {
    value *= i;
  }
  return value;
}

function computePermutation(n, r) {
  if (!Number.isFinite(n) || !Number.isFinite(r)) return 0;
  n = Math.floor(n);
  r = Math.floor(r);
  if (n < 0 || r < 0 || r > n) return 0;
  return factorial(n) / factorial(n - r);
}

function computeCombination(n, r) {
  if (!Number.isFinite(n) || !Number.isFinite(r)) return 0;
  n = Math.floor(n);
  r = Math.floor(r);
  if (n < 0 || r < 0 || r > n) return 0;
  return factorial(n) / (factorial(r) * factorial(n - r));
}

function setTVMVariable(variable) {
  state.worksheet = null;
  clearCptFlash();
  state.mode = 'TVM';
  const value = parseFloat(state.current);
  state.tvm[variable] = round(value);
  state.cptMode = false;
  state.lastCptTarget = variable;
  state.waitingForOperand = true;
  saveTVM();
  setStatus(`${variable} set to ${state.tvm[variable]}`);
  updateDisplay();
}

function computeTVMTarget(variable) {
  const result = FinanceKey.tvm.solve(variable, state.tvm);
  if (result.error) {
    state.error = true;
    state.cptMode = false;
    state.lastCptTarget = null;
    state.current = 'Error';
    state.waitingForOperand = true;
    setStatus(result.error);
    updateDisplay();
    return;
  }
  state.error = false;
  state.tvm[variable] = round(result.value);
  state.cptMode = false;
  state.lastCptTarget = variable;
  state.current = String(state.tvm[variable]);
  state.waitingForOperand = true;
  saveTVM();
  setStatus(`Computed ${variable}`);
  updateDisplay();
}

function handleCPT() {
  if (state.worksheet) {
    computeWorksheetRow();
    return;
  }
  state.waitingForOperand = true;
  state.lastCptTarget = null;
  state.cptMode = true;
  state.mode = 'TVM';
  setStatus('Press N, I/Y, PV, PMT or FV to compute');
  updateDisplay();
}

function handleTVM(variable) {
  if (state.lastCptTarget === null && state.mode === 'TVM' && state.waitingForOperand) {
    computeTVMTarget(variable);
  } else {
    setTVMVariable(variable);
  }
}

function computeAmort() {
  const { PV, IY, N } = state.tvm;
  const i = IY / 100;
  let payment = 0;
  if (i === 0) payment = PV / N;
  else payment = PV * (i / (1 - Math.pow(1 + i, -N)));
  state.current = String(round(payment));
  state.waitingForOperand = true;
  state.mode = 'AMORT';
  setStatus('Amortization payment');
  updateDisplay();
}

function computeDepreciation() {
  const cost = state.tvm.PV;
  const salvage = state.tvm.FV;
  const life = state.tvm.N || 1;
  const amount = (cost - salvage) / life;
  state.current = String(round(amount));
  state.waitingForOperand = true;
  state.mode = 'DEP';
  setStatus('Depreciation (straight-line)');
  updateDisplay();
}

function computeBond() {
  const par = state.tvm.FV || 1000;
  const couponRate = state.tvm.IY / 100;
  const yieldRate = state.tvm.PV / 100;
  const years = state.tvm.N;
  const coupon = par * couponRate;
  let price = 0;
  for (let t = 1; t <= years; t++) {
    price += coupon / Math.pow(1 + yieldRate, t);
  }
  price += par / Math.pow(1 + yieldRate, years);
  state.current = String(round(price));
  state.waitingForOperand = true;
  state.mode = 'BOND';
  setStatus('Bond price calculated');
  updateDisplay();
}

function computeBreakeven() {
  const fixedCost = state.tvm.PV;
  const margin = state.tvm.PMT;
  const result = margin === 0 ? 0 : fixedCost / margin;
  state.current = String(round(result));
  state.waitingForOperand = true;
  state.mode = 'BREAKEVEN';
  setStatus('Breakeven calculated');
  updateDisplay();
}

function computeProfit() {
  const value = parseFloat(state.current);
  const result = value * 1.15;
  state.current = String(round(result));
  state.waitingForOperand = true;
  state.mode = 'PROFIT';
  setStatus('Profit target estimated');
  updateDisplay();
}

function handleSystem(command) {
  if (WORKSHEET_TRIGGERS[command]) {
    openWorksheet(WORKSHEET_TRIGGERS[command]);
    return;
  }
  switch (command) {
    case 'quit':
      if (state.worksheet) {
        closeWorksheet();
      } else {
        clearAll();
      }
      break;
    case 'power':
      clearAll();
      break;
    case 'set':
      if (state.worksheet) {
        cycleWorksheetChoice();
      } else {
        setStatus('SET mode');
      }
      break;
    case 'ins':
      if (state.worksheet) {
        moveWorksheetRow(1);
      } else {
        setStatus('INS mode');
      }
      break;
    case 'clrwork':
      clearWork();
      break;
    case 'clear-entry':
      clearEntry();
      break;
    case 'iconv':
      setStatus('ICONV mode');
      break;
    case 'bgn':
      toggleBGN();
      break;
    case 'hyp':
      toggleHyp();
      break;
    case 'inv':
      toggleInv();
      break;
    case 'py':
      setPaymentPerYear();
      break;
    case 'cy':
      setCompoundingPerYear();
      break;
    case 'ans':
      recallAnswer();
      break;
    default:
      setStatus(`System ${command}`);
  }
}

function handleEdit(command) {
  if (command === 'del') {
    if (state.worksheet) {
      moveWorksheetRow(-1);
    } else {
      backspace();
    }
  }
}

function toggleSecond() {
  state.second = !state.second;
  secondKey.classList.toggle('active', state.second);
  setStatus(state.second ? '2ND enabled' : '2ND disabled');
  updateDisplay();
}

function toggleInv() {
  state.inv = !state.inv;
  const invKeyEl = document.getElementById('invKey');
  if (invKeyEl) invKeyEl.classList.toggle('active', state.inv);
  setStatus(state.inv ? 'INV enabled' : 'INV disabled');
  updateDisplay();
}

function toggleHyp() {
  state.hyp = !state.hyp;
  setStatus(state.hyp ? 'HYP enabled' : 'HYP disabled');
  updateDisplay();
}

function handleControl(action, value) {
  clearError();
  if (action === 'digit') return inputDigit(value);
  if (action === 'decimal') return inputDecimal();
  if (action === 'sign') return toggleSign();
  if (action === 'clear') return clearAll();
  if (action === 'memory') return memoryAction(value);
  if (action === 'operator') return applyOperator(value);
  if (action === 'equals') return handleEquals();
  if (action === 'special') return specialFunction(value);
  if (action === 'toggle-second') return toggleSecond();
  if (action === 'toggle-inv') return toggleInv();
  if (action === 'status') {
    setStatus(value);
    return;
  }
  if (action === 'system') return handleSystem(value);
  if (action === 'edit') return handleEdit(value);
  if (action === 'func') {
    if (WORKSHEET_TRIGGERS[value]) {
      openWorksheet(WORKSHEET_TRIGGERS[value]);
      return;
    }
    switch (value) {
      case 'n':
      case 'iy':
      case 'pv':
      case 'pmt':
      case 'fv':
      case 'py':
      case 'cy':
        if (value === 'py') {
          setPaymentPerYear();
        } else if (value === 'cy') {
          setCompoundingPerYear();
        } else if (state.cptMode && state.mode === 'TVM' && state.waitingForOperand) {
          computeTVMTarget(value.toUpperCase());
        } else {
          setTVMVariable(value.toUpperCase());
        }
        break;
      case 'cpt':
        handleCPT();
        break;
      case 'amort':
        computeAmort();
        break;
      case 'dep':
        computeDepreciation();
        break;
      case 'bond':
        computeBond();
        break;
      case 'clr-tvm':
        clearTVM();
        break;
      case 'breakeven':
        computeBreakeven();
        break;
      case 'profit':
        computeProfit();
        break;
      case 'xpowy':
        applyOperator('^');
        break;
      case 'ypowx':
        applyOperator('yx');
        break;
      default:
        setStatus(`Function ${value} not implemented`);
    }
  }
}

document.getElementById('buttonGrid').addEventListener('click', (event) => {
  const button = event.target.closest('button');
  if (!button) return;
  const action = button.dataset.action;
  const value = button.dataset.value;
  const secondAction = button.dataset.secondAction;
  const secondValue = button.dataset.secondValue;

  if (state.second && action !== 'toggle-second') {
    state.second = false;
    secondKey.classList.remove('active');
    if (secondAction) {
      return handleControl(secondAction, secondValue);
    }
  }

  handleControl(action, value);
});

window.addEventListener('keydown', (event) => {
  const active = document.activeElement;
  if (active && (active.tagName === 'INPUT' || active.tagName === 'TEXTAREA' || active.tagName === 'SELECT' || active.isContentEditable)) {
    return;
  }
  if (event.ctrlKey || event.altKey || event.metaKey) {
    return;
  }

  const key = event.key;

  if (key >= '0' && key <= '9') {
    event.preventDefault();
    clearError();
    inputDigit(key);
  } else if (key === '.') {
    event.preventDefault();
    clearError();
    inputDecimal();
  } else if (key === '+' || key === '-' || key === '*' || key === '/') {
    event.preventDefault();
    clearError();
    applyOperator(key);
  } else if (key === 'Enter' || key === '=') {
    event.preventDefault();
    clearError();
    handleEquals();
  } else if (key === 'ArrowUp' && state.worksheet) {
    event.preventDefault();
    clearError();
    moveWorksheetRow(-1);
  } else if (key === 'ArrowDown' && state.worksheet) {
    event.preventDefault();
    clearError();
    moveWorksheetRow(1);
  } else if (key === 'Backspace') {
    event.preventDefault();
    clearError();
    backspace();
  } else if (key === 'Escape') {
    event.preventDefault();
    clearError();
    if (state.worksheet) {
      closeWorksheet();
    } else {
      clearAll();
    }
  }
});

loadTVM();
loadWorksheets();
updateDisplay();
