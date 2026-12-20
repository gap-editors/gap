// Generates a legacy-WebView stylesheet from the production Tailwind v4 CSS.
//
// Safari 14 (macOS 10.15's WKWebView) ignores @layer blocks, oklch()/color-mix()
// colors, @property and :has(). This script flattens layers, converts colors to
// rgb()/rgba() with companion --*-rgb variables for theme-aware alpha colors,
// rewrites inset/logical properties, adds a flex-gap fallback and prefixes for
// Safari 14, writing dist/legacy.css. Modern browsers keep using the original CSS.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import postcss from 'postcss';
import autoprefixer from 'autoprefixer';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const distDir = path.resolve(rootDir, process.argv[2] || 'dist');
const assetsDir = path.join(distDir, 'assets');

const ACCENT_CHROMA = 0.162;
const DEFAULT_ACCENT = 'blue';

function readAccentPresets() {
  const settingsPath = path.join(rootDir, 'src', 'types', 'settings.ts');
  const source = fs.readFileSync(settingsPath, 'utf8');
  const presets = [...source.matchAll(/\{\s*name:\s*'([^']+)',\s*hue:\s*(null|\d+)\s*\}/g)].map(
    ([, name, hue]) => ({
      name: name.toLowerCase(),
      hue: hue === 'null' ? 0 : Number(hue),
      chroma: hue === 'null' ? 0 : ACCENT_CHROMA,
    })
  );
  if (presets.length === 0) {
    throw new Error('Could not read ACCENT_COLOR_PRESETS from src/types/settings.ts');
  }
  if (!presets.some((preset) => preset.name === DEFAULT_ACCENT)) {
    throw new Error(`Default accent "${DEFAULT_ACCENT}" not found in ACCENT_COLOR_PRESETS`);
  }
  return presets;
}

function oklchToRgb(L, C, H) {
  const hue = (H * Math.PI) / 180;
  const a = C * Math.cos(hue);
  const b = C * Math.sin(hue);
  const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = L - 0.0894841775 * a - 1.291485548 * b;
  const l = l_ * l_ * l_;
  const m = m_ * m_ * m_;
  const s = s_ * s_ * s_;
  const r = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
  const g = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
  const bl = -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s;
  const gamma = (value) => {
    const clamped = Math.min(1, Math.max(0, value));
    return clamped <= 0.0031308
      ? 12.92 * clamped
      : 1.055 * Math.pow(clamped, 1 / 2.4) - 0.055;
  };
  return [gamma(r), gamma(g), gamma(bl)].map((value) => Math.round(value * 255));
}

