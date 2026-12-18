const displayEl = document.getElementById('display');
const statusEl = document.getElementById('statusText');
const storedEl = document.getElementById('storedValues');
const modeEl = document.getElementById('modeDisplay');
const secondKey = document.getElementById('secondKey');
const announceEl = document.getElementById('srAnnouncement');
const annunciatorStatusEl = document.getElementById('annunciatorStatus');

const state = {
  current: '0',
  currentValue: null,
  waitingForOperand: false,
  operator: null,
  previous: null,
  parenStack: [],
  constant: null,
  lastBinaryOp: null,
  pendingMemory: null,
  pendingReset: false,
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

const MAX_PAREN_DEPTH = 15;
const MAX_ENTRY_DIGITS = 10;
const TVM_STORAGE_KEY = 'financekey_tvm_registers';
const WORKSHEETS_STORAGE_KEY = 'financekey_worksheets_data';

// Map key commands (from data-value / data-second-value) to registered worksheet IDs.
const WORKSHEET_TRIGGERS = {
  cf: 'CF',
  npv: 'NPV',
  irr: 'IRR',
  data: 'DATA',
  stats: 'STAT',
  mem: 'MEM',
  format: 'FORMAT',
  amort: 'AMORT',
  dep: 'DEPR',
  bond: 'BOND',
  date: 'DATE',
  breakeven: 'BRKEVN',
  profit: 'PROFIT',
  pctchange: 'PCT_CHANGE',
  iconv: 'ICONV',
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

function syncKeyPressed(el, active) {
  if (!el) return;
  el.classList.toggle('active', Boolean(active));
  if (typeof el.setAttribute === 'function') {
    el.setAttribute('aria-pressed', active ? 'true' : 'false');
  }
}

function announce(message) {
  if (!announceEl || !message) return;
  announceEl.textContent = message;
}

function fitDisplayText() {
  if (!displayEl || !displayEl.style || typeof window.getComputedStyle !== 'function') return;
  displayEl.style.fontSize = '';
  if (displayEl.clientWidth > 0 && displayEl.scrollWidth > displayEl.clientWidth) {
    const computedSize = parseFloat(window.getComputedStyle(displayEl).fontSize);
    if (Number.isFinite(computedSize) && computedSize > 0) {
      const scaled = Math.max(12, Math.floor(computedSize * (displayEl.clientWidth / displayEl.scrollWidth) * 0.96));
      displayEl.style.fontSize = `${scaled}px`;
    }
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

  syncKeyPressed(secondKey, state.second);
  syncKeyPressed(document.getElementById('invKey'), state.inv);

  if (annunciatorStatusEl) {
    const active = [
      state.second && '2ND',
      state.tvm.BGN && 'BGN',
      state.inv && 'INV',
      state.hyp && 'HYP',
      (state.cptMode || state.cptFlash) && 'COMPUTE',
    ].filter(Boolean);
    annunciatorStatusEl.textContent = `Active indicators: ${active.length ? active.join(', ') : 'none'}`;
  }
}

function getDecimalPlaces() {
  const fmt = state.worksheets && state.worksheets.format;
  if (fmt && Number.isInteger(fmt.dec) && fmt.dec >= 0 && fmt.dec <= 9) {
    return fmt.dec;
  }
  return 9;
}

function countDigits(str) {
  return String(str).replace(/[^0-9]/g, '').length;
}

function stripTrailingDecimalZeros(str) {
  return str.includes('.') ? str.replace(/\.?0+$/, '') : str;
}

function formatScientific(value) {
  const expStr = value.toExponential(9);
  const match = /^(-?)(\d(?:\.\d+)?)e([+-]\d+)$/.exec(expStr);
  if (!match) return 'Error';
  const sign = match[1];
  const mantissa = stripTrailingDecimalZeros(match[2]);
  const exp = parseInt(match[3], 10);
  if (exp >= 100) return 'Error';
  return `${sign}${mantissa}E${exp}`;
}

function tvmSummary() {
  const t = state.tvm;
  const f = formatDisplayNumber;
  return `N=${f(t.N)} I/Y=${f(t.IY)} PV=${f(t.PV)} PMT=${f(t.PMT)} FV=${f(t.FV)} P/Y=${f(t.PY)} C/Y=${f(t.CY)} BGN=${t.BGN ? 'ON' : 'OFF'}`;
}

function formatDisplayNumber(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return 'Error';
  }
  const dec = getDecimalPlaces();
  if (value === 0) {
    return dec === 9 ? '0' : (0).toFixed(dec);
  }

  const absVal = Math.abs(value);
  const sci = formatScientific(value);
  if (sci === 'Error') {
    return 'Error';
  }

  const sciExp = parseInt(sci.slice(sci.lastIndexOf('E') + 1), 10);
  if (absVal >= 1e10 || sciExp >= 10 || absVal < 1e-9) {
    return sci;
  }

  if (dec === 9) {
    const prec = value.toPrecision(10);
    if (prec.includes('e')) {
      const m = /^(-?)(\d)(?:\.(\d+))?e([+-]\d+)$/.exec(prec);
      if (!m) return sci;
      const sign = m[1];
      const intDigit = m[2];
      const fracDigits = m[3] || '';
      const exp = parseInt(m[4], 10);
      if (exp < 0) {
        const allDigits = (intDigit + fracDigits).replace(/0+$/, '');
        return `${sign}0.${'0'.repeat(Math.abs(exp) - 1)}${allDigits}`;
      }
      return sci;
    }
    return stripTrailingDecimalZeros(prec);
  }

  const factor = Math.pow(10, dec);
  const sign = value < 0 ? -1 : 1;
  const absRounded = Math.round((absVal + Number.EPSILON) * factor) / factor;
  if (absRounded === 0) {
    return sci;
  }
  const fixed = (sign * absRounded).toFixed(dec);
  if (countDigits(fixed) > MAX_ENTRY_DIGITS) {
    return sci;
  }
  return fixed;
}

function getCurrentNumber() {
  if (state.currentValue !== null && typeof state.currentValue === 'number') {
    return state.currentValue;
  }
  return parseFloat(state.current);
}

function setCurrentNumeric(value) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    triggerError('Math error');
    return false;
  }
  const formatted = formatDisplayNumber(value);
  if (formatted === 'Error') {
    triggerError('Math error');
    return false;
  }
  state.currentValue = value;
  state.current = formatted;
  return true;
}

