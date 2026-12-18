# FinanceKey Pro

A static, dependency-free financial calculator web app styled after a BA II Plus. Built with plain HTML, CSS, and JavaScript, it runs directly in any modern browser and deploys to GitHub Pages.

## Working Features

- **Basic & Chained Arithmetic**: `+`, `-`, `×`, `÷`, `=`, `ENTER`, `+/−`, `.` (with duplicate-dot prevention), parentheses `(` and `)` (up to 15 nesting levels), backspace (`→` and `↑`), `CE/C` (clears the current entry while keeping pending operations), `ON/OFF` and `2ND` `QUIT` (clear all), `2ND` `K` (constant operation repeated on `=`), and `2ND` `ANS`. Operations evaluate left-to-right in chain mode (for example, `2 + 3 × 4 = 20`, `2 × ( 3 + 4 ) = 14`), and domain/overflow errors display `Error` (cleared on the next key).
- **Scientific & Utility Keys**: `%`, `√x`, `x²`, `1/x`, `LN`, `2ND` `eˣ`, `y^x`, degree-mode `2ND` `SIN` / `COS` / `TAN` with `INV` inverse trig (`arcsin`, `arccos`, `arctan`), `2ND` `HYP` hyperbolic functions (`sinh`, `cosh`, `tanh`, and `INV`+`HYP` inverses), binary `2ND` `nPr` and `2ND` `nCr`, `2ND` `x!` (integers `0`–`69`), `2ND` `ROUND`, and `2ND` `RAND`.
- **Memory (`M0`–`M9`)**: 10 persistent memory registers accessed via `STO` `0`–`9`, `RCL` `0`–`9`, and the `2ND` `MEM` (`2ND` `0`) worksheet.
- **Display Format & Reset**: Typed digit entry is capped at 10 digits, and both the main display and worksheet values render at most 10 significant digits while preserving full internal precision across chained operations, TVM registers, memories, and worksheets. `2ND` `FORMAT` (`2ND` `.`) configures `DEC` (`0`–`8` fixed decimal places, or `9` for floating with trailing zeros stripped, default `9`) persisted in `localStorage`. Values with `|x| ≥ 1e10`, `0 < |x| < 1e-9`, fixed representations exceeding 10 digits, or non-zero values whose fixed `DEC` setting loses all significant digits automatically switch to scientific notation (rendered as e.g. `1.219326221E15` and `1E-12`); non-finite results and values beyond `±9.999999999E99` show `Error`. `2ND` `RESET` (`2ND` `+/−`, confirmed with `ENTER`) clears all TVM, memory, worksheet, and `localStorage` state.
- **Time Value of Money (TVM)**: `N`, `I/Y`, `PV`, `PMT`, `FV`, `CPT`, `2ND` `xP/Y` (multiplies display by `P/Y`), `2ND` `P/Y`, `2ND` `C/Y`, `2ND` `BGN`, and `2ND` `CLR TVM` backed by `lib/tvm.js`, with `localStorage` persistence (`financekey_tvm_registers`) and display annunciators (`2ND`, `BGN`, `INV`, `HYP`, `COMPUTE`).

### Worksheets

All financial, cash flow, statistics, and system worksheets are connected to the keypad (`↑` / `↓` navigate rows, `ENTER` stores inputs, `2ND` `SET` cycles choice rows, `CPT` solves computed rows, `2ND` `CLR WORK` resets the active worksheet, and `2ND` `QUIT` exits):

| Worksheet | Key | Rows & Usage |
| --- | --- | --- |
| **Cash Flow** | `CF`, `NPV`, `IRR` | `CF`: `CF0`, `C01`–`C32`, `F01`–`F32`; `NPV`: `I`, `NPV`, `NFV`, `PB`, `DPB`; `IRR`: `IRR`, `RI`, `MIRR` |
| **Statistics** | `2ND` `DATA` (`7`), `2ND` `STAT` (`8`) | `DATA`: `X01`/`Y01`... pairs; `STAT`: `MODE` (`LIN`, `LN`, `EXP`, `PWR`, `1-V`), `n`, `x̄`, `Sx`, `σx`, `ȳ`, `Sy`, `σy`, `a`, `b`, `r`, `X'`, `Y'` |
| **Amortization** | `2ND` `AMORT` (`PV`) | `P1` (default `1`), `P2` (default `P/Y`), `BAL`, `PRN`, `INT` using TVM registers (`I/Y`, `P/Y`, `C/Y`, `PV`, `PMT`, `BGN`; computes `PMT` via TVM if `0`) |
| **Depreciation** | `2ND` `DEPR` (`4`) | `METHOD` (`SL`, `SYD`, `DB`, `DBX`), `LIFE`, `M01` (start month `1`–`12`), `CST`, `SAL`, `YR`, `DB%` (for `DB`/`DBX`), `DEP`, `RBV`, `RDV` |
| **Bond** | `2ND` `BOND` (`9`) | `SDT`, `CPN`, `RDT`, `RV` (default `100`), `DAY` (`ACT`/`360`), `FREQ` (`2/Y`/`1/Y`), `YLD`, `PRI` (enter one, `CPT` the other), `AI` |
| **Date** | `2ND` `DATE` (`1`) | `DT1`, `DT2`, `DBD` (`CPT` days between dates, or `CPT` `DT2` from `DT1` + `DBD`), `DAY` (`ACT`/`360`) |
| **Breakeven** | `2ND` `BRKEVN` (`6`) | `FC`, `VC`, `P`, `PFT`, `Q` (`CPT` any one from the other four) |
| **Profit Margin** | `2ND` `PROFIT` (`3`) | `CST`, `SEL`, `MAR` (`CPT` any one from the other two) |
| **Percent Change** | `2ND` `Δ%` (`5`) | `OLD`, `NEW`, `%CH`, `#PD` (`CPT` any one from the other three) |
| **Interest Conversion** | `2ND` `ICONV` (`2`) | `NOM`, `EFF`, `C/Y` (`CPT` `NOM` or `EFF`) |
| **Memory & Format** | `2ND` `MEM` (`0`), `2ND` `FORMAT` (`.`) | `MEM`: `M0`–`M9`; `FORMAT`: `DEC` (`0`–`8` fixed, `9` floating) |

