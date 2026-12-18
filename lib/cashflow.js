(function (root) {
  'use strict';

  function parseCashFlows(cfs) {
    if (!cfs || typeof cfs !== 'object' || Array.isArray(cfs)) {
      return { error: 'Cash flows must be an object { cf0, flows }' };
    }
    const cf0 = cfs.cf0 === undefined ? 0 : Number(cfs.cf0);
    if (!Number.isFinite(cf0)) {
      return { error: 'cf0 must be a finite number' };
    }
    const flows = cfs.flows === undefined ? [] : cfs.flows;
    if (!Array.isArray(flows)) {
      return { error: 'flows must be an array' };
    }
    const expanded = [cf0];
    for (let i = 0; i < flows.length; i++) {
      const item = flows[i];
      if (!item || typeof item !== 'object') {
        return { error: 'Each flow entry must be an object { amount, count }' };
      }
      const amount = Number(item.amount);
      if (!Number.isFinite(amount)) {
        return { error: 'Flow amount must be a finite number' };
      }
      const count = item.count === undefined ? 1 : Number(item.count);
      if (!Number.isInteger(count) || count < 1) {
        return { error: 'Flow count must be an integer >= 1' };
      }
      for (let k = 0; k < count; k++) {
        expanded.push(amount);
      }
    }
    return { expanded };
  }

  /**
   * Expand grouped cash flows `{ cf0, flows: [{ amount, count }] }` into a flat array.
   */
  function expand(cfs) {
    const parsed = parseCashFlows(cfs);
    if (parsed.error) {
      throw new Error(parsed.error);
    }
    return parsed.expanded;
  }

  function finiteValue(v) {
    if (!Number.isFinite(v)) return { error: 'Result is out of numeric range' };
    return { value: v === 0 ? 0 : v };
  }

  function validateRate(ratePct, label) {
    const rPct = Number(ratePct);
    if (!Number.isFinite(rPct) || rPct <= -100) {
      return { error: `${label || 'Rate'} must be finite and greater than -100%` };
    }
    return { rate: rPct / 100 };
  }

  /**
   * Net Present Value at `ratePct` (% per period). CF0 is undiscounted at t=0.
   */
  function npv(cfs, ratePct) {
    const parsed = parseCashFlows(cfs);
    if (parsed.error) return { error: parsed.error };
    const rateCheck = validateRate(ratePct, 'ratePct');
    if (rateCheck.error) return rateCheck;

    const arr = parsed.expanded;
    const r = rateCheck.rate;
    let total = arr[0];
    if (r === 0) {
      for (let t = 1; t < arr.length; t++) {
        total += arr[t];
      }
      return finiteValue(total);
    }
    const base = 1 + r;
    for (let t = 1; t < arr.length; t++) {
      total += arr[t] / Math.pow(base, t);
    }
    return finiteValue(total);
  }

  /**
   * Net Future Value at `ratePct` (% per period) at the end of the final period.
   */
  function nfv(cfs, ratePct) {
    const parsed = parseCashFlows(cfs);
    if (parsed.error) return { error: parsed.error };
    const rateCheck = validateRate(ratePct, 'ratePct');
    if (rateCheck.error) return rateCheck;

    const arr = parsed.expanded;
    const n = arr.length - 1;
    const r = rateCheck.rate;
    if (n === 0) return finiteValue(arr[0]);

    const base = 1 + r;
    let total = 0;
    for (let t = 0; t <= n; t++) {
      total += arr[t] * Math.pow(base, n - t);
    }
    return finiteValue(total);
  }

  /**
   * Overflow-safe evaluation of NPV(u - 1) and its derivative w.r.t. r (where u = 1 + r > 0).
   * For u >= 1, evaluates f(u) = sum_{t=0..m} cf_t * u^{-t}.
   * For 0 < u < 1, evaluates g(u) = sum_{t=0..m} cf_t * u^{m - t} = u^m * f(u).
   */
  function evalIrrObjective(trimmed, r) {
    const u = 1 + r;
    const m = trimmed.length - 1;
    let val = 0;
    let deriv = 0;
    if (u >= 1) {
      // Horner from t = m down to 0 in invU = 1 / u
      const invU = 1 / u;
      let powInv = 1;
      val = trimmed[0];
      for (let t = 1; t <= m; t++) {
        powInv *= invU;
        const term = trimmed[t] * powInv;
        val += term;
        deriv -= t * term * invU;
      }
    } else {
      // u^m * f(u) = sum_{t=0..m} trimmed[t] * u^(m - t)
      let powU = 1;
      val = trimmed[m];
      for (let k = 1; k <= m; k++) {
        const cf = trimmed[m - k];
        deriv += k * cf * powU;
        powU *= u;
        val += cf * powU;
      }
    }
    return { val, deriv };
  }

  function evalSign(trimmed, r) {
    const { val } = evalIrrObjective(trimmed, r);
    return val;
  }

  /**
   * Internal Rate of Return (%), returned as `{ value }` or `{ error }`.
   */
  function irr(cfs) {
    const parsed = parseCashFlows(cfs);
    if (parsed.error) return { error: parsed.error };

    const arr = parsed.expanded;
    let start = 0;
    while (start < arr.length && arr[start] === 0) start++;
    let end = arr.length - 1;
    while (end >= start && arr[end] === 0) end--;

    if (end - start < 1) {
      return { error: 'At least two non-zero cash flows are required for IRR' };
    }

    const trimmed = arr.slice(start, end + 1);
    let hasPos = false;
    let hasNeg = false;
    let maxAbs = 0;
    for (let i = 0; i < trimmed.length; i++) {
      const v = trimmed[i];
      if (v > 0) hasPos = true;
      if (v < 0) hasNeg = true;
      const av = Math.abs(v);
      if (av > maxAbs) maxAbs = av;
    }

    if (!hasPos || !hasNeg) {
      return { error: 'No sign change in cash flows' };
    }

    const tolVal = 1e-11 * maxAbs;
    const guesses = [0.1, 0, 0.25, -0.25, 0.5, 1.0, -0.5, 2.0, -0.8, 5.0];

    for (let g = 0; g < guesses.length; g++) {
      let r = guesses[g];
      for (let iter = 0; iter < 60; iter++) {
        if (!Number.isFinite(r) || r <= -0.999999 || r > 1e6) break;
        const { val, deriv } = evalIrrObjective(trimmed, r);
        if (!Number.isFinite(val) || !Number.isFinite(deriv)) break;

        if (Math.abs(val) <= tolVal) {
          const pct = r === 0 ? 0 : r * 100;
          if (Number.isFinite(pct)) return { value: pct };
          break;
        }
        if (Math.abs(deriv) <= 1e-15 * maxAbs) break;

        const next = r - val / deriv;
        if (!Number.isFinite(next) || next <= -1 || next > 1e6) break;

        if (Math.abs(next - r) <= 1e-12 * (1 + Math.abs(next))) {
          const check = evalSign(trimmed, next);
          if (Number.isFinite(check) && Math.abs(check) <= 1e-7 * maxAbs) {
            const pct = next === 0 ? 0 : next * 100;
            if (Number.isFinite(pct)) return { value: pct };
          }
          break;
        }
        r = next;
      }
    }

    // Fallback: bracket scan across -99%..1000% followed by bisection
    const grid = [];
    for (let r = -0.99; r < -0.9; r += 0.005) grid.push(r);
    for (let r = -0.9; r < 0; r += 0.01) grid.push(r);
    for (let r = 0; r < 2; r += 0.01) grid.push(r);
    for (let r = 2; r <= 10.0001; r += 0.05) grid.push(Math.min(r, 10));

    let prevR = grid[0];
    let prevVal = evalSign(trimmed, prevR);
    if (Number.isFinite(prevVal) && Math.abs(prevVal) <= tolVal) {
      return { value: prevR * 100 };
    }

    for (let i = 1; i < grid.length; i++) {
      const curR = grid[i];
      const curVal = evalSign(trimmed, curR);
      if (!Number.isFinite(curVal)) {
        prevR = curR;
        prevVal = curVal;
        continue;
      }
      if (Math.abs(curVal) <= tolVal) {
        const pct = curR === 0 ? 0 : curR * 100;
        return { value: pct };
      }
      if (Number.isFinite(prevVal) && ((prevVal < 0 && curVal > 0) || (prevVal > 0 && curVal < 0))) {
        let lo = prevR;
        let hi = curR;
        let fLo = prevVal;
        for (let iter = 0; iter < 100; iter++) {
          const mid = 0.5 * (lo + hi);
          const fMid = evalSign(trimmed, mid);
          if (!Number.isFinite(fMid)) break;
          if (Math.abs(fMid) <= tolVal || (hi - lo) <= 1e-13 * (1 + Math.abs(mid))) {
            const pct = mid === 0 ? 0 : mid * 100;
            if (Number.isFinite(pct)) return { value: pct };
            break;
          }
          if ((fLo < 0 && fMid < 0) || (fLo > 0 && fMid > 0)) {
            lo = mid;
            fLo = fMid;
          } else {
            hi = mid;
          }
        }
      }
      prevR = curR;
      prevVal = curVal;
    }

    return { error: 'Could not find a real IRR solution' };
  }

  function computePaybackFromSeries(series) {
    let cum = series[0];
    if (cum > 0) return { value: 0 };

    let sawNegative = cum < 0;
    for (let t = 1; t < series.length; t++) {
      const cf = series[t];
      const prev = cum;
      cum += cf;
      if (prev < 0 && cum >= 0) {
        return { value: (t - 1) + (-prev) / cf };
      }
      if (cum < 0) {
        sawNegative = true;
      }
    }

    if (!sawNegative) {
      return { value: 0 };
    }
    return { error: 'Cash flows never pay back' };
  }

  /**
   * Undiscounted payback period with linear interpolation within the recovery period.
   */
  function payback(cfs) {
    const parsed = parseCashFlows(cfs);
    if (parsed.error) return { error: parsed.error };
    return computePaybackFromSeries(parsed.expanded);
  }

  /**
   * Discounted payback period at `ratePct` (%) with linear interpolation within the recovery period.
   */
  function discountedPayback(cfs, ratePct) {
    const parsed = parseCashFlows(cfs);
    if (parsed.error) return { error: parsed.error };
    const rateCheck = validateRate(ratePct, 'ratePct');
    if (rateCheck.error) return rateCheck;

    const arr = parsed.expanded;
    const base = 1 + rateCheck.rate;
    const discounted = new Array(arr.length);
    discounted[0] = arr[0];
    for (let t = 1; t < arr.length; t++) {
      discounted[t] = arr[t] / Math.pow(base, t);
    }
    return computePaybackFromSeries(discounted);
  }

  /**
   * Modified Internal Rate of Return (%), given finance and reinvestment rates (%).
   */
  function mirr(cfs, financeRatePct, reinvestRatePct) {
    const parsed = parseCashFlows(cfs);
    if (parsed.error) return { error: parsed.error };

    const finCheck = validateRate(financeRatePct, 'financeRatePct');
    if (finCheck.error) return finCheck;
    const reinvCheck = validateRate(reinvestRatePct, 'reinvestRatePct');
    if (reinvCheck.error) return reinvCheck;

    const arr = parsed.expanded;
    const n = arr.length - 1;
    if (n < 1) {
      return { error: 'At least one future cash flow is required for MIRR' };
    }

    const finBase = 1 + finCheck.rate;
    const reinvBase = 1 + reinvCheck.rate;
    let pvNeg = 0;
    let fvPos = 0;

    for (let t = 0; t <= n; t++) {
      const cf = arr[t];
      if (cf < 0) {
        pvNeg += -cf / Math.pow(finBase, t);
      } else if (cf > 0) {
        fvPos += cf * Math.pow(reinvBase, n - t);
      }
    }

    if (pvNeg <= 0 || fvPos <= 0) {
      return { error: 'MIRR requires both positive and negative cash flows' };
    }

    const rate = Math.pow(fvPos / pvNeg, 1 / n) - 1;
    if (!Number.isFinite(rate)) {
      return { error: 'MIRR overflowed numeric range' };
    }
    return finiteValue(rate * 100);
  }

  const api = {
    expand,
    npv,
    irr,
    nfv,
    payback,
    discountedPayback,
    mirr,
  };

  root.FinanceKey = root.FinanceKey || {};
  root.FinanceKey.cashflow = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
