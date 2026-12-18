(function (root) {
  'use strict';

  const WORKSHEETS = {};
  const MAX_CF_GROUPS = 32;
  const STAT_MODELS = ['LIN', 'LN', 'EXP', 'PWR', '1-V'];

  function roundVal(value) {
    return Math.round((value + Number.EPSILON) * 1e10) / 1e10;
  }

  function formatIndex(n) {
    return String(n).padStart(2, '0');
  }

  function registerWorksheet(id, definition) {
    WORKSHEETS[id] = Object.assign({ id }, definition);
    return WORKSHEETS[id];
  }

  // --- Cash Flow Shared State & Helpers ---

  function defaultCFState() {
    return {
      cf0: 0,
      groups: [{ amount: 0, count: 1, entered: false }],
      rate: 0,
      reinvestRate: 0,
      computed: {},
    };
  }

  function loadCFState(raw) {
    const state = defaultCFState();
    if (!raw || typeof raw !== 'object') return state;
    if (typeof raw.cf0 === 'number' && Number.isFinite(raw.cf0)) {
      state.cf0 = raw.cf0;
    }
    if (typeof raw.rate === 'number' && Number.isFinite(raw.rate)) {
      state.rate = raw.rate;
    }
    if (typeof raw.reinvestRate === 'number' && Number.isFinite(raw.reinvestRate)) {
      state.reinvestRate = raw.reinvestRate;
    }
    if (Array.isArray(raw.groups) && raw.groups.length > 0) {
      const cleaned = [];
      for (let i = 0; i < raw.groups.length && i < MAX_CF_GROUPS; i++) {
        const g = raw.groups[i];
        if (!g || typeof g !== 'object') continue;
        const amount = typeof g.amount === 'number' && Number.isFinite(g.amount) ? g.amount : 0;
        const count = Number.isInteger(g.count) && g.count >= 1 ? g.count : 1;
        cleaned.push({ amount, count, entered: Boolean(g.entered) });
      }
      if (cleaned.length > 0) {
        state.groups = cleaned;
      }
    }
    return state;
  }

  function buildCashFlowInput(cf) {
    let lastEntered = -1;
    for (let i = cf.groups.length - 1; i >= 0; i--) {
      if (cf.groups[i].entered) {
        lastEntered = i;
        break;
      }
    }
    const flows = [];
    for (let i = 0; i <= lastEntered; i++) {
      flows.push({
        amount: cf.groups[i].amount,
        count: cf.groups[i].count,
      });
    }
    return { cf0: cf.cf0, flows };
  }

  function clearCFComputed(cf) {
    cf.computed = {};
  }

  function cashflowApi() {
    return root.FinanceKey && root.FinanceKey.cashflow;
  }

  registerWorksheet('CF', {
    title: 'CF',
    stateKey: 'cf',
    initState: defaultCFState,
    loadState: loadCFState,
    resetState(cf) {
      cf.cf0 = 0;
      cf.groups = [{ amount: 0, count: 1, entered: false }];
      clearCFComputed(cf);
    },
    rows(cf) {
      const rows = [
        {
          id: 'CF0',
          label: 'CF0',
          kind: 'input',
          get: () => cf.cf0,
          set(v) {
            cf.cf0 = v;
            clearCFComputed(cf);
          },
        },
      ];
      for (let i = 0; i < cf.groups.length; i++) {
        const idx = i;
        const num = formatIndex(idx + 1);
        rows.push({
          id: `C${num}`,
          label: `C${num}`,
          kind: 'input',
          get: () => cf.groups[idx].amount,
          set(v) {
            cf.groups[idx].amount = v;
            cf.groups[idx].entered = true;
            clearCFComputed(cf);
          },
        });
        rows.push({
          id: `F${num}`,
          label: `F${num}`,
          kind: 'input',
          get: () => cf.groups[idx].count,
          set(v) {
            if (!Number.isInteger(v) || v < 1) {
              return { error: 'Frequency must be an integer >= 1' };
            }
            cf.groups[idx].count = v;
            cf.groups[idx].entered = true;
            clearCFComputed(cf);
          },
        });
      }
      return rows;
    },
    onMove(direction, rowIndex, rows, cf) {
      if (direction <= 0) return;
      const lastGroupIndex = cf.groups.length - 1;
      const lastGroup = cf.groups[lastGroupIndex];
      const row = rows[rowIndex];
      const isLastC = row && row.id === `C${formatIndex(lastGroupIndex + 1)}`;
      const isLastF = row && row.id === `F${formatIndex(lastGroupIndex + 1)}`;
      if ((isLastC || isLastF) && lastGroup && lastGroup.entered && cf.groups.length < MAX_CF_GROUPS) {
        cf.groups.push({ amount: 0, count: 1, entered: false });
      }
    },
  });

  function makeCFComputedRow(id, label, computeFn, cf) {
    return {
      id,
      label,
      kind: 'computed',
      get: () => (cf.computed[id] !== undefined ? cf.computed[id] : 0),
      compute() {
        const api = cashflowApi();
        if (!api) return { error: 'Cash flow engine not loaded' };
        const res = computeFn(api);
        if (res.error) return res;
        cf.computed[id] = roundVal(res.value);
        return res;
      },
    };
  }

  registerWorksheet('NPV', {
    title: 'NPV',
    stateKey: 'cf',
    initState: defaultCFState,
    loadState: loadCFState,
    resetState(cf) {
      cf.rate = 0;
      delete cf.computed.NPV;
      delete cf.computed.NFV;
      delete cf.computed.PB;
      delete cf.computed.DPB;
      delete cf.computed.MIRR;
    },
    rows(cf) {
      return [
        {
          id: 'I',
          label: 'I',
          kind: 'input',
          get: () => cf.rate,
          set(v) {
            cf.rate = v;
            delete cf.computed.NPV;
            delete cf.computed.NFV;
            delete cf.computed.DPB;
            delete cf.computed.MIRR;
          },
        },
        makeCFComputedRow('NPV', 'NPV', (api) => api.npv(buildCashFlowInput(cf), cf.rate), cf),
        makeCFComputedRow('NFV', 'NFV', (api) => api.nfv(buildCashFlowInput(cf), cf.rate), cf),
        makeCFComputedRow('PB', 'PB', (api) => api.payback(buildCashFlowInput(cf)), cf),
        makeCFComputedRow('DPB', 'DPB', (api) => api.discountedPayback(buildCashFlowInput(cf), cf.rate), cf),
      ];
    },
  });

  registerWorksheet('IRR', {
    title: 'IRR',
    stateKey: 'cf',
    initState: defaultCFState,
    loadState: loadCFState,
    resetState(cf) {
      cf.reinvestRate = 0;
      delete cf.computed.IRR;
      delete cf.computed.MIRR;
    },
    rows(cf) {
      return [
        makeCFComputedRow('IRR', 'IRR', (api) => api.irr(buildCashFlowInput(cf)), cf),
        {
          id: 'RI',
          label: 'RI',
          kind: 'input',
          get: () => cf.reinvestRate,
          set(v) {
            cf.reinvestRate = v;
            delete cf.computed.MIRR;
          },
        },
        makeCFComputedRow('MIRR', 'MIRR', (api) => api.mirr(buildCashFlowInput(cf), cf.rate, cf.reinvestRate), cf),
      ];
    },
  });

  // --- Statistics Shared State & Helpers ---

  function defaultStatsState() {
    return {
      points: [{ x: 0, y: 1, entered: false }],
      model: 'LIN',
      xPrime: 0,
      yPrime: 0,
      computed: {},
    };
  }

  function loadStatsState(raw) {
    const state = defaultStatsState();
    if (!raw || typeof raw !== 'object') return state;
    if (typeof raw.model === 'string' && STAT_MODELS.includes(raw.model)) {
      state.model = raw.model;
    }
    if (typeof raw.xPrime === 'number' && Number.isFinite(raw.xPrime)) {
      state.xPrime = raw.xPrime;
    }
    if (typeof raw.yPrime === 'number' && Number.isFinite(raw.yPrime)) {
      state.yPrime = raw.yPrime;
    }
    if (Array.isArray(raw.points) && raw.points.length > 0) {
      const cleaned = [];
      for (let i = 0; i < raw.points.length; i++) {
        const p = raw.points[i];
        if (!p || typeof p !== 'object') continue;
        const x = typeof p.x === 'number' && Number.isFinite(p.x) ? p.x : 0;
        const y = typeof p.y === 'number' && Number.isFinite(p.y) ? p.y : 1;
        cleaned.push({ x, y, entered: Boolean(p.entered) });
      }
      if (cleaned.length > 0) {
        state.points = cleaned;
      }
    }
    return state;
  }

  function getEnteredPoints(statState) {
    let lastEntered = -1;
    for (let i = statState.points.length - 1; i >= 0; i--) {
      if (statState.points[i].entered) {
        lastEntered = i;
        break;
      }
    }
    const pts = [];
    for (let i = 0; i <= lastEntered; i++) {
      pts.push({
        x: statState.points[i].x,
        y: statState.points[i].y,
      });
    }
    return pts;
  }

  function statsApi() {
    return root.FinanceKey && root.FinanceKey.stats;
  }

  registerWorksheet('DATA', {
    title: 'DATA',
    stateKey: 'stats',
    initState: defaultStatsState,
    loadState: loadStatsState,
    resetState(statState) {
      statState.points = [{ x: 0, y: 1, entered: false }];
      statState.computed = {};
    },
    rows(statState) {
      const rows = [];
      for (let i = 0; i < statState.points.length; i++) {
        const idx = i;
        const num = formatIndex(idx + 1);
        rows.push({
          id: `X${num}`,
          label: `X${num}`,
          kind: 'input',
          get: () => statState.points[idx].x,
          set(v) {
            statState.points[idx].x = v;
            statState.points[idx].entered = true;
            statState.computed = {};
          },
        });
        rows.push({
          id: `Y${num}`,
          label: `Y${num}`,
          kind: 'input',
          get: () => statState.points[idx].y,
          set(v) {
            statState.points[idx].y = v;
            statState.points[idx].entered = true;
            statState.computed = {};
          },
        });
      }
      return rows;
    },
    onMove(direction, rowIndex, rows, statState) {
      if (direction <= 0) return;
      const lastIndex = statState.points.length - 1;
      const lastPoint = statState.points[lastIndex];
      const row = rows[rowIndex];
      const isLastX = row && row.id === `X${formatIndex(lastIndex + 1)}`;
      const isLastY = row && row.id === `Y${formatIndex(lastIndex + 1)}`;
      if ((isLastX || isLastY) && lastPoint && lastPoint.entered) {
        statState.points.push({ x: 0, y: 1, entered: false });
      }
    },
  });

  function makeStatComputedRow(id, label, computeFn, statState) {
    return {
      id,
      label,
      kind: 'computed',
      get: () => (statState.computed[id] !== undefined ? statState.computed[id] : 0),
      compute() {
        const api = statsApi();
        if (!api) return { error: 'Statistics engine not loaded' };
        const pts = getEnteredPoints(statState);
        const res = computeFn(api, pts);
        if (res.error) return res;
        statState.computed[id] = roundVal(res.value);
        return res;
      },
    };
  }

  function computeOneVarStat(api, pts, field) {
    const xs = pts.map((p) => p.x);
    const freqs = pts.map((p) => p.y);
    const res = api.oneVar(xs, freqs);
    if (res.error) return res;
    if (res[field] === null) {
      return { error: 'Sample standard deviation requires n > 1' };
    }
    return { value: res[field] };
  }

  function computeTwoVarStat(api, pts, field) {
    const res = api.twoVar(pts);
    if (res.error) return res;
    if (res[field] === null) {
      return { error: 'Sample standard deviation requires n > 1' };
    }
    return { value: res[field] };
  }

  function computeRegressStat(api, pts, model, field) {
    const res = api.regress(pts, model);
    if (res.error) return res;
    return { value: res[field] };
  }

  registerWorksheet('STAT', {
    title: 'STAT',
    stateKey: 'stats',
    initState: defaultStatsState,
    loadState: loadStatsState,
    resetState(statState) {
      statState.model = 'LIN';
      statState.xPrime = 0;
      statState.yPrime = 0;
      statState.computed = {};
    },
    rows(statState) {
      const modeRow = {
        id: 'MODE',
        label: 'MODE',
        kind: 'choice',
        choices: STAT_MODELS,
        get: () => statState.model,
        set(v) {
          if (STAT_MODELS.includes(v)) {
            statState.model = v;
            statState.computed = {};
          }
        },
      };

      if (statState.model === '1-V') {
        return [
          modeRow,
          makeStatComputedRow('n', 'n', (api, pts) => computeOneVarStat(api, pts, 'n'), statState),
          makeStatComputedRow('xbar', 'x\u0304', (api, pts) => computeOneVarStat(api, pts, 'mean'), statState),
          makeStatComputedRow('Sx', 'Sx', (api, pts) => computeOneVarStat(api, pts, 'sx'), statState),
          makeStatComputedRow('sigmax', '\u03c3x', (api, pts) => computeOneVarStat(api, pts, 'sigmaX'), statState),
        ];
      }

      const m = statState.model;
      return [
        modeRow,
        makeStatComputedRow('n', 'n', (api, pts) => computeTwoVarStat(api, pts, 'n'), statState),
        makeStatComputedRow('xbar', 'x\u0304', (api, pts) => computeTwoVarStat(api, pts, 'meanX'), statState),
        makeStatComputedRow('Sx', 'Sx', (api, pts) => computeTwoVarStat(api, pts, 'sx'), statState),
        makeStatComputedRow('sigmax', '\u03c3x', (api, pts) => computeTwoVarStat(api, pts, 'sigmaX'), statState),
        makeStatComputedRow('ybar', 'y\u0304', (api, pts) => computeTwoVarStat(api, pts, 'meanY'), statState),
        makeStatComputedRow('Sy', 'Sy', (api, pts) => computeTwoVarStat(api, pts, 'sy'), statState),
        makeStatComputedRow('sigmay', '\u03c3y', (api, pts) => computeTwoVarStat(api, pts, 'sigmaY'), statState),
        makeStatComputedRow('a', 'a', (api, pts) => computeRegressStat(api, pts, m, 'a'), statState),
        makeStatComputedRow('b', 'b', (api, pts) => computeRegressStat(api, pts, m, 'b'), statState),
        makeStatComputedRow('r', 'r', (api, pts) => computeRegressStat(api, pts, m, 'r'), statState),
        {
          id: 'X_PRIME',
          label: "X'",
          kind: 'input',
          get: () => statState.xPrime,
          set(v) {
            statState.xPrime = v;
          },
          compute() {
            const api = statsApi();
            if (!api) return { error: 'Statistics engine not loaded' };
            const pts = getEnteredPoints(statState);
            const reg = api.regress(pts, m);
            if (reg.error) return reg;
            const res = api.predictX(m, reg.a, reg.b, statState.yPrime);
            if (res.error) return res;
            statState.xPrime = roundVal(res.value);
            return res;
          },
        },
        {
          id: 'Y_PRIME',
          label: "Y'",
          kind: 'computed',
          get: () => statState.yPrime,
          set(v) {
            statState.yPrime = v;
          },
          compute() {
            const api = statsApi();
            if (!api) return { error: 'Statistics engine not loaded' };
            const pts = getEnteredPoints(statState);
            const reg = api.regress(pts, m);
            if (reg.error) return reg;
            const res = api.predictY(m, reg.a, reg.b, statState.xPrime);
            if (res.error) return res;
            statState.yPrime = roundVal(res.value);
            return res;
          },
        },
      ];
    },
  });

  root.FinanceKey = root.FinanceKey || {};
  root.FinanceKey.WORKSHEETS = WORKSHEETS;
  root.FinanceKey.registerWorksheet = registerWorksheet;
  root.WORKSHEETS = WORKSHEETS;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { WORKSHEETS, registerWorksheet };
  }
})(typeof globalThis !== 'undefined' ? globalThis : this);
