const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { html, createHarness } = require('./helpers/fake-dom.js');

const ROOT = path.join(__dirname, '..');
const css = fs.readFileSync(path.join(ROOT, 'styles.css'), 'utf8');

function parseAttributes(rawAttrs) {
  const attrs = {};
  const re = /([a-zA-Z0-9:-]+)="([^"]*)"/g;
  let match;
  while ((match = re.exec(rawAttrs)) !== null) {
    attrs[match[1]] = match[2];
  }
  return attrs;
}

function parseButtons(markup) {
  const buttons = [];
  const re = /<button\s+([^>]*)>([\s\S]*?)<\/button>/gi;
  let match;
  while ((match = re.exec(markup)) !== null) {
    buttons.push({
      attrs: parseAttributes(match[1]),
      inner: match[2],
    });
  }
  return buttons;
}

function parseHex(hex) {
  const clean = hex.trim().replace('#', '');
  assert.equal(clean.length, 6, `expected 6-digit hex color, got ${hex}`);
  return [0, 2, 4].map((i) => parseInt(clean.slice(i, i + 2), 16));
}

function blendRgb(fg, bg, alpha) {
  return fg.map((c, i) => Math.round(c * alpha + bg[i] * (1 - alpha)));
}

function relativeLuminance([r, g, b]) {
  const [R, G, B] = [r, g, b].map((channel) => {
    const s = channel / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * R + 0.7152 * G + 0.0722 * B;
}

function contrastRatio(c1, c2) {
  const l1 = relativeLuminance(c1);
  const l2 = relativeLuminance(c2);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

function extractCssVar(stylesheet, name) {
  const re = new RegExp(`${name}:\\s*(#[0-9a-fA-F]{6})\\s*;`);
  const match = stylesheet.match(re);
  assert.ok(match, `expected CSS variable ${name} in styles.css`);
  return match[1];
}

function extractRuleColor(stylesheet, selectorPattern, prop = 'color') {
  const re = new RegExp(`${selectorPattern}\\s*\\{[^}]*\\b${prop}:\\s*([^;]+);`, 's');
  const match = stylesheet.match(re);
  assert.ok(match, `expected ${prop} in rule ${selectorPattern}`);
  return match[1].trim();
}

function resolveColor(token, vars) {
  if (token.startsWith('var(')) {
    const name = token.slice(4, -1).trim();
    return parseHex(vars[name]);
  }
  return parseHex(token);
}

test('index.html has title, description, theme-color, and accessible screen regions', () => {
  const titleMatch = html.match(/<title>([^<]+)<\/title>/i);
  assert.ok(titleMatch && titleMatch[1].trim().length > 0, 'non-empty <title> required');

  const descMatch = html.match(/<meta\s+name="description"\s+content="([^"]+)"/i);
  assert.ok(descMatch && descMatch[1].trim().length > 0, 'non-empty meta description required');

  const themeMatch = html.match(/<meta\s+name="theme-color"\s+content="(#[0-9a-fA-F]{6})"/i);
  assert.ok(themeMatch, 'meta theme-color required');

  assert.match(html, /id="srAnnouncement"[^>]*aria-live="polite"/, 'polite live region required');
  assert.match(html, /id="annunciatorStatus"/, 'screen-reader annunciator status region required');
  assert.match(html, /<div class="screen-ledges" aria-hidden="true">/, 'visual annunciator strip must be aria-hidden');
  assert.match(html, /<div class="top-legends" aria-hidden="true">/, 'visual top legends strip must be aria-hidden');
});

test('every button has type="button", accessible name covering 2ND label, and aria-hidden decorative spans', () => {
  const buttons = parseButtons(html);
  assert.equal(buttons.length, 44, 'expected all 44 calculator keys');

  for (const { attrs, inner } of buttons) {
    assert.equal(attrs.type, 'button', `button ${attrs['data-value'] || attrs.id} must have type="button"`);
    assert.ok(attrs['aria-label'] && attrs['aria-label'].trim().length > 0, 'button must have non-empty aria-label');

    const hasSecond = Boolean(attrs['data-second-action']) || /class="label-secondary"/.test(inner);
    if (hasSecond) {
      assert.match(
        attrs['aria-label'],
        /second function/i,
        `button "${attrs['aria-label']}" must describe its second function`
      );
    }

    const spanRe = /<span\s+([^>]*)>/gi;
    let sMatch;
    while ((sMatch = spanRe.exec(inner)) !== null) {
      const spanAttrs = parseAttributes(sMatch[1]);
      assert.equal(spanAttrs['aria-hidden'], 'true', `decorative span in "${attrs['aria-label']}" must be aria-hidden="true"`);
    }
  }

  const secondBtn = buttons.find((b) => b.attrs.id === 'secondKey');
  assert.ok(secondBtn, 'secondKey button must exist');
  assert.equal(secondBtn.attrs['aria-pressed'], 'false');
});

test('2ND key toggles aria-pressed and annunciator status updates via fake-DOM harness', () => {
  const ui = createHarness();

  assert.equal(ui.secondKey.getAttribute('aria-pressed'), 'false');
  assert.equal(ui.annunciatorStatus.textContent, 'Active indicators: none');

  ui.pressKey('2ND');
  assert.equal(ui.secondKey.getAttribute('aria-pressed'), 'true');
  assert.match(ui.annunciatorStatus.textContent, /\b2ND\b/);

  ui.pressKey('2ND');
  assert.equal(ui.secondKey.getAttribute('aria-pressed'), 'false');
  assert.equal(ui.annunciatorStatus.textContent, 'Active indicators: none');

  // Pressing 2ND then a second-function key resets 2ND and activates BGN
  ui.pressKey('BGN');
  assert.equal(ui.secondKey.getAttribute('aria-pressed'), 'false');
  assert.match(ui.annunciatorStatus.textContent, /\bBGN\b/);
});

test('live region announces results, CPT, errors, and worksheet row changes without noisy keystroke updates', () => {
  const ui = createHarness();
  assert.equal(ui.announcement.textContent, '');

  // Entering digits should not trigger live-region announcements
  ui.enterNumber('123');
  assert.equal(ui.announcement.textContent, '');

  // Arithmetic result announces
  ui.pressKeyboard('+');
  ui.enterNumber('7');
  assert.equal(ui.announcement.textContent, '');
  ui.pressKey('=');
  assert.match(ui.announcement.textContent, /130/);

  // Error announces
  ui.pressKeyboard('/');
  ui.enterNumber('0');
  ui.pressKey('=');
  assert.match(ui.announcement.textContent, /^Error:/);

  // CPT mode and worksheet row navigation announce
  ui.pressKey('CPT');
  assert.match(ui.announcement.textContent, /Compute mode/i);

  ui.pressKey('CF');
  assert.match(ui.announcement.textContent, /CF worksheet.*CF0= 0/);
  ui.pressKey('↓');
  assert.match(ui.announcement.textContent, /CF, C01= 0/);
});

test('styles.css includes focus-visible, reduced-motion, 44px tap target, and passes WCAG AA contrast ratios', () => {
  assert.match(css, /\.key:focus-visible\s*\{/, 'visible focus style required on keys');
  assert.match(css, /@media\s*\(prefers-reduced-motion:\s*reduce\)/, 'prefers-reduced-motion media query required');
  assert.match(css, /min-height:\s*44px\s*;/, '44px minimum key height required');

  const vars = {
    '--case': extractCssVar(css, '--case'),
    '--case-hi': extractCssVar(css, '--case-hi'),
    '--screen-glass': extractCssVar(css, '--screen-glass'),
    '--screen-dark': extractCssVar(css, '--screen-dark'),
    '--focus-ring': extractCssVar(css, '--focus-ring'),
    '--key': extractCssVar(css, '--key'),
    '--text': extractCssVar(css, '--text'),
  };

  const pairs = [
    ['brand-ti on --case-hi', resolveColor(extractRuleColor(css, '\\.brand-ti'), vars), resolveColor(vars['--case-hi'], vars), 4.5],
    ['brand-model on --case-hi', resolveColor(extractRuleColor(css, '\\.brand-model'), vars), resolveColor(vars['--case-hi'], vars), 4.5],
    [
      'mode-display (0.76 opacity) on --case-hi',
      blendRgb(resolveColor(extractRuleColor(css, '\\.mode-display'), vars), resolveColor(vars['--case-hi'], vars), 0.76),
      resolveColor(vars['--case-hi'], vars),
      4.5,
    ],
    ['top-legends on --case-hi', resolveColor(extractRuleColor(css, '\\.top-legends'), vars), resolveColor(vars['--case-hi'], vars), 4.5],
    ['label-secondary on --case-hi', resolveColor(extractRuleColor(css, '\\.label-secondary'), vars), resolveColor(vars['--case-hi'], vars), 4.5],
    ['label-secondary on --case', resolveColor(extractRuleColor(css, '\\.label-secondary'), vars), resolveColor(vars['--case'], vars), 4.5],
    ['default key (--text on --key)', resolveColor(vars['--text'], vars), resolveColor(vars['--key'], vars), 4.5],
    ['operator key on #3f444a', resolveColor(vars['--text'], vars), resolveColor(extractRuleColor(css, '\\.operator-key,\\s*\\.equals-key', 'background'), vars), 4.5],
    ['second key', resolveColor(extractRuleColor(css, '\\.second-key \\.label-primary'), vars), resolveColor(extractRuleColor(css, '\\.second-key', 'background'), vars), 4.5],
    ['tvm key', resolveColor(extractRuleColor(css, '\\.tvm-key \\.label-primary'), vars), resolveColor(extractRuleColor(css, '\\.tvm-key', 'background'), vars), 4.5],
    ['number key', resolveColor(extractRuleColor(css, '\\.number-key \\.label-primary'), vars), resolveColor(extractRuleColor(css, '\\.number-key', 'background'), vars), 4.5],
    ['annunciator.active on --screen-glass', resolveColor(extractRuleColor(css, '\\.annunciator\\.active'), vars), resolveColor(vars['--screen-glass'], vars), 4.5],
    ['screen-main on --screen-dark (worst stop)', resolveColor(extractRuleColor(css, '\\.screen-main'), vars), resolveColor(vars['--screen-dark'], vars), 4.5],
    ['screen-main on --screen-glass', resolveColor(extractRuleColor(css, '\\.screen-main'), vars), resolveColor(vars['--screen-glass'], vars), 4.5],
    ['screen-values/sub on --screen-dark (worst stop)', resolveColor(extractRuleColor(css, '\\.screen-values,\\s*\\.screen-sub'), vars), resolveColor(vars['--screen-dark'], vars), 4.5],
    ['focus-visible ring on --case-hi', resolveColor(vars['--focus-ring'], vars), resolveColor(vars['--case-hi'], vars), 3.0],
  ];

  for (const [label, fg, bg, minRatio] of pairs) {
    const ratio = contrastRatio(fg, bg);
    assert.ok(ratio >= minRatio, `${label} contrast ${ratio.toFixed(2)}:1 is below ${minRatio}:1`);
  }
});
