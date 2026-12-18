# lib

Pure calculation modules with no DOM access. Each file is a plain script that
works both in the browser and in Node:

```js
(function (root) {
  const api = { /* functions */ };
  root.FinanceKey = root.FinanceKey || {};
  root.FinanceKey.example = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
```

Tests live in `tests/*.test.js` and run with `npm test` (Node's built-in test runner).