#### Date Format (`MM.DDYY`)

`BOND` (`SDT`, `RDT`) and `DATE` (`DT1`, `DT2`) enter and display dates in BA II Plus `MM.DDYY` format (for example, `12.3125` = Dec 31, 2025 and `01.0124` = Jan 1, 2024). Two-digit years `50`–`99` map to `1950`–`1999`, and `00`–`49` map to `2000`–`2049`.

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
| `(`, `)` | Open / close parentheses |
| `Enter` or `=` | Compute result (`=`) / confirm (`ENTER`) |
| `Backspace` or `ArrowRight` | Delete last entered character |
| `ArrowUp`, `ArrowDown` | Navigate worksheet rows |
| `Escape` | Close worksheet (`QUIT`) or clear all (`clearAll`) |

Keyboard shortcuts are ignored when a modifier key (`Ctrl`, `Alt`, `Meta`) is held or when focus is inside an editable form field.

## Accessibility

- **Key Labeling & Toggle State**: Every keypad button uses `type="button"` and an explicit `aria-label` describing both its primary and `2ND` functions (for example, `PV, second function AMORT`), with decorative visual label spans marked `aria-hidden="true"`. `2ND` and `INV` expose `aria-pressed` state.
- **Screen-Reader Output**: A polite live region (`#srAnnouncement`) announces calculation results, `CPT` computations, errors, mode changes, and worksheet row navigation without announcing every digit keystroke, while `#annunciatorStatus` exposes active display indicators (`2ND`, `BGN`, `INV`, `HYP`, `COMPUTE`).
- **Focus, Motion & Contrast**: High-contrast `:focus-visible` outlines follow DOM tab order across the keypad, transitions and press transforms honor `prefers-reduced-motion: reduce`, and keypad/LCD color pairings meet WCAG AA contrast ratios.
- **Responsive Layout**: Fits `320px`, `375px`, and `768px` viewports without horizontal scrolling, keeps tap targets at least `44×44` CSS px across all breakpoints, and scales long display values (`1.219326221E15`, `MIRR= 12.3456789`) to fit within the LCD.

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
├── ui/
│   ├── worksheet.js             # Worksheet framework plus CF, NPV, IRR, DATA, and STAT worksheets
│   ├── worksheets-system.js     # System worksheets (MEM and FORMAT)
│   └── worksheets-finance.js    # Financial worksheets (AMORT, DEPR, BOND, DATE, BRKEVN, PROFIT, Δ%, ICONV)
├── lib/
│   ├── tvm.js                   # TVM solver (solve, periodicRate, effectiveRate, nominalRate, residual, normalize)
│   ├── cashflow.js              # Cash flow engine (expand, npv, irr, nfv, payback, discountedPayback, mirr)
│   ├── stats.js                 # Statistics & regression (oneVar, twoVar, regress, predictY, predictX)
│   └── worksheets.js            # Worksheets (amortize, schedule, depreciate, bondPrice, bondYield, dateDiff, addDays, breakeven, solveBreakeven, profitMargin, percentChange)
├── tests/
│   ├── helpers/
│   │   └── fake-dom.js          # Fake-DOM keypad test harness
│   ├── smoke.test.js            # Syntax smoke check for app.js
│   ├── tvm.test.js              # TVM library unit tests
│   ├── cashflow.test.js         # Cash flow library unit tests
│   ├── stats.test.js            # Statistics library unit tests
│   ├── worksheets.test.js       # Worksheet library unit tests
│   ├── ui-tvm.test.js           # Fake-DOM TVM keypad integration tests
│   ├── ui-worksheets.test.js    # Fake-DOM CF/NPV/IRR/DATA/STAT worksheet tests
│   ├── ui-finance-worksheets.test.js # Fake-DOM financial worksheet tests
│   ├── ui-keypad.test.js        # Fake-DOM keypad & keyboard QA tests
│   └── a11y.test.js             # Accessibility markup, live-region, and WCAG AA contrast tests
└── .github/workflows/
    ├── test.yml                 # Runs npm test on pull requests and pushes to main
    └── static.yml               # Runs npm test on Node 22 and deploys _site to gh-pages on push to main
```

## Deployment

Pushes to `main` trigger `.github/workflows/static.yml`, which:

1. Sets up Node.js 22 and runs `npm test` as a deploy gate.
2. Copies only the static runtime files (`index.html`, `app.js`, `styles.css`, `lib/`, and optional `ui/`, `fonts/`, `assets/`, `LICENSE*`, `NOTICE*` if present) into `_site/`.
3. Publishes `_site/` to the `gh-pages` branch via `peaceiris/actions-gh-pages`.
