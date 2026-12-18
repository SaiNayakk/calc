# FinanceKey Pro

A static, dependency-free financial calculator web app styled after a BA II Plus. Built with plain HTML, CSS, and JavaScript, it runs directly in any modern browser and deploys to GitHub Pages.

## Working Features

- **Basic & Chained Arithmetic**: `+`, `-`, `×`, `÷`, `=`, `ENTER`, `+/−`, `.` (with duplicate-dot prevention), backspace (`↑`), `CE/C` (clears the current entry while keeping pending operations), `ON/OFF` and `2ND` `QUIT` (clear all), and `2ND` `ANS`. Operations evaluate left-to-right in chain mode (for example, `2 + 3 × 4 = 20`).
- **Scientific & Utility Keys**: `%`, `√x`, `x²`, `1/x`, `LN`, `2ND` `eˣ`, `y^x`, degree-mode `2ND` `SIN` / `COS` / `TAN` with `INV` inverse trig (`arcsin`, `arccos`, `arctan`), `2ND` `x!`, `2ND` `ROUND`, and `2ND` `RAND`.
- **Memory**: Single-register store and recall via `STO` and `RCL`.
- **Time Value of Money (TVM)**: `N`, `I/Y`, `PV`, `PMT`, `FV`, `CPT`, `2ND` `P/Y`, `2ND` `C/Y`, `2ND` `BGN`, and `2ND` `CLR TVM` backed by `lib/tvm.js`, with `localStorage` persistence (`financekey_tvm_registers`) and display annunciators (`2ND`, `BGN`, `INV`, `HYP`, `COMPUTE`).

### Worksheets Status

The calculation modules in `lib/` implement full engines for cash flows, statistics, and financial worksheets, and those modules are covered by unit tests. On the calculator UI itself, the worksheets for **cash flow, stats, amortization, depreciation, bonds, dates, breakeven, and profit** are currently **being connected to the keypad**.

## Financial Conventions

### Cash-Sign Convention

TVM calculations follow the standard cash-flow sign convention:

- **Positive (`+`)**: cash inflows (money received, such as a loan principal received by a borrower).
- **Negative (`−`)**: cash outflows (money paid out, such as monthly loan payments or an initial investment deposit).

The solver enforces:

```text
PV * (1 + i)^N + PMT * (1 + i * BGN) * ((1 + i)^N - 1) / i + FV = 0
```

For example, a 30-year $200,000 mortgage at 6% annual nominal interest (`N = 360`, `I/Y = 6`, `P/Y = 12`, `PV = 200000`, `FV = 0`) solves for `PMT = -1199.1010503055`.

### `P/Y` and `C/Y`

- Both `P/Y` (payments per year) and `C/Y` (compounding periods per year) default to `1`.
- Setting `P/Y` (`<value>`, `2ND`, `I/Y`) sets both `P/Y` and `C/Y` to that value.
- Setting `C/Y` (`<value>`, `2ND`, `√x`) overrides `C/Y` independently (for example, `P/Y = 12` with `C/Y = 2` for Canadian-style semi-annual compounding on monthly payments).
- `P/Y` and `C/Y` persist in `localStorage` and are preserved when running `2ND` `CLR TVM`.

### `BGN` Mode

Pressing `2ND` `PMT` (`BGN`) toggles between end-of-period payments (`BGN=OFF`, ordinary annuity) and beginning-of-period payments (`BGN=ON`, annuity due, `BGN` annunciator active). `BGN` also persists in `localStorage` and across `CLR TVM`.

## Keyboard Shortcuts

| Key | Action |
| --- | --- |
| `0`–`9` | Digit entry |
| `.` | Decimal point |
| `+`, `-`, `*`, `/` | Arithmetic operators |
| `Enter` or `=` | Compute result (`=`) |
| `Backspace` | Delete last entered character |
| `Escape` | Clear all (`clearAll`) |

Keyboard shortcuts are ignored when a modifier key (`Ctrl`, `Alt`, `Meta`) is held or when focus is inside an editable form field.

## Running Locally

Serve the repository root with any static file server:

```bash
python -m http.server 8000
```

Or with Node.js:

```bash
npx serve .
```

Then open `http://localhost:8000` (or the port printed by `npx serve`).

## Testing

Requires Node.js `>= 20` (CI runs Node 22). Run the full test suite with:

```bash
npm test
```

This runs `node --test tests/*.test.js` across the calculation libraries and the fake-DOM UI harnesses.

## Project Layout

```text
.
├── index.html                   # Calculator markup and keypad definitions
├── styles.css                   # Responsive calculator styling
├── app.js                       # UI state, keypad/keyboard handlers, display rendering
├── lib/
│   ├── tvm.js                   # TVM solver (solve, periodicRate, effectiveRate, nominalRate, residual, normalize)
│   ├── cashflow.js              # Cash flow engine (expand, npv, irr, nfv, payback, discountedPayback, mirr)
│   ├── stats.js                 # Statistics & regression (oneVar, twoVar, regress, predictY, predictX)
│   └── worksheets.js            # Worksheets (amortize, schedule, depreciate, bondPrice, bondYield, dateDiff, addDays, breakeven, solveBreakeven, profitMargin, percentChange)
├── tests/
│   ├── smoke.test.js            # Syntax smoke check for app.js
│   ├── tvm.test.js              # TVM library unit tests
│   ├── cashflow.test.js         # Cash flow library unit tests
│   ├── stats.test.js            # Statistics library unit tests
│   ├── worksheets.test.js       # Worksheet library unit tests
│   ├── ui-tvm.test.js           # Fake-DOM TVM keypad integration tests
│   └── ui-keypad.test.js        # Fake-DOM keypad & keyboard QA tests
└── .github/workflows/
    ├── test.yml                 # Runs npm test on pull requests and pushes to main
    └── static.yml               # Runs npm test on Node 22 and deploys _site to gh-pages on push to main
```

## Deployment

Pushes to `main` trigger `.github/workflows/static.yml`, which:

1. Sets up Node.js 22 and runs `npm test` as a deploy gate.
2. Copies only the static runtime files (`index.html`, `app.js`, `styles.css`, `lib/`, and optional `ui/`, `fonts/`, `assets/`, `LICENSE*`, `NOTICE*` if present) into `_site/`.
3. Publishes `_site/` to the `gh-pages` branch via `peaceiris/actions-gh-pages`.