function formatWorksheetValue(value, row) {
  if (typeof value === 'string') return value;
  if (row && row.rawDisplay) return String(value);
  if (typeof value === 'number') return formatDisplayNumber(value);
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
  if (state.pendingReset) {
    displayEl.textContent = 'RST ?';
    displayEl.classList.remove('worksheet-display');
    storedEl.textContent = tvmSummary();
    modeEl.textContent = 'Mode: RESET';
    updateAnnunciators();
    fitDisplayText();
    return;
  }
  const ctx = !state.error ? getActiveWorksheetContext() : null;
  if (state.error) {
    displayEl.textContent = 'Error';
    displayEl.classList.remove('worksheet-display');
    const errCtx = getActiveWorksheetContext();
    if (errCtx) {
      storedEl.textContent = `${errCtx.def.title} Row ${state.worksheet.rowIndex + 1}/${errCtx.rows.length}`;
      modeEl.textContent = `Mode: ${errCtx.def.title}`;
    } else {
      storedEl.textContent = tvmSummary();
      modeEl.textContent = `Mode: ${state.mode}`;
    }
  } else if (ctx) {
    const valStr = state.worksheet.dirty ? state.worksheet.entry : formatWorksheetValue(ctx.row.get(), ctx.row);
    if (!state.worksheet.dirty && valStr === 'Error') {
      displayEl.textContent = 'Error';
      displayEl.classList.remove('worksheet-display');
    } else {
      displayEl.textContent = `${ctx.row.label}= ${valStr}`;
      displayEl.classList.add('worksheet-display');
    }
    storedEl.textContent = `${ctx.def.title} Row ${state.worksheet.rowIndex + 1}/${ctx.rows.length}`;
    modeEl.textContent = `Mode: ${ctx.def.title}`;
  } else {
    if (state.current === 'NaN' || state.current === 'Infinity' || state.current === '-Infinity') {
      state.error = true;
      state.current = 'Error';
      state.currentValue = null;
    }
    displayEl.textContent = state.current;
    displayEl.classList.remove('worksheet-display');
    storedEl.textContent = tvmSummary();
    modeEl.textContent = `Mode: ${state.mode}`;
  }
  updateAnnunciators();
  fitDisplayText();
}

function triggerError(message) {
  state.error = true;
  state.cptMode = false;
  clearCptFlash();
  state.lastCptTarget = null;
  state.waitingForOperand = true;
  state.pendingMemory = null;
  state.pendingReset = false;
  if (!state.worksheet) {
    state.current = 'Error';
    state.currentValue = null;
    state.previous = null;
    state.operator = null;
    state.parenStack = [];
  }
  setStatus(message);
  updateDisplay();
  announce(`Error: ${message}`);
}

