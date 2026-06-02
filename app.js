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
  tvm: { N: 0, IY: 0, PV: 0, PMT: 0, FV: 0, PY: 1, BGN: false },
  cashflows: [],
  lastCptTarget: null,
  lastAnswer: 0,
  stats: [],
};

function updateDisplay() {
  displayEl.textContent = state.current;
  storedEl.textContent = `N=${state.tvm.N} I/Y=${state.tvm.IY} PV=${state.tvm.PV} PMT=${state.tvm.PMT} FV=${state.tvm.FV} P/Y=${state.tvm.PY} BGN=${state.tvm.BGN ? 'ON' : 'OFF'}`;
  modeEl.textContent = `Mode: ${state.mode}`;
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
  state.tvm = { N: 0, IY: 0, PV: 0, PMT: 0, FV: 0, PY: state.tvm.PY, BGN: state.tvm.BGN };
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
  setStatus(`BGN ${state.tvm.BGN ? 'enabled' : 'disabled'}`);
  updateDisplay();
}

function setPaymentPerYear() {
  const value = parseFloat(state.current);
  state.tvm.PY = Number.isFinite(value) && value > 0 ? value : 1;
  state.waitingForOperand = true;
  setStatus(`P/Y set to ${state.tvm.PY}`);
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
  return Math.round(value * 1e12) / 1e12;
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
  } else if (name === 'inv') {
    result = value === 0 ? 0 : 1 / value;
    setStatus('Inverse');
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
    result = Math.sin((value * Math.PI) / 180);
    setStatus('SIN');
  } else if (name === 'cos') {
    result = Math.cos((value * Math.PI) / 180);
    setStatus('COS');
  } else if (name === 'tan') {
    result = Math.tan((value * Math.PI) / 180);
    setStatus('TAN');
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
  state.lastCptTarget = variable;
  state.waitingForOperand = true;
  setStatus(`${variable} set to ${state.tvm[variable]}`);
  updateDisplay();
}

function computeTVMTarget(variable) {
  const { N, IY, PV, PMT, FV } = state.tvm;
  const i = IY / 100;
  let result = state.tvm[variable];
  try {
    if (variable === 'FV') {
      if (i === 0) result = PV + PMT * N;
      else result = PV * Math.pow(1 + i, N) + PMT * (Math.pow(1 + i, N) - 1) / i;
    }
    if (variable === 'PV') {
      if (i === 0) result = FV - PMT * N;
      else result = (FV - PMT * (Math.pow(1 + i, N) - 1) / i) / Math.pow(1 + i, N);
    }
    if (variable === 'N') {
      result = Math.log((PMT / i + FV) / (PMT / i + PV)) / Math.log(1 + i);
    }
    if (variable === 'IY') {
      result = 100 * (Math.pow((FV - PMT / i) / (PV - PMT / i), 1 / N) - 1);
    }
    if (variable === 'PMT') {
      if (i === 0) result = (FV - PV) / N;
      else result = (FV - PV * Math.pow(1 + i, N)) * i / (Math.pow(1 + i, N) - 1);
    }
  } catch (error) {
    result = 0;
  }
  state.tvm[variable] = round(result);
  state.current = String(state.tvm[variable]);
  setStatus(`Computed ${variable}`);
  updateDisplay();
}

function handleCPT() {
  state.waitingForOperand = true;
  state.lastCptTarget = null;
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
    case 'py':
      setPaymentPerYear();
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
}

function handleControl(action, value) {
  if (action === 'digit') return inputDigit(value);
  if (action === 'decimal') return inputDecimal();
  if (action === 'sign') return toggleSign();
  if (action === 'clear') return clearAll();
  if (action === 'memory') return memoryAction(value);
  if (action === 'operator') return applyOperator(value);
  if (action === 'equals') return handleEquals();
  if (action === 'special') return specialFunction(value);
  if (action === 'toggle-second') return toggleSecond();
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
        if (value === 'py') {
          setPaymentPerYear();
        } else if (state.lastCptTarget === null && state.mode === 'TVM' && state.waitingForOperand) {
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

updateDisplay();
