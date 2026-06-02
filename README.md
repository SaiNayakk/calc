# FinanceKey Pro Calculator

A mobile-first financial calculator web app inspired by classic professional calculator layouts. This static app includes core financial and scientific features, optimized for small screens and hosted via GitHub Pages.

## Features

- Basic arithmetic: `+`, `-`, `×`, `÷`
- Memory operations: `STO`, `RCL`
- Time Value of Money (TVM): `N`, `I/Y`, `PV`, `PMT`, `FV`, `CPT`
- Cash flow functions: `CF`, `NPV`, `IRR`
- Amortization, depreciation, bond pricing, and statistics
- `2ND` key toggle for secondary functions
- Mobile-friendly responsive layout

## Local preview

Open `index.html` in your browser, or use a local static server:

```bash
cd "c:\Users\sai34\Desktop\Projects\FinanceKey-Pro"
python -m http.server 8000
```

Then browse `http://localhost:8000`.

## GitHub Pages deployment

This project includes a GitHub Actions workflow to publish the app from the `FinanceKey-Pro` folder to the `gh-pages` branch.

1. Push the repository to GitHub.
2. Ensure the workflow is enabled in `.github/workflows/pages.yml`.
3. GitHub Pages will publish the static app from the `gh-pages` branch.

## Notes

The UI is designed as an original financial calculator interface with accessible buttons and a responsive grid. The logic supports the key financial routines used in borrowing, lending, investment, and cash-flow analysis.