function clearError() {
  if (!state.error) return;
  state.error = false;
  if (state.worksheet) {
    state.worksheet.entry = '';
    state.worksheet.entryValue = null;
    state.worksheet.dirty = false;
    state.waitingForOperand = true;
  } else {
    state.current = '0';
    state.currentValue = null;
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
  state.pendingMemory = null;
  state.pendingReset = false;
  state.waitingForOperand = true;
  state.worksheet = { id: def.id, rowIndex: 0, entry: '', entryValue: null, dirty: false };
  state.mode = def.title;
  setStatus(`${def.title} worksheet`);
  updateDisplay();
  announce(`${def.title} worksheet, ${displayEl.textContent}`);
  return true;
}

function closeWorksheet() {
  if (!state.worksheet) return;
  clearCptFlash();
  state.worksheet = null;
  state.mode = 'BASIC';
  state.current = '0';
  state.currentValue = null;
  state.waitingForOperand = true;
  setStatus('Worksheet closed');
  updateDisplay();
  announce(`Worksheet closed, ${displayEl.textContent}`);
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
  state.worksheet.entryValue = null;
  state.worksheet.dirty = false;
  state.waitingForOperand = true;
  const nextRow = rows[state.worksheet.rowIndex];
  setStatus(`${ctx.def.title}: ${nextRow.label}`);
  updateDisplay();
  announce(`${ctx.def.title}, ${displayEl.textContent}`);
}

function enterWorksheetValue() {
  const ctx = getActiveWorksheetContext();
  if (!ctx) return;
  const { row } = ctx;
  if (typeof row.set !== 'function' || row.kind === 'choice') {
    setStatus(row.kind === 'choice' ? 'Press 2ND SET to change' : 'Press CPT to compute');
    return;
  }
  let num;
  if (state.worksheet.dirty) {
    num =
      state.worksheet.entryValue !== null
        ? state.worksheet.entryValue
        : parseFloat(state.worksheet.entry);
  } else {
    const current = row.get();
    num = typeof current === 'number' ? current : parseFloat(String(current));
  }
  if (!Number.isFinite(num)) {
    triggerError('Invalid numeric entry');
    return;
  }
  if (!row.rawDisplay && formatDisplayNumber(num) === 'Error') {
    triggerError('Overflow');
    return;
  }
  const result = row.set(num);
  if (result && result.error) {
    triggerError(result.error);
    return;
  }
  state.worksheet.entry = '';
  state.worksheet.entryValue = null;
  state.worksheet.dirty = false;
  state.waitingForOperand = true;
  saveWorksheets();
  setStatus(`${row.label} set to ${formatWorksheetValue(row.get(), row)}`);
  updateDisplay();
  announce(`${row.label} set to ${formatWorksheetValue(row.get(), row)}`);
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
  if (
    typeof result.value !== 'number' ||
    !Number.isFinite(result.value) ||
    (!row.rawDisplay && formatDisplayNumber(result.value) === 'Error')
  ) {
    triggerError('Overflow');
    return;
  }
  state.worksheet.entry = '';
  state.worksheet.entryValue = null;
  state.worksheet.dirty = false;
  state.waitingForOperand = true;
  state.lastAnswer = result.value;
  saveWorksheets();
  flashCptAnnunciator();
  setStatus(`Computed ${row.label}`);
  updateDisplay();
  announce(`Computed ${displayEl.textContent}`);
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
  state.worksheet.entryValue = null;
  state.worksheet.dirty = false;
  state.waitingForOperand = true;
  saveWorksheets();
  setStatus(`${row.label} set to ${next}`);
  updateDisplay();
  announce(`${row.label} set to ${next}`);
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
  state.worksheet.entryValue = null;
  state.worksheet.dirty = false;
  state.waitingForOperand = true;
  saveWorksheets();
  setStatus(`${def.title} cleared`);
  updateDisplay();
  announce(`${def.title} cleared, ${displayEl.textContent}`);
}

function inputDigit(digit) {
  if (state.worksheet) {
    const ctx = getActiveWorksheetContext();
    if (!ctx || typeof ctx.row.set !== 'function' || ctx.row.kind === 'choice') {
      setStatus(ctx && ctx.row.kind === 'choice' ? 'Press 2ND SET to change' : 'Press CPT to compute');
      return;
    }
    if (!state.worksheet.dirty || state.worksheet.entry === '0' || state.worksheet.entryValue !== null) {
      state.worksheet.entry = digit;
      state.worksheet.entryValue = null;
    } else {
      if (countDigits(state.worksheet.entry) >= MAX_ENTRY_DIGITS) {
        return;
      }
      state.worksheet.entry += digit;
    }
    state.worksheet.dirty = true;
    state.waitingForOperand = false;
    updateDisplay();
    return;
  }
  state.currentValue = null;
  if (state.waitingForOperand || state.current === '0') {
    state.current = digit;
    state.waitingForOperand = false;
  } else {
    if (countDigits(state.current) >= MAX_ENTRY_DIGITS) {
      return;
    }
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
    if (!state.worksheet.dirty || state.worksheet.entryValue !== null) {
      state.worksheet.entry = '0.';
      state.worksheet.entryValue = null;
    } else if (!state.worksheet.entry.includes('.')) {
      state.worksheet.entry += '.';
    }
    state.worksheet.dirty = true;
    state.waitingForOperand = false;
    updateDisplay();
    return;
  }
  state.currentValue = null;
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
  state.currentValue = null;
  state.previous = null;
  state.operator = null;
  state.parenStack = [];
  state.constant = null;
  state.lastBinaryOp = null;
  state.pendingMemory = null;
  state.pendingReset = false;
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
  announce('Cleared');
}

function clearEntry() {
  if (state.worksheet) {
    if (state.worksheet.dirty) {
      state.worksheet.entry = '';
      state.worksheet.entryValue = null;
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
  state.currentValue = null;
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
  state.currentValue = null;
  state.waitingForOperand = true;
  setStatus('Work memory cleared');
  updateDisplay();
}

function toggleBGN() {
  state.tvm.BGN = !state.tvm.BGN;
  saveTVM();
  setStatus(`BGN ${state.tvm.BGN ? 'enabled' : 'disabled'}`);
  updateDisplay();
  announce(`BGN ${state.tvm.BGN ? 'enabled' : 'disabled'}`);
}

function setPaymentPerYear() {
  const value = getCurrentNumber();
  state.tvm.PY = Number.isFinite(value) && value > 0 ? value : 1;
  state.tvm.CY = state.tvm.PY;
  state.waitingForOperand = true;
  saveTVM();
  setStatus(`P/Y and C/Y set to ${state.tvm.PY}`);
  updateDisplay();
}

function setCompoundingPerYear() {
  const value = getCurrentNumber();
  state.tvm.CY = Number.isFinite(value) && value > 0 ? value : state.tvm.PY;
  state.waitingForOperand = true;
  saveTVM();
  setStatus(`C/Y set to ${state.tvm.CY}`);
  updateDisplay();
}

function handleMultiplyPY() {
  if (state.worksheet) return;
  const value = getCurrentNumber();
  const result = value * state.tvm.PY;
  if (!setCurrentNumeric(result)) return;
  state.waitingForOperand = true;
  setStatus(`xP/Y (x ${state.tvm.PY})`);
  updateDisplay();
  announce(`Result: ${displayEl.textContent}`);
}

function handleKMode() {
  if (state.worksheet) return;
  if (state.operator !== null) {
    const operand = getCurrentNumber();
    if (!Number.isFinite(operand)) {
      triggerError('Invalid constant');
      return;
    }
    state.constant = { operator: state.operator, operand };
    state.previous = null;
    state.operator = null;
    state.waitingForOperand = true;
    setStatus(`K (${state.constant.operator} ${formatDisplayNumber(operand)})`);
    updateDisplay();
    return;
  }
  if (state.constant !== null) {
    state.constant = null;
    setStatus('K mode cleared');
    updateDisplay();
    return;
  }
  if (state.lastBinaryOp) {
    state.constant = { operator: state.lastBinaryOp.operator, operand: state.lastBinaryOp.operand };
    state.waitingForOperand = true;
    setStatus(`K (${state.constant.operator} ${formatDisplayNumber(state.constant.operand)})`);
    updateDisplay();
    return;
  }
  setStatus('Enter operator and operand before K');
}

function startResetPrompt() {
  state.pendingReset = true;
  state.pendingMemory = null;
  state.second = false;
  syncKeyPressed(secondKey, false);
  setStatus('Press ENTER to confirm reset');
  updateDisplay();
  announce('Press ENTER to confirm reset');
}

function confirmReset() {
  state.pendingReset = false;
  state.tvm = { N: 0, IY: 0, PV: 0, PMT: 0, FV: 0, PY: 1, CY: 1, BGN: false };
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
      localStorage.removeItem(TVM_STORAGE_KEY);
      localStorage.removeItem(WORKSHEETS_STORAGE_KEY);
    }
  } catch (err) {
    // Ignore storage removal errors in restricted environments
  }
  state.lastAnswer = 0;
  clearAll();
  setStatus('Reset complete');
  announce('Reset complete');
}

function recallAnswer() {
  if (!setCurrentNumeric(state.lastAnswer)) return;
  state.waitingForOperand = true;
  setStatus('ANS recalled');
  updateDisplay();
  announce(`ANS: ${displayEl.textContent}`);
}

function backspace() {
  if (state.worksheet) {
    if (!state.worksheet.dirty || state.worksheet.entryValue !== null) return;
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
  state.currentValue = null;
  const cur = state.current;
  state.current = cur.length > 1 && !(cur.length === 2 && cur.startsWith('-')) ? cur.slice(0, -1) : '0';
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
      const negated = -val;
      const formatted = formatWorksheetValue(negated, ctx.row);
      if (formatted === 'Error') {
        triggerError('Overflow');
        return;
      }
      state.worksheet.entry = formatted;
      state.worksheet.entryValue = negated;
      state.worksheet.dirty = true;
      state.waitingForOperand = true;
    } else if (state.worksheet.entryValue !== null) {
      if (state.worksheet.entryValue === 0) return;
      const negated = -state.worksheet.entryValue;
      const formatted = formatWorksheetValue(negated, ctx.row);
      if (formatted === 'Error') {
        triggerError('Overflow');
        return;
      }
      state.worksheet.entry = formatted;
      state.worksheet.entryValue = negated;
    } else {
      const cur = state.worksheet.entry;
      if (cur === '0' || cur === '') return;
      state.worksheet.entry = cur.startsWith('-') ? cur.slice(1) : `-${cur}`;
    }
    updateDisplay();
    return;
  }
  if (state.currentValue !== null) {
    if (state.currentValue === 0) return;
    if (!setCurrentNumeric(-state.currentValue)) return;
    updateDisplay();
    return;
  }
  if (state.current === '0') return;
  state.current = state.current.startsWith('-') ? state.current.slice(1) : `-${state.current}`;
  updateDisplay();
}

