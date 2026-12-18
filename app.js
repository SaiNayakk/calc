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
  error: false,
  tvm: { N: 0, IY: 0, PV: 0, PMT: 0, FV: 0, PY: 1, CY: 1, BGN: false },
  cashflows: [],
  lastCptTarget: null,
  lastAnswer: 0,
  stats: [],
};

const TVM_STORAGE_KEY = 'financekey_tvm_registers';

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
  if (annCpt) annCpt.classList.toggle('active', Boolean(state.cptMode));
}

function updateDisplay() {
  displayEl.textContent = state.current;
  storedEl.textContent = `N=${state.tvm.N} I/Y=${state.tvm.IY} PV=${state.tvm.PV} PMT=${state.tvm.PMT} FV=${state.tvm.FV} P/Y=${state.tvm.PY} C/Y=${state.tvm.CY} BGN=${state.tvm.BGN ? 'ON' : 'OFF'}`;
  modeEl.textContent = `Mode: ${state.mode}`;
  updateAnnunciators();
}

function clearError() {
  if (!state.error) return;
  state.error = false;
  state.current = '0';
  state.waitingForOperand = false;
  setStatus('Ready');
  updateDisplay();
}

function setStatus(message) {
  statusEl.textContent = message;
}

function inputDigit(digit) {
  if (state.waitingForOperand || state.current === '0') {
    state.current = digit;
    state.waitingForOperand = false;
  } else {
    state.current += digit;
  }
  updateDisplay();
}

function inputDecimal() {
  if (state.waitingForOperand) {
    state.current = '0.';
    state.waitingForOperand = false;
  } else if (!state.current.includes('.')) {
    state.current += '.';
  }
  updateDisplay();
}

function clearAll() {
  state.current = '0';
  state.previous = null;
  state.operator = null;
  state.waitingForOperand = false;
  state.mode = 'BASIC';
  state.cashflows = [];
  state.stats = [];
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
  state.cashflows = [];
  state.stats = [];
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
  if (state.waitingForOperand) return;
  state.current = state.current.length > 1 ? state.current.slice(0, -1) : '0';
  updateDisplay();
}

function toggleSign() {
  if (state.current === '0') return;
  state.current = state.current.startsWith('-') ? state.current.slice(1) : `-${state.current}`;
  updateDisplay();
}

function applyOperator(operator) {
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

function handleCashFlow() {
  const value = parseFloat(state.current);
  state.cashflows.push(value);
  state.current = '0';
  state.waitingForOperand = true;
  state.mode = 'CF';
  setStatus(`Cash flow ${value} stored (${state.cashflows.length})`);
  updateDisplay();
}

function computeNPV() {
  const rate = parseFloat(state.current) / 100;
  let npv = 0;
  for (let i = 0; i < state.cashflows.length; i++) {
    npv += state.cashflows[i] / Math.pow(1 + rate, i + 1);
  }
  state.current = String(round(npv));
  state.waitingForOperand = true;
  state.mode = 'CF';
  setStatus('NPV calculated');
  updateDisplay();
}

function computeIRR() {
  const cashflows = state.cashflows;
  if (cashflows.length === 0) {
    setStatus('No cashflows yet');
    return;
  }
  let guess = 0.1;
  for (let iterations = 0; iterations < 80; iterations++) {
    let f = 0;
    let df = 0;
    for (let i = 0; i < cashflows.length; i++) {
      f += cashflows[i] / Math.pow(1 + guess, i + 1);
      df -= (i + 1) * cashflows[i] / Math.pow(1 + guess, i + 2);
    }
    const next = guess - f / df;
    if (!isFinite(next)) break;
    if (Math.abs(next - guess) < 1e-8) break;
    guess = next;
  }
  state.current = String(round(guess * 100));
  state.waitingForOperand = true;
  state.mode = 'CF';
  setStatus('IRR (%) computed');
  updateDisplay();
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

function computeStats() {
  const value = parseFloat(state.current);
  state.stats.push(value);
  const count = state.stats.length;
  const sum = state.stats.reduce((total, n) => total + n, 0);
  const average = sum / count;
  const variance = state.stats.reduce((total, n) => total + Math.pow(n - average, 2), 0) / count;
  const stdev = Math.sqrt(variance);
  state.current = String(round(stdev));
  state.waitingForOperand = true;
  state.mode = 'STAT';
  setStatus(`STAT n=${count} sigma=${round(stdev)}`);
  updateDisplay();
}

function handleSystem(command) {
  switch (command) {
    case 'quit':
    case 'power':
      clearAll();
      break;
    case 'set':
      setStatus('SET mode');
      break;
    case 'ins':
      setStatus('INS mode');
      break;
    case 'data':
      setStatus('DATA mode');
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
    backspace();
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
      case 'cf':
        handleCashFlow();
        break;
      case 'npv':
        computeNPV();
        break;
      case 'irr':
        computeIRR();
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
      case 'stats':
        computeStats();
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
  } else if (key === 'Backspace') {
    event.preventDefault();
    clearError();
    backspace();
  } else if (key === 'Escape') {
    event.preventDefault();
    clearError();
    clearAll();
  }
});

loadTVM();
updateDisplay();
