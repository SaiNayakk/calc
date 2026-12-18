(function (root) {
  'use strict';

  const MS_PER_DAY = 86400000;
  const MAX_SCHEDULE_PERIODS = 100000;

  function err(message) {
    return { error: message };
  }

  function isFiniteNumber(v) {
    return typeof v === 'number' && Number.isFinite(v);
  }

  function isPresent(v) {
    return v !== undefined && v !== null;
  }

  // --- UTC Date Helpers ---

  function daysInMonthUTC(year, month) {
    // month is 1..12; day 0 of next month gives last day of month
    const d = new Date(0);
    d.setUTCFullYear(year, month, 0);
    d.setUTCHours(0, 0, 0, 0);
    return d.getUTCDate();
  }

  function makeUTCDateMs(year, month, day) {
    const d = new Date(0);
    d.setUTCFullYear(year, month - 1, day);
    d.setUTCHours(0, 0, 0, 0);
    return d.getTime();
  }

  function parseDateUTC(str) {
    if (typeof str !== 'string') return null;
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(str.trim());
    if (!match) return null;
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    if (month < 1 || month > 12 || day < 1 || day > 31) return null;
    const ms = makeUTCDateMs(year, month, day);
    const d = new Date(ms);
    if (
      d.getUTCFullYear() !== year ||
      d.getUTCMonth() !== month - 1 ||
      d.getUTCDate() !== day
    ) {
      return null;
    }
    return { year, month, day, ms };
  }

  function formatDateUTC(ms) {
    const d = new Date(ms);
    const y = String(d.getUTCFullYear()).padStart(4, '0');
    const m = String(d.getUTCMonth() + 1).padStart(2, '0');
    const day = String(d.getUTCDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function diff360(a, b) {
    if (a.ms > b.ms) return -diff360(b, a);
    let d1 = a.day;
    let d2 = b.day;
    if (d1 === 31) d1 = 30;
    if (d2 === 31 && d1 === 30) d2 = 30;
    return (b.year - a.year) * 360 + (b.month - a.month) * 30 + (d2 - d1);
  }

  /**
   * Compute day difference (d2 - d1) using UTC-only date math.
   * dayCount: 'ACT' (actual days) or '360' (30/360 US bond basis).
   */
  function dateDiff(d1, d2, dayCount = 'ACT') {
    const a = parseDateUTC(d1);
    const b = parseDateUTC(d2);
    if (!a || !b) return err('Invalid date; expected YYYY-MM-DD');

    const mode = typeof dayCount === 'string' ? dayCount.toUpperCase() : '';
    if (mode === 'ACT') {
      return Math.round((b.ms - a.ms) / MS_PER_DAY);
    }
    if (mode === '360') {
      return diff360(a, b);
    }
    return err("Invalid dayCount; expected 'ACT' or '360'");
  }

  /**
   * Add an integer number of UTC days to a 'YYYY-MM-DD' date string.
   */
  function addDays(d1, days) {
    const a = parseDateUTC(d1);
    if (!a) return err('Invalid date; expected YYYY-MM-DD');
    if (!Number.isInteger(days)) return err('days must be an integer');
    const resMs = a.ms + days * MS_PER_DAY;
    if (!Number.isFinite(resMs)) return err('Resulting date out of range');
    return formatDateUTC(resMs);
  }

  // --- Amortization Worksheet ---

  function runAmortSchedule(opts, defaultP1ToOne) {
    if (!opts || typeof opts !== 'object') return err('Options object required');
    const IY = opts.IY;
    const PY = opts.PY === undefined ? 1 : opts.PY;
    const PV = opts.PV;
    const PMT = opts.PMT;
    const BGN = Boolean(opts.BGN);

    if (!isFiniteNumber(IY) || !isFiniteNumber(PY) || !isFiniteNumber(PV) || !isFiniteNumber(PMT)) {
      return err('IY, PY, PV, and PMT must be finite numbers');
    }
    if (PY <= 0) return err('PY must be greater than 0');

    const r = IY / 100 / PY;
    if (!Number.isFinite(r) || 1 + r <= 0) {
      return err('Invalid periodic interest rate');
    }

    const rawP2 = opts.p2 !== undefined ? opts.p2 : (opts.N ?? opts.n ?? opts.periods);
    let p1 = opts.p1;
    let p2 = rawP2;

    if (p1 === undefined && defaultP1ToOne) p1 = 1;
    if (p1 !== undefined && p2 === undefined && !defaultP1ToOne) p2 = p1;

    if (!Number.isInteger(p1) || p1 < 1) return err('p1 must be an integer >= 1');
    if (!Number.isInteger(p2) || p2 < p1) return err('p2 must be an integer >= p1');
    if (p2 > MAX_SCHEDULE_PERIODS) return err(`p2 exceeds maximum of ${MAX_SCHEDULE_PERIODS}`);

    let balance = PV;
    let sumPrincipal = 0;
    let sumInterest = 0;
    const rows = [];

    for (let period = 1; period <= p2; period++) {
      // In BGN mode, period 1 payment occurs at t=0 before any interest accrues.
      const interest = BGN && period === 1 ? 0 : -balance * r;
      const principal = PMT - interest;
      balance += principal;

      if (!Number.isFinite(interest) || !Number.isFinite(principal) || !Number.isFinite(balance)) {
        return err('Amortization calculation overflow');
      }

      if (period >= p1) {
        sumInterest += interest;
        sumPrincipal += principal;
        rows.push({
          period,
          payment: PMT,
          interest,
          principal,
          balance
        });
      }
    }

    return {
      rows,
      balance,
      principal: sumPrincipal,
      interest: sumInterest
    };
  }

  /**
   * BA II Plus AMORT worksheet for payments p1..p2 inclusive.
   */
  function amortize(opts) {
    const res = runAmortSchedule(opts, false);
    if (res.error) return res;
    return {
      balance: res.balance,
      principal: res.principal,
      interest: res.interest
    };
  }

  /**
   * Full amortization schedule rows for periods p1..p2 (or 1..N).
   */
  function schedule(opts) {
    const res = runAmortSchedule(opts, true);
    if (res.error) return res;
    return res.rows;
  }

  // --- Depreciation Worksheet ---

  /**
   * BA II Plus DEPR worksheet supporting SL, SYD, DB, and DBX with partial first year.
   */
  function depreciate(opts) {
    if (!opts || typeof opts !== 'object') return err('Options object required');
    const method = typeof opts.method === 'string' ? opts.method.toUpperCase() : '';
    if (!['SL', 'SYD', 'DB', 'DBX'].includes(method)) {
      return err("method must be 'SL', 'SYD', 'DB', or 'DBX'");
    }

    const cost = opts.cost;
    const salvage = opts.salvage === undefined ? 0 : opts.salvage;
    const life = opts.life;
    const year = opts.year;
    const startMonth = opts.startMonth === undefined ? 1 : opts.startMonth;
    const dbRate = opts.dbRate === undefined ? 200 : opts.dbRate;

    if (
      !isFiniteNumber(cost) ||
      !isFiniteNumber(salvage) ||
      !isFiniteNumber(life) ||
      !isFiniteNumber(year) ||
      !isFiniteNumber(startMonth) ||
      !isFiniteNumber(dbRate)
    ) {
      return err('All numeric depreciation inputs must be finite numbers');
    }
    if (cost < 0 || salvage < 0 || cost < salvage) {
      return err('Require 0 <= salvage <= cost');
    }
    if (life <= 0) return err('life must be greater than 0');
    if (!Number.isInteger(year) || year < 1) return err('year must be an integer >= 1');
    if (!Number.isInteger(startMonth) || startMonth < 1 || startMonth > 12) {
      return err('startMonth must be an integer from 1 to 12');
    }
    if (dbRate <= 0) return err('dbRate must be greater than 0');

    const f1 = (13 - startMonth) / 12;
    const depreciableBase = cost - salvage;
    const sydDenom = (life * (life + 1)) / 2;
    const dbFactor = dbRate / 100 / life;

    let rbv = cost;
    let rdv = depreciableBase;
    let dep = 0;
    let switchedToSL = false;

    for (let y = 1; y <= year; y++) {
      if (rdv <= 0) {
        dep = 0;
        continue;
      }

      if (method === 'SL') {
        const yearFrac = y === 1 ? f1 : 1;
        dep = (depreciableBase / life) * yearFrac;
      } else if (method === 'SYD') {
        const factor = y === 1 ? life * f1 : life - y + 2 - f1;
        dep = factor > 0 ? (depreciableBase * factor) / sydDenom : 0;
      } else if (method === 'DB') {
        const yearFrac = y === 1 ? f1 : 1;
        dep = rbv * dbFactor * yearFrac;
      } else {
        // DBX: declining balance switching to straight-line over remaining life
        const elapsed = y === 1 ? 0 : f1 + (y - 2);
        const remLife = life - elapsed;
        if (remLife <= 0) {
          dep = 0;
        } else {
          const yearFrac = Math.min(remLife, y === 1 ? f1 : 1);
          const slDep = (rdv / remLife) * yearFrac;
          if (switchedToSL) {
            dep = slDep;
          } else {
            const dbDep = rbv * dbFactor * yearFrac;
            if (slDep > dbDep) {
              switchedToSL = true;
              dep = slDep;
            } else {
              dep = dbDep;
            }
          }
        }
      }

      if (dep < 0) dep = 0;
      if (dep > rdv) dep = rdv;

      rbv -= dep;
      rdv -= dep;
      // Clean floating-point dust when fully depreciated to salvage
      if (rdv < 1e-12 && rdv > -1e-12) {
        rbv = salvage;
        rdv = 0;
      }
    }

    if (!Number.isFinite(dep) || !Number.isFinite(rbv) || !Number.isFinite(rdv)) {
      return err('Depreciation calculation overflow');
    }

    return { dep, rbv, rdv };
  }

  // --- Bond Worksheet ---

  function couponDateBack(maturity, k, stepMonths) {
    const totalMonths = maturity.year * 12 + (maturity.month - 1) - k * stepMonths;
    const year = Math.floor(totalMonths / 12);
    const month = ((totalMonths % 12) + 12) % 12 + 1;
    const day = Math.min(maturity.day, daysInMonthUTC(year, month));
    const ms = makeUTCDateMs(year, month, day);
    return { year, month, day, ms };
  }

  function parseBondSchedule(opts) {
    if (!opts || typeof opts !== 'object') return err('Options object required');

    const sett = parseDateUTC(opts.settlement);
    const mat = parseDateUTC(opts.maturity);
    if (!sett || !mat) return err('Invalid settlement or maturity date; expected YYYY-MM-DD');
    if (sett.ms >= mat.ms) return err('settlement must be strictly before maturity');

    const couponPct = opts.couponPct;
    const redemption = opts.redemption === undefined ? 100 : opts.redemption;
    const frequency = opts.frequency === undefined ? 2 : opts.frequency;
    const dayCount = opts.dayCount === undefined ? 'ACT' : opts.dayCount;

    if (!isFiniteNumber(couponPct) || couponPct < 0) {
      return err('couponPct must be a finite number >= 0');
    }
    if (!isFiniteNumber(redemption) || redemption <= 0) {
      return err('redemption must be a finite number > 0');
    }
    if (!Number.isInteger(frequency) || frequency <= 0 || 12 % frequency !== 0) {
      return err('frequency must be 1, 2, 4, or 12');
    }

    const dcMode = typeof dayCount === 'string' ? dayCount.toUpperCase() : '';
    if (dcMode !== 'ACT' && dcMode !== '360') {
      return err("dayCount must be 'ACT' or '360'");
    }

    const stepMonths = 12 / frequency;
    let k = 1;
    let nextCoupon = mat;
    let prevCoupon = couponDateBack(mat, 1, stepMonths);

    while (prevCoupon.ms > sett.ms) {
      k += 1;
      nextCoupon = prevCoupon;
      prevCoupon = couponDateBack(mat, k, stepMonths);
      if (k > MAX_SCHEDULE_PERIODS) return err('Maturity range too large');
    }

    const N = k;
    let A;
    let E;
    if (dcMode === 'ACT') {
      A = Math.round((sett.ms - prevCoupon.ms) / MS_PER_DAY);
      E = Math.round((nextCoupon.ms - prevCoupon.ms) / MS_PER_DAY);
    } else {
      E = 360 / frequency;
      A = Math.min(E, Math.max(0, diff360(prevCoupon, sett)));
    }

    if (E <= 0) return err('Invalid coupon period length');

    const DSC = E - A;
    const w = DSC / E;
    const coupon = couponPct / frequency;
    const accrued = coupon * (A / E);

    return { N, w, coupon, couponPct, accrued, redemption, frequency };
  }

  function dirtyPriceFromYield(sched, yieldPct) {
    const y = yieldPct / 100 / sched.frequency;
    if (!Number.isFinite(y) || 1 + y <= 0) return NaN;

    const { N, w, coupon, redemption } = sched;
    if (N === 1) {
      return (redemption + coupon) / (1 + w * y);
    }
    if (Math.abs(y) < 1e-10) {
      // Taylor expansion around y = 0 avoids 0/0 cancellation
      const sumDisc = N - y * ((N * (N - 1)) / 2 + N * w);
      const redDisc = 1 - y * (N - 1 + w);
      return coupon * sumDisc + redemption * redDisc;
    }

    const base = 1 + y;
    const pvCouponsAndRedemption =
      coupon * (1 + (1 - Math.pow(base, -(N - 1))) / y) +
      redemption * Math.pow(base, -(N - 1));
    return pvCouponsAndRedemption * Math.pow(base, -w);
  }

  /**
   * Clean price, accrued interest, and dirty price per 100 face value.
   */
  function bondPrice(opts) {
    const sched = parseBondSchedule(opts);
    if (sched.error) return sched;

    const yieldPct = opts.yieldPct;
    if (!isFiniteNumber(yieldPct)) return err('yieldPct must be a finite number');

    const y = yieldPct / 100 / sched.frequency;
    if (1 + y <= 0) return err('yieldPct too low for compounding frequency');

    const dirty = dirtyPriceFromYield(sched, yieldPct);
    if (!Number.isFinite(dirty)) return err('Bond price calculation overflow');

    const accrued = sched.accrued;
    const price = dirty - accrued;
    return { price, accrued, dirty };
  }

  /**
   * Numeric solve for annualized yieldPct given clean price.
   */
  function bondYield(opts) {
    const sched = parseBondSchedule(opts);
    if (sched.error) return sched;

    const cleanPrice = opts.price;
    if (!isFiniteNumber(cleanPrice) || cleanPrice <= 0) {
      return err('price must be a finite number > 0');
    }

    const targetDirty = cleanPrice + sched.accrued;
    if (!Number.isFinite(targetDirty) || targetDirty <= 0) {
      return err('Dirty price must be > 0');
    }

    // Closed form exists for the final coupon period (N === 1)
    if (sched.N === 1) {
      const y = ((sched.redemption + sched.coupon) / targetDirty - 1) / sched.w;
      if (!Number.isFinite(y) || 1 + y <= 0) {
        return err('No valid yield exists for the given price');
      }
      return { value: y * sched.frequency * 100 };
    }

    const minYieldPct = -100 * sched.frequency;
    const f = (yp) => dirtyPriceFromYield(sched, yp) - targetDirty;

    // Bracket root on (minYieldPct, +inf) where f is strictly decreasing
    const f0 = f(0);
    if (!Number.isFinite(f0)) return err('Unable to evaluate bond yield at 0%');
    if (Math.abs(f0) < 1e-12) return { value: 0 };

    let lo;
    let hi;
    if (f0 > 0) {
      lo = 0;
      hi = Math.max(sched.couponPct || 0, 10);
      let fHi = f(hi);
      let stepUp = 0;
      while ((!Number.isFinite(fHi) || fHi > 0) && stepUp < 60) {
        hi *= 2;
        fHi = f(hi);
        stepUp++;
      }
      if (!Number.isFinite(fHi) || fHi > 0) {
        return err('Unable to bracket upper bound for bond yield');
      }
    } else {
      hi = 0;
      lo = Math.max(minYieldPct + 1e-6, -5);
      let fLo = f(lo);
      let stepDown = 0;
      while (Number.isFinite(fLo) && fLo < 0 && stepDown < 60) {
        hi = lo;
        lo = (minYieldPct + lo) / 2;
        fLo = f(lo);
        stepDown++;
      }
      if (fLo === Infinity) {
        // Shrink lo back up until f(lo) is finite and positive
        for (let i = 0; i < 60; i++) {
          const mid = 0.5 * (lo + hi);
          const fMid = f(mid);
          if (!Number.isFinite(fMid)) {
            lo = mid;
          } else if (fMid > 0) {
            lo = mid;
            fLo = fMid;
            break;
          } else {
            hi = mid;
          }
        }
      }
      if (!Number.isFinite(fLo) || fLo < 0) {
        return err('Unable to bracket lower bound for bond yield');
      }
    }

    // Safeguarded Newton-bisection solver
    let x = Math.min(Math.max(sched.couponPct || 0, lo), hi);
    if (x <= lo || x >= hi) x = 0.5 * (lo + hi);

    for (let iter = 0; iter < 100; iter++) {
      const fx = f(x);
      if (Math.abs(fx) < 1e-11 || hi - lo < 1e-11) {
        return { value: x };
      }

      if (fx > 0) {
        lo = x;
      } else {
        hi = x;
      }

      // Numerical central derivative for Newton step
      const h = Math.max(1e-6, Math.abs(x) * 1e-6);
      const xPlus = x + h;
      const xMinus = Math.max(minYieldPct + 1e-9, x - h);
      const df = (f(xPlus) - f(xMinus)) / (xPlus - xMinus);

      let next = Number.isFinite(df) && df !== 0 ? x - fx / df : NaN;
      if (!Number.isFinite(next) || next <= lo || next >= hi) {
        next = 0.5 * (lo + hi);
      }
      x = next;
    }

    return Number.isFinite(x) ? { value: x } : err('Bond yield solver failed to converge');
  }

  // --- Breakeven, Profit Margin, Percent Change ---

  /**
   * Solve breakeven equation: profit = quantity * (price - varCost) - fixed.
   */
  function solveBreakeven(target, values) {
    if (!values || typeof values !== 'object') return err('Values object required');
    const validTargets = ['fixed', 'varCost', 'price', 'quantity', 'profit'];
    if (!validTargets.includes(target)) {
      return err("target must be 'fixed', 'varCost', 'price', 'quantity', or 'profit'");
    }

    const fixed = values.fixed;
    const varCost = values.varCost;
    const price = values.price;
    const quantity = values.quantity;
    const profit = values.profit === undefined ? 0 : values.profit;

    const needed = {
      fixed: target !== 'fixed',
      varCost: target !== 'varCost',
      price: target !== 'price',
      quantity: target !== 'quantity',
      profit: target !== 'profit'
    };

    if (needed.fixed && !isFiniteNumber(fixed)) return err('fixed must be a finite number');
    if (needed.varCost && !isFiniteNumber(varCost)) return err('varCost must be a finite number');
    if (needed.price && !isFiniteNumber(price)) return err('price must be a finite number');
    if (needed.quantity && !isFiniteNumber(quantity)) return err('quantity must be a finite number');
    if (needed.profit && !isFiniteNumber(profit)) return err('profit must be a finite number');

    let value;
    if (target === 'quantity') {
      const cm = price - varCost;
      if (cm === 0) return err('price and varCost cannot be equal when solving for quantity');
      value = (fixed + profit) / cm;
    } else if (target === 'profit') {
      value = quantity * (price - varCost) - fixed;
    } else if (target === 'fixed') {
      value = quantity * (price - varCost) - profit;
    } else if (target === 'price') {
      if (quantity === 0) return err('quantity cannot be 0 when solving for price');
      value = varCost + (fixed + profit) / quantity;
    } else {
      if (quantity === 0) return err('quantity cannot be 0 when solving for varCost');
      value = price - (fixed + profit) / quantity;
    }

    return Number.isFinite(value) ? { value } : err('Breakeven result is not finite');
  }

  /**
   * Solve for breakeven quantity given fixed, price, varCost, and optional profit.
   */
  function breakeven(opts) {
    return solveBreakeven('quantity', opts);
  }

  /**
   * Solve for the missing value among cost, selling, and margin (% of selling price).
   */
  function profitMargin(opts) {
    if (!opts || typeof opts !== 'object') return err('Options object required');
    const hasCost = isPresent(opts.cost);
    const hasSelling = isPresent(opts.selling);
    const hasMargin = isPresent(opts.margin);
    const count = (hasCost ? 1 : 0) + (hasSelling ? 1 : 0) + (hasMargin ? 1 : 0);

    if (count !== 2) {
      return err('Provide exactly two of cost, selling, and margin');
    }
    if (hasCost && !isFiniteNumber(opts.cost)) return err('cost must be a finite number');
    if (hasSelling && !isFiniteNumber(opts.selling)) return err('selling must be a finite number');
    if (hasMargin && !isFiniteNumber(opts.margin)) return err('margin must be a finite number');

    let value;
    if (!hasMargin) {
      if (opts.selling === 0) return err('selling cannot be 0 when solving for margin');
      value = ((opts.selling - opts.cost) / opts.selling) * 100;
    } else if (!hasSelling) {
      const denom = 1 - opts.margin / 100;
      if (denom === 0) return err('margin cannot be 100% when solving for selling');
      value = opts.cost / denom;
    } else {
      value = opts.selling * (1 - opts.margin / 100);
    }

    return Number.isFinite(value) ? { value } : err('Profit margin result is not finite');
  }

  /**
   * Solve for the missing value among old, new, and pct (compounded over periods).
   */
  function percentChange(opts) {
    if (!opts || typeof opts !== 'object') return err('Options object required');
    const periods = opts.periods === undefined ? 1 : opts.periods;
    if (!isFiniteNumber(periods) || periods <= 0) {
      return err('periods must be a finite number > 0');
    }

    const oldVal = opts.old;
    const newVal = opts.new;
    const pct = opts.pct;

    const hasOld = isPresent(oldVal);
    const hasNew = isPresent(newVal);
    const hasPct = isPresent(pct);
    const count = (hasOld ? 1 : 0) + (hasNew ? 1 : 0) + (hasPct ? 1 : 0);

    if (count !== 2) {
      return err('Provide exactly two of old, new, and pct');
    }
    if (hasOld && !isFiniteNumber(oldVal)) return err('old must be a finite number');
    if (hasNew && !isFiniteNumber(newVal)) return err('new must be a finite number');
    if (hasPct && !isFiniteNumber(pct)) return err('pct must be a finite number');

    let value;
    if (!hasPct) {
      if (oldVal === 0) return err('old cannot be 0 when solving for pct');
      if (periods === 1) {
        value = ((newVal - oldVal) / oldVal) * 100;
      } else {
        const ratio = newVal / oldVal;
        if (ratio < 0) return err('old and new must have the same sign for compound periods > 1');
        value = ratio === 0 ? -100 : (Math.pow(ratio, 1 / periods) - 1) * 100;
      }
    } else if (!hasNew) {
      const base = 1 + pct / 100;
      if (base < 0 && !Number.isInteger(periods)) {
        return err('pct <= -100 invalid with non-integer periods');
      }
      value = oldVal * Math.pow(base, periods);
    } else {
      const base = 1 + pct / 100;
      if (base < 0 && !Number.isInteger(periods)) {
        return err('pct <= -100 invalid with non-integer periods');
      }
      const factor = Math.pow(base, periods);
      if (factor === 0) return err('pct cannot be -100% when solving for old');
      value = newVal / factor;
    }

    return Number.isFinite(value) ? { value } : err('Percent change result is not finite');
  }

  const api = {
    amortize,
    schedule,
    depreciate,
    bondPrice,
    bondYield,
    dateDiff,
    addDays,
    breakeven,
    solveBreakeven,
    profitMargin,
    percentChange
  };

  root.FinanceKey = root.FinanceKey || {};
  root.FinanceKey.worksheets = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
