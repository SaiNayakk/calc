(function (root) {
  'use strict';

  const registerWorksheet = root.FinanceKey && root.FinanceKey.registerWorksheet;
  if (typeof registerWorksheet !== 'function') {
    throw new Error('ui/worksheet.js must be loaded before ui/worksheets-finance.js');
  }

  const DAY_COUNT_MODES = ['ACT', '360'];
  const DEPR_METHODS = ['SL', 'SYD', 'DB', 'DBX'];
  const BOND_FREQS = ['2/Y', '1/Y'];
  const DEFAULT_ISO_DATE = '1990-12-31';

  let lastAmortKey = '';
  let lastAmortResult = null;

  function roundVal(value) {
    return Math.round((value + Number.EPSILON) * 1e10) / 1e10;
  }

  function worksheetsApi() {
    return root.FinanceKey && root.FinanceKey.worksheets;
  }

  function tvmApi() {
    return root.FinanceKey && root.FinanceKey.tvm;
  }

  function isFiniteNum(v) {
    return typeof v === 'number' && Number.isFinite(v);
  }

  function parseIsoDate(str) {
    if (typeof str !== 'string') return null;
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str.trim());
    if (!match) return null;
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    if (month < 1 || month > 12 || day < 1 || day > 31) return null;
    const d = new Date(Date.UTC(year, month - 1, day));
    if (
      d.getUTCFullYear() !== year ||
      d.getUTCMonth() !== month - 1 ||
      d.getUTCDate() !== day
    ) {
      return null;
    }
    return str.trim();
  }

  function parseMmddyy(num) {
    if (!isFiniteNum(num) || num < 0) {
      return { error: 'Invalid date; use MM.DDYY' };
    }
    const scaled = Math.round(num * 10000);
    if (Math.abs(num * 10000 - scaled) > 1e-6) {
      return { error: 'Invalid date; use MM.DDYY' };
    }
    const month = Math.floor(scaled / 10000);
    const ddyy = scaled % 10000;
    const day = Math.floor(ddyy / 100);
    const yy = ddyy % 100;
    if (month < 1 || month > 12 || day < 1 || day > 31) {
      return { error: 'Invalid date; use MM.DDYY' };
    }
    const year = yy >= 50 ? 1900 + yy : 2000 + yy;
    const d = new Date(Date.UTC(year, month - 1, day));
    if (
      d.getUTCFullYear() !== year ||
      d.getUTCMonth() !== month - 1 ||
      d.getUTCDate() !== day
    ) {
      return { error: 'Invalid calendar date' };
    }
    const iso = `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    return { iso };
  }

  function isoToMmddyy(iso) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
    if (!match) return '12.3190';
    const yy = String(Number(match[1]) % 100).padStart(2, '0');
    return `${match[2]}.${match[3]}${yy}`;
  }

  // --- AMORT Worksheet (2ND PV) ---

  function defaultAmortState() {
    return { p1: 1, p2: null, bal: 0, prn: 0, int: 0 };
  }

  function loadAmortState(raw) {
    const state = defaultAmortState();
    if (!raw || typeof raw !== 'object') return state;
    if (Number.isInteger(raw.p1) && raw.p1 >= 1) state.p1 = raw.p1;
    if (Number.isInteger(raw.p2) && raw.p2 >= 1) state.p2 = raw.p2;
    if (isFiniteNum(raw.bal)) state.bal = raw.bal;
    if (isFiniteNum(raw.prn)) state.prn = raw.prn;
    if (isFiniteNum(raw.int)) state.int = raw.int;
    return state;
  }

  function getAmortP2(amortState, appState) {
    if (Number.isInteger(amortState.p2) && amortState.p2 >= 1) {
      return amortState.p2;
    }
    const py = appState && appState.tvm ? appState.tvm.PY : 1;
    return isFiniteNum(py) && py >= 1 ? Math.max(1, Math.round(py)) : 1;
  }

  function computeAmortValues(amortState, appState) {
    const ws = worksheetsApi();
    const tvm = tvmApi();
    if (!ws || !tvm) return { error: 'Amortization engine not loaded' };

    const reg = (appState && appState.tvm) || {};
    const IY = isFiniteNum(reg.IY) ? reg.IY : 0;
    const PY = isFiniteNum(reg.PY) && reg.PY > 0 ? reg.PY : 1;
    const CY = isFiniteNum(reg.CY) && reg.CY > 0 ? reg.CY : PY;
    const PV = isFiniteNum(reg.PV) ? reg.PV : 0;
    const BGN = Boolean(reg.BGN);
    let pmt = isFiniteNum(reg.PMT) ? reg.PMT : 0;

    const p1 = amortState.p1;
    const p2 = getAmortP2(amortState, appState);
    const cacheKey = `${p1}|${p2}|${reg.N || 0}|${IY}|${PY}|${CY}|${PV}|${pmt}|${reg.FV || 0}|${BGN ? 1 : 0}`;
    if (cacheKey === lastAmortKey && lastAmortResult) {
      return lastAmortResult;
    }

    if (pmt === 0) {
      const solved = tvm.solve('PMT', reg);
      if (solved.error) return solved;
      pmt = solved.value;
    }

    const effIY = CY === PY ? IY : tvm.periodicRate(IY, PY, CY) * PY * 100;
    const res = ws.amortize({ IY: effIY, PY, PV, PMT: pmt, BGN, p1, p2 });
    if (res.error) return res;

    const out = {
      bal: roundVal(res.balance),
      prn: roundVal(res.principal),
      int: roundVal(res.interest),
    };
    lastAmortKey = cacheKey;
    lastAmortResult = out;
    return out;
  }

  function makeAmortRow(id, field, amortState, appState) {
    return {
      id,
      label: id,
      kind: 'computed',
      get() {
        const res = computeAmortValues(amortState, appState);
        if (res.error) return 0;
        amortState.bal = res.bal;
        amortState.prn = res.prn;
        amortState.int = res.int;
        return amortState[field];
      },
      compute() {
        const res = computeAmortValues(amortState, appState);
        if (res.error) return res;
        amortState.bal = res.bal;
        amortState.prn = res.prn;
        amortState.int = res.int;
        return { value: res[field] };
      },
    };
  }

  registerWorksheet('AMORT', {
    title: 'AMORT',
    stateKey: 'amort',
    initState: defaultAmortState,
    loadState: loadAmortState,
    resetState(amortState) {
      amortState.p1 = 1;
      amortState.p2 = null;
      amortState.bal = 0;
      amortState.prn = 0;
      amortState.int = 0;
      lastAmortKey = '';
      lastAmortResult = null;
    },
    rows(amortState, appState) {
      return [
        {
          id: 'P1',
          label: 'P1',
          kind: 'input',
          get: () => amortState.p1,
          set(v) {
            if (!Number.isInteger(v) || v < 1) {
              return { error: 'P1 must be an integer >= 1' };
            }
            amortState.p1 = v;
          },
        },
        {
          id: 'P2',
          label: 'P2',
          kind: 'input',
          get: () => getAmortP2(amortState, appState),
          set(v) {
            if (!Number.isInteger(v) || v < 1) {
              return { error: 'P2 must be an integer >= 1' };
            }
            amortState.p2 = v;
          },
        },
        makeAmortRow('BAL', 'bal', amortState, appState),
        makeAmortRow('PRN', 'prn', amortState, appState),
        makeAmortRow('INT', 'int', amortState, appState),
      ];
    },
  });

  // --- DEPR Worksheet (2ND 4) ---

  function defaultDeprState() {
    return {
      method: 'SL',
      life: 1,
      m01: 1,
      cst: 0,
      sal: 0,
      yr: 1,
      dbRate: 200,
      computed: {},
    };
  }

  function loadDeprState(raw) {
    const state = defaultDeprState();
    if (!raw || typeof raw !== 'object') return state;
    if (typeof raw.method === 'string' && DEPR_METHODS.includes(raw.method)) {
      state.method = raw.method;
    }
    if (isFiniteNum(raw.life) && raw.life > 0) state.life = raw.life;
    if (Number.isInteger(raw.m01) && raw.m01 >= 1 && raw.m01 <= 12) state.m01 = raw.m01;
    if (isFiniteNum(raw.cst) && raw.cst >= 0) state.cst = raw.cst;
    if (isFiniteNum(raw.sal) && raw.sal >= 0) state.sal = raw.sal;
    if (Number.isInteger(raw.yr) && raw.yr >= 1) state.yr = raw.yr;
    if (isFiniteNum(raw.dbRate) && raw.dbRate > 0) state.dbRate = raw.dbRate;
    return state;
  }

  function makeDeprComputedRow(id, field, deprState) {
    return {
      id,
      label: id,
      kind: 'computed',
      get: () => (deprState.computed[id] !== undefined ? deprState.computed[id] : 0),
      compute() {
        const ws = worksheetsApi();
        if (!ws) return { error: 'Depreciation engine not loaded' };
        const res = ws.depreciate({
          method: deprState.method,
          cost: deprState.cst,
          salvage: deprState.sal,
          life: deprState.life,
          year: deprState.yr,
          startMonth: deprState.m01,
          dbRate: deprState.dbRate,
        });
        if (res.error) return res;
        deprState.computed.DEP = roundVal(res.dep);
        deprState.computed.RBV = roundVal(res.rbv);
        deprState.computed.RDV = roundVal(res.rdv);
        return { value: res[field] };
      },
    };
  }

  registerWorksheet('DEPR', {
    title: 'DEPR',
    stateKey: 'depr',
    initState: defaultDeprState,
    loadState: loadDeprState,
    resetState(deprState) {
      deprState.method = 'SL';
      deprState.life = 1;
      deprState.m01 = 1;
      deprState.cst = 0;
      deprState.sal = 0;
      deprState.yr = 1;
      deprState.dbRate = 200;
      deprState.computed = {};
    },
    rows(deprState) {
      return [
        {
          id: 'METHOD',
          label: 'METHOD',
          kind: 'choice',
          choices: DEPR_METHODS,
          get: () => deprState.method,
          set(v) {
            if (DEPR_METHODS.includes(v)) {
              deprState.method = v;
              deprState.computed = {};
            }
          },
        },
        {
          id: 'LIFE',
          label: 'LIFE',
          kind: 'input',
          get: () => deprState.life,
          set(v) {
            if (v <= 0) return { error: 'LIFE must be greater than 0' };
            deprState.life = v;
            deprState.computed = {};
          },
        },
        {
          id: 'M01',
          label: 'M01',
          kind: 'input',
          get: () => deprState.m01,
          set(v) {
            if (!Number.isInteger(v) || v < 1 || v > 12) {
              return { error: 'M01 must be an integer 1-12' };
            }
            deprState.m01 = v;
            deprState.computed = {};
          },
        },
        {
          id: 'CST',
          label: 'CST',
          kind: 'input',
          get: () => deprState.cst,
          set(v) {
            if (v < 0) return { error: 'CST must be >= 0' };
            deprState.cst = v;
            deprState.computed = {};
          },
        },
        {
          id: 'SAL',
          label: 'SAL',
          kind: 'input',
          get: () => deprState.sal,
          set(v) {
            if (v < 0) return { error: 'SAL must be >= 0' };
            deprState.sal = v;
            deprState.computed = {};
          },
        },
        {
          id: 'YR',
          label: 'YR',
          kind: 'input',
          get: () => deprState.yr,
          set(v) {
            if (!Number.isInteger(v) || v < 1) {
              return { error: 'YR must be an integer >= 1' };
            }
            deprState.yr = v;
            deprState.computed = {};
          },
        },
        {
          id: 'DB_PCT',
          label: 'DB%',
          kind: 'input',
          get: () => deprState.dbRate,
          set(v) {
            if (v <= 0) return { error: 'DB% must be greater than 0' };
            deprState.dbRate = v;
            deprState.computed = {};
          },
        },
        makeDeprComputedRow('DEP', 'dep', deprState),
        makeDeprComputedRow('RBV', 'rbv', deprState),
        makeDeprComputedRow('RDV', 'rdv', deprState),
      ];
    },
  });

  // --- BOND Worksheet (2ND 9) ---

  function defaultBondState() {
    return {
      sdt: DEFAULT_ISO_DATE,
      cpn: 0,
      rdt: DEFAULT_ISO_DATE,
      rv: 100,
      dayCount: 'ACT',
      freq: '2/Y',
      yld: 0,
      pri: 0,
      ai: 0,
    };
  }

  function loadBondState(raw) {
    const state = defaultBondState();
    if (!raw || typeof raw !== 'object') return state;
    const sdt = parseIsoDate(raw.sdt);
    const rdt = parseIsoDate(raw.rdt);
    if (sdt) state.sdt = sdt;
    if (rdt) state.rdt = rdt;
    if (isFiniteNum(raw.cpn) && raw.cpn >= 0) state.cpn = raw.cpn;
    if (isFiniteNum(raw.rv) && raw.rv > 0) state.rv = raw.rv;
    if (typeof raw.dayCount === 'string' && DAY_COUNT_MODES.includes(raw.dayCount)) {
      state.dayCount = raw.dayCount;
    }
    if (typeof raw.freq === 'string' && BOND_FREQS.includes(raw.freq)) {
      state.freq = raw.freq;
    }
    if (isFiniteNum(raw.yld)) state.yld = raw.yld;
    if (isFiniteNum(raw.pri)) state.pri = raw.pri;
    if (isFiniteNum(raw.ai)) state.ai = raw.ai;
    return state;
  }

  function bondParams(bondState) {
    return {
      settlement: bondState.sdt,
      maturity: bondState.rdt,
      couponPct: bondState.cpn,
      redemption: bondState.rv,
      frequency: bondState.freq === '1/Y' ? 1 : 2,
      dayCount: bondState.dayCount,
    };
  }

  registerWorksheet('BOND', {
    title: 'BOND',
    stateKey: 'bond',
    initState: defaultBondState,
    loadState: loadBondState,
    resetState(bondState) {
      Object.assign(bondState, defaultBondState());
    },
    rows(bondState) {
      return [
        {
          id: 'SDT',
          label: 'SDT',
          kind: 'input',
          get: () => isoToMmddyy(bondState.sdt),
          set(v) {
            const parsed = parseMmddyy(v);
            if (parsed.error) return parsed;
            bondState.sdt = parsed.iso;
          },
        },
        {
          id: 'CPN',
          label: 'CPN',
          kind: 'input',
          get: () => bondState.cpn,
          set(v) {
            if (v < 0) return { error: 'CPN must be >= 0' };
            bondState.cpn = v;
          },
        },
        {
          id: 'RDT',
          label: 'RDT',
          kind: 'input',
          get: () => isoToMmddyy(bondState.rdt),
          set(v) {
            const parsed = parseMmddyy(v);
            if (parsed.error) return parsed;
            bondState.rdt = parsed.iso;
          },
        },
        {
          id: 'RV',
          label: 'RV',
          kind: 'input',
          get: () => bondState.rv,
          set(v) {
            if (v <= 0) return { error: 'RV must be > 0' };
            bondState.rv = v;
          },
        },
        {
          id: 'DAY',
          label: 'DAY',
          kind: 'choice',
          choices: DAY_COUNT_MODES,
          get: () => bondState.dayCount,
          set(v) {
            if (DAY_COUNT_MODES.includes(v)) bondState.dayCount = v;
          },
        },
        {
          id: 'FREQ',
          label: 'FREQ',
          kind: 'choice',
          choices: BOND_FREQS,
          get: () => bondState.freq,
          set(v) {
            if (BOND_FREQS.includes(v)) bondState.freq = v;
          },
        },
        {
          id: 'YLD',
          label: 'YLD',
          kind: 'input',
          get: () => bondState.yld,
          set(v) {
            bondState.yld = v;
          },
          compute() {
            const ws = worksheetsApi();
            if (!ws) return { error: 'Bond engine not loaded' };
            const params = bondParams(bondState);
            const res = ws.bondYield(Object.assign({}, params, { price: bondState.pri }));
            if (res.error) return res;
            bondState.yld = roundVal(res.value);
            const priced = ws.bondPrice(Object.assign({}, params, { yieldPct: res.value }));
            if (!priced.error) {
              bondState.ai = roundVal(priced.accrued);
            }
            return { value: res.value };
          },
        },
        {
          id: 'PRI',
          label: 'PRI',
          kind: 'input',
          get: () => bondState.pri,
          set(v) {
            bondState.pri = v;
          },
          compute() {
            const ws = worksheetsApi();
            if (!ws) return { error: 'Bond engine not loaded' };
            const res = ws.bondPrice(Object.assign({}, bondParams(bondState), { yieldPct: bondState.yld }));
            if (res.error) return res;
            bondState.pri = roundVal(res.price);
            bondState.ai = roundVal(res.accrued);
            return { value: res.price };
          },
        },
        {
          id: 'AI',
          label: 'AI',
          kind: 'computed',
          get: () => bondState.ai,
          compute() {
            const ws = worksheetsApi();
            if (!ws) return { error: 'Bond engine not loaded' };
            const res = ws.bondPrice(Object.assign({}, bondParams(bondState), { yieldPct: bondState.yld }));
            if (res.error) return res;
            bondState.ai = roundVal(res.accrued);
            return { value: res.accrued };
          },
        },
      ];
    },
  });

  // --- DATE Worksheet (2ND 1) ---

  function defaultDateState() {
    return {
      dt1: DEFAULT_ISO_DATE,
      dt2: DEFAULT_ISO_DATE,
      dbd: 0,
      dayCount: 'ACT',
    };
  }

  function loadDateState(raw) {
    const state = defaultDateState();
    if (!raw || typeof raw !== 'object') return state;
    const dt1 = parseIsoDate(raw.dt1);
    const dt2 = parseIsoDate(raw.dt2);
    if (dt1) state.dt1 = dt1;
    if (dt2) state.dt2 = dt2;
    if (Number.isInteger(raw.dbd)) state.dbd = raw.dbd;
    if (typeof raw.dayCount === 'string' && DAY_COUNT_MODES.includes(raw.dayCount)) {
      state.dayCount = raw.dayCount;
    }
    return state;
  }

  registerWorksheet('DATE', {
    title: 'DATE',
    stateKey: 'date',
    initState: defaultDateState,
    loadState: loadDateState,
    resetState(dateState) {
      Object.assign(dateState, defaultDateState());
    },
    rows(dateState) {
      return [
        {
          id: 'DT1',
          label: 'DT1',
          kind: 'input',
          get: () => isoToMmddyy(dateState.dt1),
          set(v) {
            const parsed = parseMmddyy(v);
            if (parsed.error) return parsed;
            dateState.dt1 = parsed.iso;
          },
        },
        {
          id: 'DT2',
          label: 'DT2',
          kind: 'input',
          get: () => isoToMmddyy(dateState.dt2),
          set(v) {
            const parsed = parseMmddyy(v);
            if (parsed.error) return parsed;
            dateState.dt2 = parsed.iso;
          },
          compute() {
            const ws = worksheetsApi();
            if (!ws) return { error: 'Date engine not loaded' };
            const res = ws.addDays(dateState.dt1, dateState.dbd);
            if (res && typeof res === 'object' && res.error) return res;
            if (typeof res !== 'string') return { error: 'Date calculation error' };
            dateState.dt2 = res;
            return { value: Number(isoToMmddyy(res)) };
          },
        },
        {
          id: 'DBD',
          label: 'DBD',
          kind: 'input',
          get: () => dateState.dbd,
          set(v) {
            if (!Number.isInteger(v)) return { error: 'DBD must be an integer' };
            dateState.dbd = v;
          },
          compute() {
            const ws = worksheetsApi();
            if (!ws) return { error: 'Date engine not loaded' };
            const res = ws.dateDiff(dateState.dt1, dateState.dt2, dateState.dayCount);
            if (res && typeof res === 'object' && res.error) return res;
            dateState.dbd = res;
            return { value: res };
          },
        },
        {
          id: 'DAY',
          label: 'DAY',
          kind: 'choice',
          choices: DAY_COUNT_MODES,
          get: () => dateState.dayCount,
          set(v) {
            if (DAY_COUNT_MODES.includes(v)) dateState.dayCount = v;
          },
        },
      ];
    },
  });

  // --- BRKEVN Worksheet (2ND 6) ---

  function defaultBrkevnState() {
    return { fc: 0, vc: 0, p: 0, pft: 0, q: 0 };
  }

  function loadBrkevnState(raw) {
    const state = defaultBrkevnState();
    if (!raw || typeof raw !== 'object') return state;
    for (const k of ['fc', 'vc', 'p', 'pft', 'q']) {
      if (isFiniteNum(raw[k])) state[k] = raw[k];
    }
    return state;
  }

  function makeBrkevnRow(id, stateField, target, s) {
    return {
      id,
      label: id,
      kind: 'input',
      get: () => s[stateField],
      set(v) {
        s[stateField] = v;
      },
      compute() {
        const ws = worksheetsApi();
        if (!ws) return { error: 'Breakeven engine not loaded' };
        const res = ws.solveBreakeven(target, {
          fixed: s.fc,
          varCost: s.vc,
          price: s.p,
          profit: s.pft,
          quantity: s.q,
        });
        if (res.error) return res;
        s[stateField] = roundVal(res.value);
        return res;
      },
    };
  }

  registerWorksheet('BRKEVN', {
    title: 'BRKEVN',
    stateKey: 'brkevn',
    initState: defaultBrkevnState,
    loadState: loadBrkevnState,
    resetState(s) {
      Object.assign(s, defaultBrkevnState());
    },
    rows(s) {
      return [
        makeBrkevnRow('FC', 'fc', 'fixed', s),
        makeBrkevnRow('VC', 'vc', 'varCost', s),
        makeBrkevnRow('P', 'p', 'price', s),
        makeBrkevnRow('PFT', 'pft', 'profit', s),
        makeBrkevnRow('Q', 'q', 'quantity', s),
      ];
    },
  });

  // --- PROFIT Worksheet (2ND 3) ---

  function defaultProfitState() {
    return { cst: 0, sel: 0, mar: 0 };
  }

  function loadProfitState(raw) {
    const state = defaultProfitState();
    if (!raw || typeof raw !== 'object') return state;
    for (const k of ['cst', 'sel', 'mar']) {
      if (isFiniteNum(raw[k])) state[k] = raw[k];
    }
    return state;
  }

  function makeProfitRow(id, field, buildOpts, s) {
    return {
      id,
      label: id,
      kind: 'input',
      get: () => s[field],
      set(v) {
        s[field] = v;
      },
      compute() {
        const ws = worksheetsApi();
        if (!ws) return { error: 'Profit margin engine not loaded' };
        const res = ws.profitMargin(buildOpts(s));
        if (res.error) return res;
        s[field] = roundVal(res.value);
        return res;
      },
    };
  }

  registerWorksheet('PROFIT', {
    title: 'PROFIT',
    stateKey: 'profit',
    initState: defaultProfitState,
    loadState: loadProfitState,
    resetState(s) {
      Object.assign(s, defaultProfitState());
    },
    rows(s) {
      return [
        makeProfitRow('CST', 'cst', (st) => ({ selling: st.sel, margin: st.mar }), s),
        makeProfitRow('SEL', 'sel', (st) => ({ cost: st.cst, margin: st.mar }), s),
        makeProfitRow('MAR', 'mar', (st) => ({ cost: st.cst, selling: st.sel }), s),
      ];
    },
  });

  // --- Delta % Worksheet (2ND 5) ---

  function defaultPctChangeState() {
    return { oldVal: 0, newVal: 0, pct: 0, pd: 1 };
  }

  function loadPctChangeState(raw) {
    const state = defaultPctChangeState();
    if (!raw || typeof raw !== 'object') return state;
    for (const k of ['oldVal', 'newVal', 'pct']) {
      if (isFiniteNum(raw[k])) state[k] = raw[k];
    }
    if (isFiniteNum(raw.pd) && raw.pd > 0) state.pd = raw.pd;
    return state;
  }

  function solvePeriods(s) {
    if (s.oldVal === 0) return { error: 'OLD cannot be 0 when solving for #PD' };
    const ratio = s.newVal / s.oldVal;
    const base = 1 + s.pct / 100;
    if (ratio <= 0) return { error: 'OLD and NEW must have the same non-zero sign' };
    if (base <= 0) return { error: '%CH must be greater than -100' };
    if (s.pct === 0) return { error: '%CH cannot be 0 when solving for #PD' };
    const periods = Math.log(ratio) / Math.log(base);
    if (!Number.isFinite(periods) || periods <= 0) {
      return { error: 'No positive #PD solution' };
    }
    return { value: periods };
  }

  function makePctRow(id, label, field, buildOpts, s) {
    return {
      id,
      label,
      kind: 'input',
      get: () => s[field],
      set(v) {
        s[field] = v;
      },
      compute() {
        const ws = worksheetsApi();
        if (!ws) return { error: 'Percent change engine not loaded' };
        const res = ws.percentChange(buildOpts(s));
        if (res.error) return res;
        s[field] = roundVal(res.value);
        return res;
      },
    };
  }

  registerWorksheet('PCT_CHANGE', {
    title: 'Δ%',
    stateKey: 'pctchange',
    initState: defaultPctChangeState,
    loadState: loadPctChangeState,
    resetState(s) {
      Object.assign(s, defaultPctChangeState());
    },
    rows(s) {
      return [
        makePctRow('OLD', 'OLD', 'oldVal', (st) => ({ new: st.newVal, pct: st.pct, periods: st.pd }), s),
        makePctRow('NEW', 'NEW', 'newVal', (st) => ({ old: st.oldVal, pct: st.pct, periods: st.pd }), s),
        makePctRow('CH', '%CH', 'pct', (st) => ({ old: st.oldVal, new: st.newVal, periods: st.pd }), s),
        {
          id: 'PD',
          label: '#PD',
          kind: 'input',
          get: () => s.pd,
          set(v) {
            if (v <= 0) return { error: '#PD must be > 0' };
            s.pd = v;
          },
          compute() {
            const res = solvePeriods(s);
            if (res.error) return res;
            s.pd = roundVal(res.value);
            return res;
          },
        },
      ];
    },
  });

  // --- ICONV Worksheet (2ND 2) ---

  function defaultIconvState() {
    return { nom: 0, eff: 0, cy: 1 };
  }

  function loadIconvState(raw) {
    const state = defaultIconvState();
    if (!raw || typeof raw !== 'object') return state;
    if (isFiniteNum(raw.nom)) state.nom = raw.nom;
    if (isFiniteNum(raw.eff)) state.eff = raw.eff;
    if (isFiniteNum(raw.cy) && raw.cy > 0) state.cy = raw.cy;
    return state;
  }

  registerWorksheet('ICONV', {
    title: 'ICONV',
    stateKey: 'iconv',
    initState: defaultIconvState,
    loadState: loadIconvState,
    resetState(s) {
      Object.assign(s, defaultIconvState());
    },
    rows(s) {
      return [
        {
          id: 'NOM',
          label: 'NOM',
          kind: 'input',
          get: () => s.nom,
          set(v) {
            s.nom = v;
          },
          compute() {
            const tvm = tvmApi();
            if (!tvm) return { error: 'TVM engine not loaded' };
            if (!(s.cy > 0)) return { error: 'C/Y must be > 0' };
            if (1 + s.eff / 100 <= 0) return { error: 'EFF must be > -100%' };
            const val = tvm.nominalRate(s.eff, s.cy);
            if (!Number.isFinite(val)) return { error: 'Invalid ICONV inputs' };
            s.nom = roundVal(val);
            return { value: val };
          },
        },
        {
          id: 'EFF',
          label: 'EFF',
          kind: 'input',
          get: () => s.eff,
          set(v) {
            s.eff = v;
          },
          compute() {
            const tvm = tvmApi();
            if (!tvm) return { error: 'TVM engine not loaded' };
            if (!(s.cy > 0)) return { error: 'C/Y must be > 0' };
            if (1 + s.nom / 100 / s.cy < 0) return { error: 'NOM rate too low for C/Y' };
            const val = tvm.effectiveRate(s.nom, s.cy);
            if (!Number.isFinite(val)) return { error: 'Invalid ICONV inputs' };
            s.eff = roundVal(val);
            return { value: val };
          },
        },
        {
          id: 'CY',
          label: 'C/Y',
          kind: 'input',
          get: () => s.cy,
          set(v) {
            if (v <= 0) return { error: 'C/Y must be > 0' };
            s.cy = v;
          },
        },
      ];
    },
  });
})(typeof globalThis !== 'undefined' ? globalThis : this);
