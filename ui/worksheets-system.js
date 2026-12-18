(function (root) {
  'use strict';

  const registerWorksheet = root.FinanceKey && root.FinanceKey.registerWorksheet;
  if (typeof registerWorksheet !== 'function') {
    throw new Error('ui/worksheet.js must be loaded before ui/worksheets-system.js');
  }

  // --- MEM Worksheet (M0-M9) ---

  function defaultMemState() {
    return {
      registers: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    };
  }

  function loadMemState(raw) {
    const state = defaultMemState();
    if (!raw || typeof raw !== 'object') return state;
    if (Array.isArray(raw.registers)) {
      for (let i = 0; i < 10; i++) {
        const val = raw.registers[i];
        if (typeof val === 'number' && Number.isFinite(val)) {
          state.registers[i] = val;
        }
      }
    }
    return state;
  }

  registerWorksheet('MEM', {
    title: 'MEM',
    stateKey: 'mem',
    initState: defaultMemState,
    loadState: loadMemState,
    resetState(memState) {
      memState.registers = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    },
    rows(memState) {
      const rows = [];
      for (let i = 0; i < 10; i++) {
        const idx = i;
        rows.push({
          id: `M${idx}`,
          label: `M${idx}`,
          kind: 'input',
          get: () => memState.registers[idx],
          set(v) {
            memState.registers[idx] = v;
          },
        });
      }
      return rows;
    },
  });

  // --- FORMAT Worksheet (DEC 0-9, 9 = floating) ---

  function defaultFormatState() {
    return {
      dec: 9,
    };
  }

  function loadFormatState(raw) {
    const state = defaultFormatState();
    if (!raw || typeof raw !== 'object') return state;
    if (Number.isInteger(raw.dec) && raw.dec >= 0 && raw.dec <= 9) {
      state.dec = raw.dec;
    }
    return state;
  }

  registerWorksheet('FORMAT', {
    title: 'FORMAT',
    stateKey: 'format',
    initState: defaultFormatState,
    loadState: loadFormatState,
    resetState(fmtState) {
      fmtState.dec = 9;
    },
    rows(fmtState) {
      return [
        {
          id: 'DEC',
          label: 'DEC',
          kind: 'input',
          rawDisplay: true,
          get: () => fmtState.dec,
          set(v) {
            if (!Number.isInteger(v) || v < 0 || v > 9) {
              return { error: 'DEC must be an integer 0-9' };
            }
            fmtState.dec = v;
          },
        },
      ];
    },
  });
})(typeof globalThis !== 'undefined' ? globalThis : this);
