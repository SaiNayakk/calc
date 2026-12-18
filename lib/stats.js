(function (root) {
  'use strict';

  const MODELS = new Set(['LIN', 'LN', 'EXP', 'PWR']);

  function normalizeModel(model) {
    if (typeof model !== 'string') return '';
    return model.trim().toUpperCase();
  }

  /**
   * One-variable summary statistics for `xs` with optional `freqs`.
   */
  function oneVar(xs, freqs) {
    if (!Array.isArray(xs) || xs.length === 0) {
      return { error: 'At least one value is required' };
    }

    const hasFreqs = freqs !== undefined && freqs !== null;
    if (hasFreqs && (!Array.isArray(freqs) || freqs.length !== xs.length)) {
      return { error: 'freqs must be an array with the same length as xs' };
    }

    let n = 0;
    let sumX = 0;
    let sumX2 = 0;

    for (let i = 0; i < xs.length; i++) {
      const x = Number(xs[i]);
      if (!Number.isFinite(x)) {
        return { error: 'All xs values must be finite numbers' };
      }
      const f = hasFreqs ? Number(freqs[i]) : 1;
      if (!Number.isFinite(f) || f < 0) {
        return { error: 'All frequencies must be finite non-negative numbers' };
      }
      n += f;
      sumX += f * x;
      sumX2 += f * x * x;
    }

    if (n <= 0) {
      return { error: 'Total frequency n must be positive' };
    }

    const mean = sumX / n;
    let ss = 0;
    for (let i = 0; i < xs.length; i++) {
      const x = Number(xs[i]);
      const f = hasFreqs ? Number(freqs[i]) : 1;
      const d = x - mean;
      ss += f * d * d;
    }

    const sigmaX = Math.sqrt(ss / n);
    const sx = n > 1 ? Math.sqrt(ss / (n - 1)) : null;

    return {
      n,
      mean: mean === 0 ? 0 : mean,
      sumX: sumX === 0 ? 0 : sumX,
      sumX2: sumX2 === 0 ? 0 : sumX2,
      sx,
      sigmaX,
    };
  }

  function validatePoints(points, minLength) {
    if (!Array.isArray(points) || points.length < minLength) {
      return { error: `At least ${minLength} point${minLength === 1 ? '' : 's'} required` };
    }
    const clean = new Array(points.length);
    for (let i = 0; i < points.length; i++) {
      const p = points[i];
      if (!p || typeof p !== 'object') {
        return { error: 'Each point must be an object { x, y }' };
      }
      const x = Number(p.x);
      const y = Number(p.y);
      if (!Number.isFinite(x) || !Number.isFinite(y)) {
        return { error: 'Each point must have finite numeric x and y' };
      }
      clean[i] = { x, y };
    }
    return { points: clean };
  }

  /**
   * Two-variable summary statistics for `points` (`[{ x, y }]`).
   */
  function twoVar(points) {
    const check = validatePoints(points, 1);
    if (check.error) return check;

    const pts = check.points;
    const n = pts.length;
    let sumX = 0;
    let sumY = 0;
    let sumX2 = 0;
    let sumY2 = 0;
    let sumXY = 0;

    for (let i = 0; i < n; i++) {
      const { x, y } = pts[i];
      sumX += x;
      sumY += y;
      sumX2 += x * x;
      sumY2 += y * y;
      sumXY += x * y;
    }

    const meanX = sumX / n;
    const meanY = sumY / n;
    let ssX = 0;
    let ssY = 0;
    for (let i = 0; i < n; i++) {
      const dx = pts[i].x - meanX;
      const dy = pts[i].y - meanY;
      ssX += dx * dx;
      ssY += dy * dy;
    }

    const sigmaX = Math.sqrt(ssX / n);
    const sigmaY = Math.sqrt(ssY / n);
    const sx = n > 1 ? Math.sqrt(ssX / (n - 1)) : null;
    const sy = n > 1 ? Math.sqrt(ssY / (n - 1)) : null;

    return {
      n,
      meanX: meanX === 0 ? 0 : meanX,
      meanY: meanY === 0 ? 0 : meanY,
      sx,
      sy,
      sigmaX,
      sigmaY,
      sumX: sumX === 0 ? 0 : sumX,
      sumY: sumY === 0 ? 0 : sumY,
      sumX2: sumX2 === 0 ? 0 : sumX2,
      sumY2: sumY2 === 0 ? 0 : sumY2,
      sumXY: sumXY === 0 ? 0 : sumXY,
    };
  }

  /**
   * Fit regression model ('LIN', 'LN', 'EXP', 'PWR') to `points` (`[{ x, y }]`).
   */
  function regress(points, model) {
    const m = normalizeModel(model);
    if (!MODELS.has(m)) {
      return { error: `Unknown regression model: ${model}` };
    }

    const check = validatePoints(points, 2);
    if (check.error) return check;

    const pts = check.points;
    const n = pts.length;
    const tx = new Array(n);
    const ty = new Array(n);
    let sumTx = 0;
    let sumTy = 0;

    for (let i = 0; i < n; i++) {
      const { x, y } = pts[i];
      if ((m === 'LN' || m === 'PWR') && x <= 0) {
        return { error: `${m} regression requires all x > 0` };
      }
      if ((m === 'EXP' || m === 'PWR') && y <= 0) {
        return { error: `${m} regression requires all y > 0` };
      }
      const vx = (m === 'LN' || m === 'PWR') ? Math.log(x) : x;
      const vy = (m === 'EXP' || m === 'PWR') ? Math.log(y) : y;
      tx[i] = vx;
      ty[i] = vy;
      sumTx += vx;
      sumTy += vy;
    }

    const meanTx = sumTx / n;
    const meanTy = sumTy / n;
    let sxx = 0;
    let syy = 0;
    let sxy = 0;

    for (let i = 0; i < n; i++) {
      const dx = tx[i] - meanTx;
      const dy = ty[i] - meanTy;
      sxx += dx * dx;
      syy += dy * dy;
      sxy += dx * dy;
    }

    if (sxx === 0) {
      return { error: 'Cannot compute regression when x values have zero variance' };
    }

    const B = sxy / sxx;
    const A = meanTy - B * meanTx;
    let r = syy === 0 ? 0 : sxy / Math.sqrt(sxx * syy);
    if (r > 1) r = 1;
    if (r < -1) r = -1;

    let a;
    let b;
    if (m === 'LIN' || m === 'LN') {
      a = A;
      b = B;
    } else if (m === 'EXP') {
      a = Math.exp(A);
      b = Math.exp(B);
    } else {
      a = Math.exp(A);
      b = B;
    }

    if (!Number.isFinite(a) || !Number.isFinite(b) || !Number.isFinite(r)) {
      return { error: 'Regression parameters overflowed numeric range' };
    }

    return {
      a: a === 0 ? 0 : a,
      b: b === 0 ? 0 : b,
      r: r === 0 ? 0 : r,
    };
  }

  /**
   * Predict y given model, parameters (a, b), and x.
   */
  function predictY(model, a, b, x) {
    const m = normalizeModel(model);
    if (!MODELS.has(m)) {
      return { error: `Unknown regression model: ${model}` };
    }
    const na = Number(a);
    const nb = Number(b);
    const nx = Number(x);
    if (!Number.isFinite(na) || !Number.isFinite(nb) || !Number.isFinite(nx)) {
      return { error: 'Parameters a, b, and x must be finite numbers' };
    }

    let result;
    if (m === 'LIN') {
      result = na + nb * nx;
    } else if (m === 'LN') {
      if (nx <= 0) return { error: 'x must be positive for LN model' };
      result = na + nb * Math.log(nx);
    } else if (m === 'EXP') {
      if (nb <= 0) return { error: 'Base b must be positive for EXP model' };
      result = na * Math.pow(nb, nx);
    } else {
      if (nx <= 0) return { error: 'x must be positive for PWR model' };
      result = na * Math.pow(nx, nb);
    }

    if (!Number.isFinite(result)) {
      return { error: 'Predicted y is out of numeric range' };
    }
    return { value: result === 0 ? 0 : result };
  }

  /**
   * Predict x given model, parameters (a, b), and y.
   */
  function predictX(model, a, b, y) {
    const m = normalizeModel(model);
    if (!MODELS.has(m)) {
      return { error: `Unknown regression model: ${model}` };
    }
    const na = Number(a);
    const nb = Number(b);
    const ny = Number(y);
    if (!Number.isFinite(na) || !Number.isFinite(nb) || !Number.isFinite(ny)) {
      return { error: 'Parameters a, b, and y must be finite numbers' };
    }

    let result;
    if (m === 'LIN') {
      if (nb === 0) return { error: 'Slope b cannot be zero when solving for x' };
      result = (ny - na) / nb;
    } else if (m === 'LN') {
      if (nb === 0) return { error: 'Slope b cannot be zero when solving for x' };
      result = Math.exp((ny - na) / nb);
    } else if (m === 'EXP') {
      if (na === 0 || ny / na <= 0) {
        return { error: 'y/a must be positive for EXP model' };
      }
      if (nb <= 0 || nb === 1) {
        return { error: 'Base b must be positive and not equal to 1 for EXP model' };
      }
      result = Math.log(ny / na) / Math.log(nb);
    } else {
      if (na === 0 || ny / na <= 0) {
        return { error: 'y/a must be positive for PWR model' };
      }
      if (nb === 0) return { error: 'Exponent b cannot be zero when solving for x' };
      result = Math.pow(ny / na, 1 / nb);
    }

    if (!Number.isFinite(result)) {
      return { error: 'Predicted x is out of numeric range' };
    }
    return { value: result === 0 ? 0 : result };
  }

  const api = {
    oneVar,
    twoVar,
    regress,
    predictY,
    predictX,
  };

  root.FinanceKey = root.FinanceKey || {};
  root.FinanceKey.stats = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