function openParen() {
  if (state.worksheet) return;
  if (state.parenStack.length >= MAX_PAREN_DEPTH) {
    triggerError('Parentheses limit exceeded');
    return;
  }
  state.parenStack.push({
    previous: state.previous,
    operator: state.operator,
  });
  state.previous = null;
  state.operator = null;
  state.current = '0';
  state.currentValue = null;
  state.waitingForOperand = true;
  setStatus(`Open parenthesis (level ${state.parenStack.length})`);
  updateDisplay();
}

function evaluateParenFrame() {
  let value = getCurrentNumber();
  if (state.operator !== null) {
    const res = compute(state.operator, state.previous, value);
    if (res.error) {
      triggerError(res.error);
      return false;
    }
    value = res.value;
  }
  const frame = state.parenStack.pop();
  state.previous = frame.previous;
  state.operator = frame.operator;
  if (!setCurrentNumeric(value)) return false;
  state.waitingForOperand = true;
  return true;
}

function closeParen() {
  if (state.worksheet) return;
  if (state.parenStack.length === 0) {
    setStatus('No open parenthesis');
    return;
  }
  if (!evaluateParenFrame()) return;
  setStatus(
    state.parenStack.length > 0
      ? `Close parenthesis (level ${state.parenStack.length})`
      : 'Close parenthesis'
  );
  updateDisplay();
}