function splitTopLevel(input, separator) {
  const parts = [];
  let depth = 0;
  let current = '';
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (ch === '(') depth++;
    else if (ch === ')') depth--;
    if (ch === separator && depth === 0) {
      parts.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  parts.push(current);
  return parts;
}

function splitWhitespaceTopLevel(input) {
  const parts = [];
  let depth = 0;
  let current = '';
  for (let i = 0; i < input.length; i++) {
    const ch = input[i];
    if (ch === '(') depth++;
    else if (ch === ')') depth--;
    if (/\s/.test(ch) && depth === 0) {
      if (current) {
        parts.push(current);
        current = '';
      }
    } else {
      current += ch;
    }
  }
  if (current) parts.push(current);
  return parts;
}

function parseComponent(token) {
  const trimmed = token.trim();
  if (trimmed === 'var(--accent-hue)') return 'accentHue';
  if (trimmed === 'var(--accent-chroma)') return 'accentChroma';
  const value = parseFloat(trimmed);
  if (!Number.isFinite(value)) return null;
  return trimmed.endsWith('%') ? value / 100 : value;
}

function parseOklch(value) {
  const trimmed = value.trim();
  if (!trimmed.startsWith('oklch(') || !trimmed.endsWith(')')) return null;
  const inner = trimmed.slice(6, -1);
  const [colorPart, alphaPart] = splitTopLevel(inner, '/');
  const tokens = splitWhitespaceTopLevel(colorPart);
  if (tokens.length < 3) return null;
  const L = parseComponent(tokens[0]);
  const C = parseComponent(tokens[1]);
  const H = parseComponent(tokens[2]);
  if (typeof L !== 'number' || C === null || H === null) return null;
  const alpha = alphaPart === undefined ? 1 : parseComponent(alphaPart);
  if (typeof alpha !== 'number') return null;
  const chroma = C === 'accentChroma' ? 'accent' : C;
  const hue = H === 'accentHue' ? 'accent' : H;
  return {
    L,
    C: chroma,
    H: hue,
    alpha,
    dynamic: chroma === 'accent' || hue === 'accent',
  };
}

function evaluateOklch(spec, accent) {
  const chroma = spec.C === 'accent' ? accent.chroma : spec.C;
  const hue = spec.H === 'accent' ? accent.hue : spec.H;
  return oklchToRgb(spec.L, chroma, hue);
}

function formatNumber(value) {
  return String(Number(value.toFixed(4)));
}

function rgbTriplet(rgb) {
  return rgb.join(', ');
}

function colorExpression(varName, rgb, alpha) {
  const rgbValue = `rgba(var(--${varName}-rgb), ${formatNumber(alpha)})`;
  return alpha >= 1 ? `rgb(var(--${varName}-rgb))` : rgbValue;
}

function parseHexColor(value) {
  const match = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(value.trim());
  if (!match) return null;
  let hex = match[1];
  if (hex.length === 3) hex = hex.split('').map((c) => c + c).join('');
  return [parseInt(hex.slice(0, 2), 16), parseInt(hex.slice(2, 4), 16), parseInt(hex.slice(4, 6), 16)];
}

function extractBalancedOklch(value) {
  const results = [];
  let idx = 0;
  while (true) {
    const start = value.indexOf('oklch(', idx);
    if (start < 0) break;
    let depth = 0;
    let end = -1;
    for (let i = start + 5; i < value.length; i++) {
      const ch = value[i];
      if (ch === '(') depth++;
      else if (ch === ')') {
        depth--;
        if (depth === 0) {
          end = i + 1;
          break;
        }
      }
    }
    if (end < 0) break;
    results.push({ start, end, text: value.slice(start, end) });
    idx = end;
  }
  return results;
}

function convertStaticColorFunctions(value) {
  let output = value;
  for (const match of extractBalancedOklch(output).reverse()) {
    const spec = parseOklch(match.text);
    if (!spec || spec.dynamic) continue;
    const rgb = evaluateOklch(spec, { hue: 0, chroma: 0 });
    const replacement =
      spec.alpha >= 1
        ? `rgb(${rgbTriplet(rgb)})`
        : `rgba(${rgbTriplet(rgb)}, ${formatNumber(spec.alpha)})`;
    output = output.slice(0, match.start) + replacement + output.slice(match.end);
  }
  return output;
}

function convertLogicalValue(prop, value) {
  const tokens = splitWhitespaceTopLevel(value);
  const one = tokens[0];
  const two = tokens[1] ?? tokens[0];
  switch (prop) {
    case 'inset': {
      const [top, right = top, bottom = top, left = right] =
        tokens.length === 4 ? tokens : tokens.length === 3 ? [tokens[0], tokens[1], tokens[2], tokens[1]] : tokens.length === 2 ? [tokens[0], tokens[1]] : [one];
      return [
        ['top', top],
        ['right', right],
        ['bottom', bottom],
        ['left', left],
      ];
    }
    case 'inset-inline':
      return [
        ['left', one],
        ['right', two],
      ];
    case 'inset-block':
      return [
        ['top', one],
        ['bottom', two],
      ];
    case 'inset-inline-start':
      return [['left', one]];
    case 'inset-inline-end':
      return [['right', one]];
    case 'inset-block-start':
      return [['top', one]];
    case 'inset-block-end':
      return [['bottom', one]];
    case 'margin-inline':
      return [
        ['margin-left', one],
        ['margin-right', two],
      ];
    case 'margin-block':
      return [
        ['margin-top', one],
        ['margin-bottom', two],
      ];
    case 'margin-inline-start':
      return [['margin-left', one]];
    case 'margin-inline-end':
      return [['margin-right', one]];
    case 'margin-block-start':
      return [['margin-top', one]];
    case 'margin-block-end':
      return [['margin-bottom', one]];
    case 'padding-inline':
      return [
        ['padding-left', one],
        ['padding-right', two],
      ];
    case 'padding-block':
      return [
        ['padding-top', one],
        ['padding-bottom', two],
      ];
    case 'padding-inline-start':
      return [['padding-left', one]];
    case 'padding-inline-end':
      return [['padding-right', one]];
    case 'padding-block-start':
      return [['padding-top', one]];
    case 'padding-block-end':
      return [['padding-bottom', one]];
    case 'scroll-margin-inline':
      return [
        ['scroll-margin-left', one],
        ['scroll-margin-right', two],
      ];
    case 'scroll-margin-block':
      return [
        ['scroll-margin-top', one],
        ['scroll-margin-bottom', two],
      ];
    case 'scroll-margin-inline-start':
      return [['scroll-margin-left', one]];
    case 'scroll-margin-inline-end':
      return [['scroll-margin-right', one]];
    case 'scroll-margin-block-start':
      return [['scroll-margin-top', one]];
    case 'scroll-margin-block-end':
      return [['scroll-margin-bottom', one]];
    case 'border-inline-start':
    case 'border-inline-start-width':
    case 'border-inline-start-style':
    case 'border-inline-start-color':
      return [[prop.replace('border-inline-start', 'border-left'), value]];
    case 'border-inline-end':
    case 'border-inline-end-width':
    case 'border-inline-end-style':
    case 'border-inline-end-color':
      return [[prop.replace('border-inline-end', 'border-right'), value]];
    case 'border-block-start':
    case 'border-block-start-width':
    case 'border-block-start-style':
    case 'border-block-start-color':
      return [[prop.replace('border-block-start', 'border-top'), value]];
    case 'border-block-end':
    case 'border-block-end-width':
    case 'border-block-end-style':
    case 'border-block-end-color':
      return [[prop.replace('border-block-end', 'border-bottom'), value]];
    default:
      return null;
  }
}

function findMainCss() {
  if (!fs.existsSync(assetsDir)) {
    throw new Error(`Assets directory not found: ${assetsDir}. Run vite build first.`);
  }
  const candidates = fs
    .readdirSync(assetsDir)
    .filter((name) => name.endsWith('.css'))
    .map((name) => {
      const full = path.join(assetsDir, name);
      return { full, size: fs.statSync(full).size };
    })
    .sort((a, b) => b.size - a.size);
  if (candidates.length === 0) {
    throw new Error(`No CSS files found in ${assetsDir}`);
  }
  return candidates[0].full;
}

async function main() {
  const accents = readAccentPresets();
  const defaultAccent = accents.find((accent) => accent.name === DEFAULT_ACCENT);
  const inputPath = findMainCss();
  const inputCss = fs.readFileSync(inputPath, 'utf8');
  const root = postcss.parse(inputCss, { from: inputPath });

  const alphaVars = new Set();
  const themeDynamic = { dark: new Map(), light: new Map() };
  const rgbVars = new Set();

  // 1) Convert oklch() custom properties (palette + app themes).
  root.walkRules((rule) => {
    const isPalette = rule.selector.includes(':host');
    const themeSelector = rule.selector.trim();
    const themeKind =
      themeSelector === '.light' ? 'light' : themeSelector === '.dark' || themeSelector === ':root' ? 'dark' : null;
    const hasOklchCustomProps = rule.nodes?.some(
      (node) => node.type === 'decl' && node.prop.startsWith('--') && node.value.includes('oklch(')
    );
    if (!isPalette && !(themeKind && hasOklchCustomProps)) return;

    const dynamicEntries = [];
    for (const node of [...(rule.nodes ?? [])]) {
      if (node.type !== 'decl' || !node.prop.startsWith('--')) continue;
      if (node.value.includes('oklch(')) {
        const spec = parseOklch(node.value);
        if (!spec) continue;
        const varName = node.prop.slice(2);
        if (spec.alpha < 1) alphaVars.add(node.prop);
        rgbVars.add(node.prop);
        if (spec.dynamic && !isPalette && themeKind) {
          dynamicEntries.push({ prop: node.prop, spec });
          node.remove();
          continue;
        }
        const accent = isPalette ? { hue: 0, chroma: 0 } : defaultAccent;
        const rgb = evaluateOklch(spec, accent);
        node.value = colorExpression(varName, rgb, spec.alpha);
        node.cloneBefore({
          prop: `--${varName}-rgb`,
          value: rgbTriplet(rgb),
        });
        continue;
      }
      // Static hex palette colors used by color-mix(): emit a companion triplet.
      if (node.prop === '--color-black' || node.prop === '--color-white') {
        const rgb = parseHexColor(node.value);
        if (rgb) {
          rgbVars.add(node.prop);
          node.cloneBefore({ prop: `${node.prop}-rgb`, value: rgbTriplet(rgb) });
        }
      }
    }

    if (themeKind && dynamicEntries.length > 0 && !isPalette) {
      const map = themeDynamic[themeKind];
      for (const entry of dynamicEntries) map.set(entry.prop, entry.spec);
      // Base theme values use the default (blue) accent; accent selectors override them.
      for (const { prop, spec } of dynamicEntries) {
        const varName = prop.slice(2);
        const rgb = evaluateOklch(spec, defaultAccent);
        rule.append({ prop: `${prop}-rgb`, value: rgbTriplet(rgb) });
        rule.append({ prop, value: colorExpression(varName, rgb, spec.alpha) });
      }
    }
  });

  // 2) Accent override blocks for legacy CSS (uses html[data-accent]).
  const accentRules = [];
  for (const [themeKind, selectorPrefix] of [
    ['dark', '.dark'],
    ['light', '.light'],
  ]) {
    const entries = [...themeDynamic[themeKind].entries()];
    if (entries.length === 0) continue;
    for (const accent of accents) {
      if (accent.name === DEFAULT_ACCENT) continue;
      const rule = postcss.rule({ selector: `${selectorPrefix}[data-accent="${accent.name}"]` });
      for (const [prop, spec] of entries) {
        const varName = prop.slice(2);
        const rgb = evaluateOklch(spec, accent);
        rule.append({ prop: `${prop}-rgb`, value: rgbTriplet(rgb) });
        rule.append({ prop, value: colorExpression(varName, rgb, spec.alpha) });
      }
      accentRules.push(rule);
    }
  }
  if (accentRules.length > 0) {
    root.append(...accentRules);
  }

  // 3) Convert oklch() values outside custom properties (custom CSS rules).
  root.walkDecls((decl) => {
    if (!decl.value.includes('oklch(')) return;
    if (decl.prop.startsWith('--')) return; // custom props handled above
    // Dynamic accent color outside theme vars (e.g. peek-target-line): map to primary-rgb.
    const dynamicCalls = extractBalancedOklch(decl.value).map((item) => ({
      ...item,
      spec: parseOklch(item.text),
    }));
    let value = decl.value;
    for (const call of dynamicCalls.reverse()) {
      if (!call.spec) continue;
      if (call.spec.dynamic) {
        // Matches the --primary definition: oklch(0.66 accent-chroma accent-hue / alpha)
        if (Math.abs(call.spec.L - 0.66) < 0.001 && Math.abs(call.spec.alpha - 0.16) < 0.001) {
          const replacement = `rgba(var(--primary-rgb), ${formatNumber(call.spec.alpha)})`;
          value = value.slice(0, call.start) + replacement + value.slice(call.end);
        }
      } else {
        const rgb = evaluateOklch(call.spec, { hue: 0, chroma: 0 });
        const replacement =
          call.spec.alpha >= 1
            ? `rgb(${rgbTriplet(rgb)})`
            : `rgba(${rgbTriplet(rgb)}, ${formatNumber(call.spec.alpha)})`;
        value = value.slice(0, call.start) + replacement + value.slice(call.end);
      }
    }
    decl.value = value;
  });

  // 4) Convert color-mix() declarations inside @supports (color: color-mix(...)) blocks.
  const convertColorMix = (value) => {
    if (/color-mix\([^)]*color-mix\(/i.test(value) || /currentcolor/i.test(value)) return null;
    let failed = false;
    const converted = value.replace(
      /color-mix\(\s*in\s+oklab\s*,\s*var\((--[\w-]+)\)\s+([0-9.]+)%\s*,\s*transparent\s*\)/gi,
      (match, prop, pct) => {
        if (alphaVars.has(prop)) {
          failed = true;
          return match;
        }
        return `rgba(var(${prop}-rgb), ${formatNumber(Number(pct) / 100)})`;
      }
    );
    if (failed || /color-mix\(/i.test(converted)) return null;
    return converted;
  };

  const processColorMixSupports = (container) => {
    for (const node of [...(container.nodes ?? [])]) {
      if (
        node.type === 'atrule' &&
        node.name === 'supports' &&
        /color-mix\(in lab/i.test(node.params)
      ) {
        node.walkDecls((decl) => {
          if (!/color-mix\(/i.test(decl.value)) return;
          const converted = convertColorMix(decl.value);
          if (converted === null) decl.remove();
          else decl.value = converted;
        });
        const pruneEmpty = (parent) => {
          for (const child of [...(parent.nodes ?? [])]) {
            if (child.nodes) pruneEmpty(child);
          }
          if (
            parent.type === 'rule' &&
            (!parent.nodes || parent.nodes.every((child) => child.type === 'comment'))
          ) {
            parent.remove();
          }
        };
        pruneEmpty(node);
        if (node.nodes && node.nodes.length > 0) {
          node.replaceWith(...node.nodes);
        } else {
          node.remove();
        }
      } else if (node.nodes) {
        processColorMixSupports(node);
      }
    }
  };
  processColorMixSupports(root);

  // Any remaining simple color-mix() outside @supports (should not happen for Tailwind v4).
  root.walkDecls((decl) => {
    if (!/color-mix\(/i.test(decl.value)) return;
    const converted = convertColorMix(decl.value);
    if (converted === null) {
      // Leave a valid solid fallback value if one can be extracted; otherwise drop.
      decl.remove();
    } else {
      decl.value = converted;
    }
  });

  // 5) Drop @property (Safari 14 ignores it; the flattened properties fallback layer covers defaults).
  root.walkAtRules('property', (atRule) => atRule.remove());

  // 6) Flatten @layer blocks in source order.
  const flattenLayers = (container) => {
    for (const node of [...(container.nodes ?? [])]) {
      if (node.type === 'atrule' && node.name === 'layer') {
        if (node.nodes && node.nodes.length > 0) {
          flattenLayers(node);
          node.replaceWith(...node.nodes);
        } else {
          node.remove();
        }
      } else if (node.nodes) {
        flattenLayers(node);
      }
    }
  };
  flattenLayers(root);

  // 7) Remove selectors Safari 14 cannot parse/apply (:has, ::backdrop).
  root.walkRules((rule) => {
    if (rule.selector.includes(':has(')) {
      rule.remove();
      return;
    }
    let selector = rule.selector;
    selector = selector
      .replace(/,\s*::backdrop\b/g, '')
      .replace(/^::backdrop\s*,\s*/, '')
      .replace(/^::backdrop$/g, '');
    if (!selector.trim()) {
      rule.remove();
      return;
    }
    rule.selector = selector;
  });

  // 8) Convert logical/inset properties to physical properties.
  root.walkDecls((decl) => {
    if (decl.prop.startsWith('--')) return;
    const converted = convertLogicalValue(decl.prop, decl.value);
    if (!converted) return;
    const replacement = converted.map(([prop, value]) => decl.clone({ prop, value }));
    decl.replaceWith(...replacement);
  });

  // 9) Safari 14.0 lacks individual transform properties (translate/scale/rotate).
  // Convert them to a combined `transform` driven by custom properties so rules
  // sharing an element (e.g. translate + rotate) still compose correctly.
  // Tailwind stores scale factors as percentages (e.g. 105%); transform: scale()
  // needs unitless numbers in Safari 14, so convert those custom properties too.
  root.walkDecls((decl) => {
    if (!/^--tw-scale-[xyz]$/.test(decl.prop)) return;
    const value = decl.value.trim();
    if (/^-?[\d.]+%$/.test(value)) {
      decl.value = formatNumber(parseFloat(value) / 100);
    }
  });
  const combinedTransform =
    'translate(var(--tw-translate-x, 0px), var(--tw-translate-y, 0px)) ' +
    'rotate(var(--gap-legacy-rotate, 0deg)) ' +
    'scale(var(--tw-scale-x, 1), var(--tw-scale-y, 1))';
  root.walkDecls((decl) => {
    if (decl.prop === 'translate') {
      decl.prop = 'transform';
      decl.value = combinedTransform;
    } else if (decl.prop === 'scale') {
      const value = decl.value.trim();
      if (!value.startsWith('var(')) {
        const tokens = splitWhitespaceTopLevel(value);
        decl.cloneBefore({ prop: '--tw-scale-x', value: tokens[0] });
        decl.cloneBefore({ prop: '--tw-scale-y', value: tokens[1] ?? tokens[0] });
      }
      decl.prop = 'transform';
      decl.value = combinedTransform;
    } else if (decl.prop === 'rotate') {
      decl.cloneBefore({ prop: '--gap-legacy-rotate', value: decl.value.trim() });
      decl.prop = 'transform';
      decl.value = combinedTransform;
    }
    // Safari 14 does not know the individual transform keywords in transition-property.
    if (decl.prop === 'transition-property' && /\b(?:translate|scale|rotate)\b/.test(decl.value)) {
      const kept = splitTopLevel(decl.value, ',')
        .map((part) => part.trim())
        .filter((part) => !/^(?:translate|scale|rotate)$/.test(part));
      if (!kept.includes('transform')) kept.push('transform');
      decl.value = kept.join(', ');
    }
  });

  // 10) Flex gap fallback: Safari 14 does not support gap in flexbox.
  const gapRules = [];
  root.walkRules((rule) => {
    if (!/^\.gap-(\[[^\]]+\]|\d+(?:\\\.\d+)?)$/.test(rule.selector)) return;
    const gapDecl = rule.nodes?.find((node) => node.type === 'decl' && node.prop === 'gap');
    if (!gapDecl) return;
    gapRules.push({ selector: rule.selector.trim(), value: gapDecl.value });
  });
  for (const { selector, value } of gapRules) {
    const combos = [
      [`.flex${selector}:not(.flex-col):not(.flex-col-reverse):not(.flex-row-reverse) > * + *`, 'margin-left'],
      [`.inline-flex${selector}:not(.flex-col):not(.flex-col-reverse):not(.flex-row-reverse) > * + *`, 'margin-left'],
      [`.flex${selector}.flex-row-reverse > * + *`, 'margin-right'],
      [`.inline-flex${selector}.flex-row-reverse > * + *`, 'margin-right'],
      [`.flex${selector}.flex-col > * + *`, 'margin-top'],
      [`.inline-flex${selector}.flex-col > * + *`, 'margin-top'],
      [`.flex${selector}.flex-col-reverse > * + *`, 'margin-bottom'],
      [`.inline-flex${selector}.flex-col-reverse > * + *`, 'margin-bottom'],
    ];
    for (const [sel, prop] of combos) {
      const fallbackRule = postcss.rule({ selector: sel });
      fallbackRule.append({ prop, value });
      root.append(fallbackRule);
    }
  }

  // 11) Vendor prefixes for Safari 14 (in addition to what Tailwind already emits).
  const prefixed = await postcss([
    autoprefixer({ overrideBrowserslist: ['Safari >= 14', 'iOS >= 14'] }),
  ]).process(root.toString(), { from: undefined });

  const output = prefixed.css;

  // Sanity checks: no modern-only constructs should remain in legacy CSS.
  const checks = [
    ['@layer', /@layer\b/],
    ['@property', /@property\b/],
    ['oklch()', /oklch\(/],
    ['color-mix()', /color-mix\(/],
    [':has()', /:has\(/],
    ['::backdrop', /::backdrop\b/],
    ['inset logical', /\binset-(?:inline|block)\b/],
    ['accent oklch vars', /var\(--accent-(?:hue|chroma)\)/],
    ['individual transforms', /(?<![a-z-])(?:translate|scale|rotate)\s*:/],
    ['scale percentages', /--tw-scale-[xyz]\s*:\s*-?[\d.]+%/],
    ['individual transform transitions', /transition-property\s*:[^;}]*\b(?:translate|scale|rotate)\b/],
  ];
  for (const [name, pattern] of checks) {
    if (pattern.test(output)) {
      throw new Error(`Legacy CSS still contains unsupported construct: ${name}`);
    }
  }

  // Verify every --*-rgb referenced by rgba(var(--x-rgb)) is defined somewhere.
  const definedRgb = new Set(
    [...output.matchAll(/(--[\w-]+-rgb)\s*:/g)].map((match) => match[1].slice(0, -4))
  );
  const missingRgb = new Set();
  for (const match of output.matchAll(/var\((--[\w-]+)-rgb\)/g)) {
    if (!definedRgb.has(match[1])) missingRgb.add(match[1]);
  }
  if (missingRgb.size > 0) {
    throw new Error(`Missing companion RGB variables: ${[...missingRgb].join(', ')}`);
  }

  const outputPath = path.join(distDir, 'legacy.css');
  fs.writeFileSync(outputPath, output);
  const dynamicCount = themeDynamic.dark.size + themeDynamic.light.size;
  console.log(
    `[legacy-css] Wrote ${path.relative(rootDir, outputPath)} (${Math.round(output.length / 1024)} KB) ` +
      `from ${path.basename(inputPath)} (${accents.length} accents, ${dynamicCount} dynamic theme vars, ${gapRules.length} gap fallbacks)`
  );
}

main().catch((error) => {
  console.error('[legacy-css] Failed:', error);
  process.exit(1);
});
