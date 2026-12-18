/*
 * Time value of money engine.
 *
 * Cash-sign convention: money received is positive, money paid out is
 * negative, so PV*(1+i)^N + PMT*(1+i*BGN)*((1+i)^N-1)/i + FV = 0.
 */
(function (root) {
  const TARGETS = ['N', 'IY', 'PV', 'PMT', 'FV'];

  function num(v, fallback) {
    const n = Number(v);
    return Number.isFinite(n) ? n : fallback;
  }

  function normalize(values) {
    const v = values || {};
    const PY = num(v.PY, 1) > 0 ? num(v.PY, 1) : 1;
    const CY = num(v.CY, PY) > 0 ? num(v.CY, PY) : PY;
    return {
      N: num(v.N, 0),
      IY: num(v.IY, 0),
      PV: num(v.PV, 0),
      PMT: num(v.PMT, 0),
      FV: num(v.FV, 0),
      PY,
      CY,
      BGN: Boolean(v.BGN),
    };
  }

  function periodicRate(IY, PY, CY) {
    const py = num(PY, 1) > 0 ? num(PY, 1) : 1;
    const cy = num(CY, py) > 0 ? num(CY, py) : py;
    return Math.pow(1 + num(IY, 0) / 100 / cy, cy / py) - 1;
  }

  // Inverse of periodicRate: annual nominal % from a periodic rate.
  function annualFromPeriodic(i, PY, CY) {
    return 100 * CY * (Math.pow(1 + i, PY / CY) - 1);
  }

  function effectiveRate(nom, cy) {
    const c = num(cy, 1);
    if (!(c > 0)) return NaN;
    return 100 * (Math.pow(1 + num(nom, 0) / 100 / c, c) - 1);
  }

  function nominalRate(eff, cy) {
    const c = num(cy, 1);
    if (!(c > 0)) return NaN;
    return 100 * c * (Math.pow(1 + num(eff, 0) / 100, 1 / c) - 1);
  }

  const SMALL_RATE = 1e-10;

  // Annuity factor ((1+i)^N - 1)/i with its i -> 0 limit.
  function annuityFactor(i, N) {
    if (Math.abs(i) < SMALL_RATE) return N;
    return (Math.pow(1 + i, N) - 1) / i;
  }

  // Residual of the governing equation for a periodic rate i.
  function residual(i, v) {
    const g = Math.pow(1 + i, v.N);
    const due = v.BGN ? 1 + i : 1;
    return v.PV * g + v.PMT * due * annuityFactor(i, v.N) + v.FV;
  }

  function finite(value, message) {
    if (!Number.isFinite(value)) return { error: message || 'No solution' };
    return { value: value === 0 ? 0 : value };
  }

  function solveFV(v, i) {
    const g = Math.pow(1 + i, v.N);
    const due = v.BGN ? 1 + i : 1;
    return finite(-(v.PV * g + v.PMT * due * annuityFactor(i, v.N)));
  }

  function solvePV(v, i) {
    const g = Math.pow(1 + i, v.N);
    const due = v.BGN ? 1 + i : 1;
    if (g === 0) return { error: 'No solution' };
    return finite(-(v.PMT * due * annuityFactor(i, v.N) + v.FV) / g);
  }

  function solvePMT(v, i) {
    if (v.N === 0) return { error: 'N must not be 0' };
    const g = Math.pow(1 + i, v.N);
    const due = v.BGN ? 1 + i : 1;
    const a = due * annuityFactor(i, v.N);
    if (a === 0) return { error: 'No solution' };
    return finite(-(v.PV * g + v.FV) / a);
  }

  function hasBothSigns(v) {
    const signs = [v.PV, v.PMT, v.FV].filter((x) => x !== 0).map(Math.sign);
    return signs.includes(1) && signs.includes(-1);
  }

  function solveN(v, i) {
    if (!hasBothSigns(v)) return { error: 'Cash flows need both signs' };
    if (Math.abs(i) < SMALL_RATE) {
      if (v.PMT === 0) return { error: 'No solution' };
      return finite(-(v.PV + v.FV) / v.PMT);
    }
    if (i <= -1) return { error: 'Interest rate too low' };
    const p = (v.PMT * (v.BGN ? 1 + i : 1)) / i;
    const ratio = (p - v.FV) / (p + v.PV);
    if (!(ratio > 0) || !Number.isFinite(ratio)) return { error: 'No solution' };
    return finite(Math.log(ratio) / Math.log(1 + i));
  }

  function solveIY(v) {
    if (v.N <= 0) return { error: 'N must be positive' };
    const f = (i) => residual(i, v);
    if (!hasBothSigns(v)) return { error: 'Cash flows need both signs' };

    // Newton from a few starting points.
    const h = 1e-7;
    for (const start of [0.01, 0.1, 0.001, 0.5]) {
      let i = start;
      for (let k = 0; k < 100; k++) {
        const fi = f(i);
        const d = (f(i + h) - f(i - h)) / (2 * h);
        if (!Number.isFinite(fi) || !Number.isFinite(d) || d === 0) break;
        const next = i - fi / d;
        if (!Number.isFinite(next) || next <= -1) break;
        if (Math.abs(next - i) < 1e-13) {
          i = next;
          break;
        }
        i = next;
      }
      if (i > -1 && Number.isFinite(i) && Math.abs(f(i)) <= 1e-7 * (1 + Math.abs(v.PV) + Math.abs(v.PMT) + Math.abs(v.FV))) {
        return finite(annualFromPeriodic(i, v.PY, v.CY));
      }
    }

    // Bisection over a bracketing scan.
    const grid = [-0.99, -0.9, -0.5, -0.2, -0.1, -0.05, -0.01, 0, 0.001, 0.01, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10];
    for (let g = 0; g < grid.length - 1; g++) {
      let lo = grid[g];
      let hi = grid[g + 1];
      let flo = f(lo);
      const fhi = f(hi);
      if (!Number.isFinite(flo) || !Number.isFinite(fhi) || Math.sign(flo) === Math.sign(fhi)) continue;
      for (let k = 0; k < 200; k++) {
        const mid = (lo + hi) / 2;
        const fm = f(mid);
        if (Math.sign(fm) === Math.sign(flo)) {
          lo = mid;
          flo = fm;
        } else {
          hi = mid;
        }
      }
      return finite(annualFromPeriodic((lo + hi) / 2, v.PY, v.CY));
    }
    return { error: 'No solution' };
  }

  function solve(target, values) {
    if (!TARGETS.includes(target)) return { error: `Unknown target ${target}` };
    const v = normalize(values);
    if (target === 'IY') return solveIY(v);
    const i = periodicRate(v.IY, v.PY, v.CY);
    if (!(i > -1)) return { error: 'Interest rate too low' };
    if (target === 'FV') return solveFV(v, i);
    if (target === 'PV') return solvePV(v, i);
    if (target === 'PMT') return solvePMT(v, i);
    return solveN(v, i);
  }

  const api = { solve, periodicRate, effectiveRate, nominalRate, residual, normalize, TARGETS };
  root.FinanceKey = root.FinanceKey || {};
  root.FinanceKey.tvm = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