function applyOperator(operator) {
  if (state.worksheet) return;
  const value = getCurrentNumber();
  if (state.previous === null) {
    state.previous = value;
  } else if (state.operator) {
    const res = compute(state.operator, state.previous, value);
    if (res.error) {
      triggerError(res.error);
      return;
    }
    state.previous = res.value;
    if (!setCurrentNumeric(res.value)) return;
  }
  state.operator = operator;
  state.waitingForOperand = true;
  setStatus(`Operator ${operator}`);
  updateDisplay();
}

function computePower(base, exponent) {
  if (!Number.isFinite(base) || !Number.isFinite(exponent)) {
    return { error: 'Math error' };
  }
  if (base < 0 && !Number.isInteger(exponent)) {
    return { error: 'Invalid power for negative base' };
  }
  if (base === 0 && exponent < 0) {
    return { error: 'Division by zero' };
  }
  const val = Math.pow(base, exponent);
  if (!Number.isFinite(val)) {
    return { error: 'Overflow' };
  }
  return { value: val };
}

function compute(operator, left, right) {
  if (!Number.isFinite(left) || !Number.isFinite(right)) {
    return { error: 'Math error' };
  }
  let res;
  if (operator === '+') res = { value: left + right };
  else if (operator === '-') res = { value: left - right };
  else if (operator === '*') res = { value: left * right };
  else if (operator === '/') res = right === 0 ? { error: 'Division by zero' } : { value: left / right };
  else if (operator === '^') res = computePower(left, right);
  else if (operator === 'yx') res = computePower(right, left);
  else if (operator === 'npr') res = computePermutation(left, right);
  else if (operator === 'ncr') res = computeCombination(left, right);
  else res = { value: right };

  if (res.error) return res;
  if (!Number.isFinite(res.value)) {
    return { error: 'Math error' };
  }
  return res;
}

function handleEquals() {
  if (state.worksheet) {
    enterWorksheetValue();
    return;
  }
  while (state.parenStack.length > 0) {
    if (!evaluateParenFrame()) return;
  }
  if (state.operator !== null) {
    const right = getCurrentNumber();
    const res = compute(state.operator, state.previous, right);
    if (res.error) {
      triggerError(res.error);
      return;
    }
    if (!setCurrentNumeric(res.value)) return;
    state.lastAnswer = res.value;
    state.lastBinaryOp = { operator: state.operator, operand: right };
    state.previous = null;
    state.operator = null;
    state.waitingForOperand = true;
    setStatus('Result');
    updateDisplay();
    announce(`Result: ${displayEl.textContent}`);
    return;
  }
  if (state.constant !== null) {
    const left = getCurrentNumber();
    const res = compute(state.constant.operator, left, state.constant.operand);
    if (res.error) {
      triggerError(res.error);
      return;
    }
    if (!setCurrentNumeric(res.value)) return;
    state.lastAnswer = res.value;
    state.waitingForOperand = true;
    setStatus(`K (${state.constant.operator} ${formatDisplayNumber(state.constant.operand)})`);
    updateDisplay();
    announce(`Result: ${displayEl.textContent}`);
  }
}

function getMemoryRegisters() {
  const memDef = getWorksheetRegistry().MEM;
  if (memDef) {
    const memState = ensureWorksheetState(memDef);
    if (Array.isArray(memState.registers)) return memState.registers;
  }
  if (!state.worksheets.mem) {
    state.worksheets.mem = { registers: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0] };
  }
  return state.worksheets.mem.registers;
}

function executeMemorySlot(mode, slot) {
  state.pendingMemory = null;
  const regs = getMemoryRegisters();
  if (mode === 'sto') {
    let val;
    if (state.worksheet) {
      const ctx = getActiveWorksheetContext();
      if (!ctx || ctx.row.kind === 'choice') {
        setStatus('Nothing numeric to store');
        return;
      }
      if (state.worksheet.dirty) {
        val =
          state.worksheet.entryValue !== null
            ? state.worksheet.entryValue
            : parseFloat(state.worksheet.entry);
      } else {
        val = ctx.row.get();
      }
    } else {
      val = getCurrentNumber();
    }
    if (typeof val !== 'number' || !Number.isFinite(val)) {
      triggerError('Invalid number');
      return;
    }
    regs[slot] = val;
    saveWorksheets();
    if (!state.worksheet) {
      state.waitingForOperand = true;
    }
    setStatus(`Stored to M${slot}`);
    updateDisplay();
    return;
  }
  if (mode === 'rcl') {
    const val = regs[slot] || 0;
    if (state.worksheet) {
      const ctx = getActiveWorksheetContext();
      if (!ctx || typeof ctx.row.set !== 'function' || ctx.row.kind === 'choice') {
        setStatus(ctx && ctx.row.kind === 'choice' ? 'Press 2ND SET to change' : 'Press CPT to compute');
        return;
      }
      const formatted = formatWorksheetValue(val, ctx.row);
      if (formatted === 'Error') {
        triggerError('Overflow');
        return;
      }
      state.worksheet.entry = formatted;
      state.worksheet.entryValue = val;
      state.worksheet.dirty = true;
      state.waitingForOperand = true;
      setStatus(`Recalled M${slot}`);
      updateDisplay();
      return;
    }
    if (!setCurrentNumeric(val)) return;
    state.waitingForOperand = true;
    setStatus(`Recalled M${slot}`);
    updateDisplay();
  }
}

function memoryAction(type) {
  if (type === 'sto') {
    state.pendingMemory = 'sto';
    setStatus('STO: press 0-9');
  } else if (type === 'mrc') {
    state.pendingMemory = 'rcl';
    setStatus('RCL: press 0-9');
  }
}

function clearInvFlag() {
  state.inv = false;
  const invKeyEl = document.getElementById('invKey');
  if (invKeyEl) invKeyEl.classList.remove('active');
}

function specialFunction(name) {
  if (state.worksheet) return;
  const value = getCurrentNumber();
  let result = value;
  if (name === 'sqrt') {
    if (value < 0) {
      triggerError('Square root of negative number');
      return;
    }
    result = Math.sqrt(value);
    setStatus('Square root');
  } else if (name === 'percent') {
    result = value / 100;
    setStatus('Percent');
  } else if (name === 'inv' || name === 'reciprocal') {
    if (value === 0) {
      triggerError('Division by zero');
      return;
    }
    result = 1 / value;
    setStatus('Inverse (1/x)');
  } else if (name === 'square') {
    result = value * value;
    setStatus('Square');
  } else if (name === 'rand') {
    result = Math.random();
    setStatus('Random value');
  } else if (name === 'ln') {
    if (value <= 0) {
      triggerError('Logarithm of non-positive number');
      return;
    }
    result = Math.log(value);
    setStatus('Natural log');
  } else if (name === 'exp10') {
    result = Math.pow(10, value);
    setStatus('10^x');
  } else if (name === 'exp') {
    result = Math.exp(value);
    setStatus('e^x');
  } else if (name === 'round') {
    const formatted = formatDisplayNumber(value);
    if (formatted === 'Error') {
      triggerError('Math error');
      return;
    }
    result = Number(formatted);
    setStatus('Rounded');
  } else if (name === 'factorial') {
    const res = computeFactorial(value);
    if (res.error) {
      triggerError(res.error);
      return;
    }
    result = res.value;
    setStatus('Factorial');
  } else if (name === 'sin') {
    if (state.hyp) {
      if (state.inv) {
        result = Math.asinh(value);
        setStatus('SINH inverse');
        clearInvFlag();
      } else {
        result = Math.sinh(value);
        setStatus('SINH');
      }
    } else if (state.inv) {
      clearInvFlag();
      if (value < -1 || value > 1) {
        triggerError('Domain error for asin');
        return;
      }
      result = Math.asin(value) * (180 / Math.PI);
      setStatus('SIN inverse');
    } else {
      result = Math.sin((value * Math.PI) / 180);
      setStatus('SIN');
    }
  } else if (name === 'cos') {
    if (state.hyp) {
      if (state.inv) {
        clearInvFlag();
        if (value < 1) {
          triggerError('Domain error for acosh');
          return;
        }
        result = Math.acosh(value);
        setStatus('COSH inverse');
      } else {
        result = Math.cosh(value);
        setStatus('COSH');
      }
    } else if (state.inv) {
      clearInvFlag();
      if (value < -1 || value > 1) {
        triggerError('Domain error for acos');
        return;
      }
      result = Math.acos(value) * (180 / Math.PI);
      setStatus('COS inverse');
    } else {
      result = Math.cos((value * Math.PI) / 180);
      setStatus('COS');
    }
  } else if (name === 'tan') {
    if (state.hyp) {
      if (state.inv) {
        clearInvFlag();
        if (value <= -1 || value >= 1) {
          triggerError('Domain error for atanh');
          return;
        }
        result = Math.atanh(value);
        setStatus('TANH inverse');
      } else {
        result = Math.tanh(value);
        setStatus('TANH');
      }
    } else if (state.inv) {
      clearInvFlag();
      result = Math.atan(value) * (180 / Math.PI);
      setStatus('TAN inverse');
    } else {
      const mod180 = ((value % 180) + 180) % 180;
      if (Math.abs(mod180 - 90) < 1e-12) {
        triggerError('Domain error for tan');
        return;
      }
      result = Math.tan((value * Math.PI) / 180);
      setStatus('TAN');
    }
  } else if (name === 'asin') {
    if (value < -1 || value > 1) {
      triggerError('Domain error for asin');
      return;
    }
    result = Math.asin(value) * (180 / Math.PI);
    setStatus('SIN inverse');
  } else if (name === 'acos') {
    if (value < -1 || value > 1) {
      triggerError('Domain error for acos');
      return;
    }
    result = Math.acos(value) * (180 / Math.PI);
    setStatus('COS inverse');
  } else if (name === 'atan') {
    result = Math.atan(value) * (180 / Math.PI);
    setStatus('TAN inverse');
  }
  if (!setCurrentNumeric(result)) return;
  state.waitingForOperand = true;
  updateDisplay();
  announce(`${statusEl.textContent}: ${displayEl.textContent}`);
}

function computeFactorial(n) {
  if (!Number.isFinite(n) || n < 0 || !Number.isInteger(n)) {
    return { error: 'x! requires a non-negative integer' };
  }
  if (n > 69) {
    return { error: 'Overflow (max 69!)' };
  }
  let value = 1;
  for (let i = 2; i <= n; i++) {
    value *= i;
  }
  return { value };
}

function computePermutation(n, r) {
  if (!Number.isFinite(n) || !Number.isFinite(r) || !Number.isInteger(n) || !Number.isInteger(r)) {
    return { error: 'nPr requires non-negative integers' };
  }
  if (n < 0 || r < 0 || r > n) {
    return { error: 'nPr requires 0 <= r <= n' };
  }
  let result = 1;
  for (let i = 0; i < r; i++) {
    result *= n - i;
    if (!Number.isFinite(result)) {
      return { error: 'Overflow' };
    }
  }
  return { value: result };
}

function computeCombination(n, r) {
  if (!Number.isFinite(n) || !Number.isFinite(r) || !Number.isInteger(n) || !Number.isInteger(r)) {
    return { error: 'nCr requires non-negative integers' };
  }
  if (n < 0 || r < 0 || r > n) {
    return { error: 'nCr requires 0 <= r <= n' };
  }
  const k = Math.min(r, n - r);
  let result = 1;
  for (let i = 1; i <= k; i++) {
    result = (result * (n - k + i)) / i;
    if (!Number.isFinite(result)) {
      return { error: 'Overflow' };
    }
  }
  return { value: Math.round(result) };
}

function setTVMVariable(variable) {
  state.worksheet = null;
  clearCptFlash();
  state.mode = 'TVM';
  const value = getCurrentNumber();
  if (!Number.isFinite(value)) {
    triggerError('Invalid number');
    return;
  }
  if (formatDisplayNumber(value) === 'Error') {
    triggerError('Overflow');
    return;
  }
  state.tvm[variable] = value;
  state.cptMode = false;
  state.lastCptTarget = variable;
  if (!setCurrentNumeric(state.tvm[variable])) return;
  state.waitingForOperand = true;
  saveTVM();
  setStatus(`${variable} set to ${formatDisplayNumber(state.tvm[variable])}`);
  updateDisplay();
  announce(`${variable} set to ${displayEl.textContent}`);
}

function computeTVMTarget(variable) {
  const result = FinanceKey.tvm.solve(variable, state.tvm);
  if (result.error) {
    triggerError(result.error);
    return;
  }
  if (formatDisplayNumber(result.value) === 'Error') {
    triggerError('Overflow');
    return;
  }
  state.error = false;
  state.tvm[variable] = result.value;
  state.cptMode = false;
  state.lastCptTarget = variable;
  if (!setCurrentNumeric(state.tvm[variable])) return;
  state.waitingForOperand = true;
  saveTVM();
  setStatus(`Computed ${variable}`);
  updateDisplay();
  announce(`Computed ${variable}: ${displayEl.textContent}`);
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
  announce('Compute mode: press N, I/Y, PV, PMT or FV');
}

function handleTVM(variable) {
  if (state.lastCptTarget === null && state.mode === 'TVM' && state.waitingForOperand) {
    computeTVMTarget(variable);
  } else {
    setTVMVariable(variable);
  }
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
        setStatus('SET applies to worksheet choice rows');
      }
      break;
    case 'reset':
      startResetPrompt();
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
  } else if (command === 'backspace') {
    backspace();
  }
}

function toggleSecond() {
  state.second = !state.second;
  syncKeyPressed(secondKey, state.second);
  setStatus(state.second ? '2ND enabled' : '2ND disabled');
  updateDisplay();
}

function toggleInv() {
  state.inv = !state.inv;
  syncKeyPressed(document.getElementById('invKey'), state.inv);
  setStatus(state.inv ? 'INV enabled' : 'INV disabled');
  updateDisplay();
}

function toggleHyp() {
  state.hyp = !state.hyp;
  setStatus(state.hyp ? 'HYP enabled' : 'HYP disabled');
  updateDisplay();
  announce(`HYP ${state.hyp ? 'enabled' : 'disabled'}`);
}

function handleControl(action, value) {
  clearError();
  if (state.pendingReset) {
    if (action === 'equals') {
      confirmReset();
      return;
    }
    state.pendingReset = false;
    if (action === 'system' && (value === 'clear-entry' || value === 'quit')) {
      setStatus('Reset cancelled');
      updateDisplay();
      return;
    }
    updateDisplay();
  }
  if (state.pendingMemory) {
    if (action === 'digit' && value >= '0' && value <= '9') {
      executeMemorySlot(state.pendingMemory, Number(value));
      return;
    }
    if (action === 'toggle-second') {
      return toggleSecond();
    }
    state.pendingMemory = null;
    if (action === 'system' && (value === 'clear-entry' || value === 'quit')) {
      setStatus('Memory operation cancelled');
      return;
    }
  }
  if (action === 'digit') return inputDigit(value);
  if (action === 'decimal') return inputDecimal();
  if (action === 'sign') return toggleSign();
  if (action === 'clear') return clearAll();
  if (action === 'memory') return memoryAction(value);
  if (action === 'operator') return applyOperator(value);
  if (action === 'equals') return handleEquals();
  if (action === 'special') return specialFunction(value);
  if (action === 'paren') return value === 'open' ? openParen() : closeParen();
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
      case 'xpy':
        handleMultiplyPY();
        break;
      case 'k':
        handleKMode();
        break;
      case 'cpt':
        handleCPT();
        break;
      case 'clr-tvm':
        clearTVM();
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
    syncKeyPressed(secondKey, false);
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
    handleControl('digit', key);
  } else if (key === '.') {
    event.preventDefault();
    handleControl('decimal');
  } else if (key === '+' || key === '-' || key === '*' || key === '/') {
    event.preventDefault();
    handleControl('operator', key);
  } else if (key === '(') {
    event.preventDefault();
    handleControl('paren', 'open');
  } else if (key === ')') {
    event.preventDefault();
    handleControl('paren', 'close');
  } else if (key === 'Enter' || key === '=') {
    event.preventDefault();
    handleControl('equals');
  } else if (key === 'ArrowUp' && state.worksheet) {
    event.preventDefault();
    handleControl('edit', 'del');
  } else if (key === 'ArrowDown' && state.worksheet) {
    event.preventDefault();
    handleControl('system', 'ins');
  } else if (key === 'Backspace' || key === 'ArrowRight') {
    event.preventDefault();
    handleControl('edit', 'backspace');
  } else if (key === 'Escape') {
    event.preventDefault();
    handleControl('system', 'quit');
  }
});

window.addEventListener('resize', fitDisplayText);

loadTVM();
loadWorksheets();
updateDisplay();
