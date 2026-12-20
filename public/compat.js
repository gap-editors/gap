/*
 * Startup compatibility guard for Gap.
 *
 * Runs as a classic script before the application module bundle. Old WebKit
 * builds (e.g. macOS 10.15's Safari 14 engine) cannot parse/apply Tailwind v4
 * CSS or run Monaco 0.55 / xterm 6, which previously caused a silent black
 * screen. Detect the required capabilities up front and show a readable,
 * self-contained message instead.
 *
 * Keep this file ES5-compatible and dependency-free so it can still run when
 * the modern app bundle cannot.
 */
(function () {
  'use strict';

  var screenEl = null;

  function ensureStyle() {
    if (document.getElementById('gap-compat-style')) return;
    var style = document.createElement('style');
    style.id = 'gap-compat-style';
    style.textContent = [
      '#gap-compat-screen{position:fixed;top:0;left:0;right:0;bottom:0;z-index:2147483647;display:flex;align-items:center;justify-content:center;padding:24px;box-sizing:border-box;background:#0c0f15;color:#e8ecf4;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif;font-size:14px;line-height:1.5;}',
      '#gap-compat-screen *{box-sizing:border-box;}',
      '#gap-compat-screen .gap-compat-card{width:100%;max-width:580px;background:#151a24;border:1px solid #2b3446;border-radius:14px;padding:24px 26px;box-shadow:0 20px 60px rgba(0,0,0,.45);}',
      '#gap-compat-screen .gap-compat-badge{display:inline-block;padding:2px 8px;border-radius:999px;background:#3a2a16;color:#ffcc80;font-size:11px;font-weight:600;letter-spacing:.04em;margin-bottom:12px;}',
      '#gap-compat-screen h1{margin:0 0 8px;font-size:18px;font-weight:600;color:#f3f6fb;}',
      '#gap-compat-screen p{margin:0 0 10px;color:#aeb8c9;}',
      '#gap-compat-screen pre{margin:12px 0 0;padding:10px 12px;background:#0e131c;border:1px solid #242d3d;border-radius:8px;color:#c8d2e3;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:11px;line-height:1.55;white-space:pre-wrap;word-break:break-word;max-height:180px;overflow:auto;}',
      '#gap-compat-screen .gap-compat-actions{margin-top:18px;display:flex;justify-content:flex-end;}',
      '#gap-compat-screen button{appearance:none;-webkit-appearance:none;border:1px solid #3a4760;background:#243149;color:#f3f6fb;border-radius:8px;padding:8px 14px;font-size:13px;font-weight:500;cursor:pointer;}',
      '#gap-compat-screen button:hover{background:#2d3c57;}'
    ].join('\n');
    (document.head || document.documentElement).appendChild(style);
  }

  function buildScreen(kind, title, message, details) {
    ensureStyle();
    if (screenEl && screenEl.parentNode) screenEl.parentNode.removeChild(screenEl);

    var root = document.createElement('div');
    root.id = 'gap-compat-screen';
    root.setAttribute('data-kind', kind);
    root.setAttribute('role', 'alert');

    var card = document.createElement('div');
    card.className = 'gap-compat-card';

    var badge = document.createElement('div');
    badge.className = 'gap-compat-badge';
    badge.textContent = kind === 'unsupported' ? 'SYSTEM NOT SUPPORTED' : 'STARTUP ERROR';
    card.appendChild(badge);

    var heading = document.createElement('h1');
    heading.textContent = title;
    card.appendChild(heading);

    var paragraph = document.createElement('p');
    paragraph.textContent = message;
    card.appendChild(paragraph);

    if (details && details.length > 0) {
      var pre = document.createElement('pre');
      pre.textContent = details.join('\n');
      card.appendChild(pre);
    }

    var actions = document.createElement('div');
    actions.className = 'gap-compat-actions';
    var button = document.createElement('button');
    button.type = 'button';
    button.textContent = 'Reload';
    button.addEventListener('click', function () {
      window.location.reload();
    });
    actions.appendChild(button);
    card.appendChild(actions);

    root.appendChild(card);
    (document.body || document.documentElement).appendChild(root);
    screenEl = root;
  }

  function showUnsupported(missing) {
    buildScreen(
      'unsupported',
      'Gap requires a newer system WebView',
      'This system WebView is missing features required by Gap (Monaco 0.55, Tailwind CSS v4 and xterm 6). On macOS, Gap requires macOS 13.3 Ventura or later. Windows requires a current WebView2 runtime; Linux requires a recent WebKitGTK 4.1.',
      ['Missing capabilities:\n- ' + missing.join('\n- ')]
    );
  }

  function showStartupError(message) {
    if (document.getElementById('gap-compat-screen')) return;
    buildScreen(
      'startup',
      'Gap failed to start',
      'An unexpected error occurred before the interface could load. Reload the app; if the problem persists, include the details below in a bug report.',
      [String(message || 'Unknown startup error')]
    );
  }

  function probeMatchMediaListener() {
    try {
      if (typeof window.matchMedia !== 'function') return false;
      var query = window.matchMedia('(min-width: 0px)');
      return !!query && typeof query.addEventListener === 'function';
    } catch (e) {
      return false;
    }
  }

  function probeCssSupports(property, value) {
    try {
      return typeof CSS !== 'undefined' && typeof CSS.supports === 'function' && CSS.supports(property, value);
    } catch (e) {
      return false;
    }
  }

  function probeCssLayer() {
    var style = null;
    var parent = null;
    try {
      style = document.createElement('style');
      style.textContent =
        '#gap-layer-parent{color:rgb(7,7,7)}' +
        '@layer gap-probe{#gap-layer-probe{color:rgb(1,2,3)}}';
      (document.head || document.documentElement).appendChild(style);

      parent = document.createElement('div');
      parent.id = 'gap-layer-parent';
      var probe = document.createElement('div');
      probe.id = 'gap-layer-probe';
      parent.appendChild(probe);
      document.documentElement.appendChild(parent);

      return window.getComputedStyle(probe).color === 'rgb(1, 2, 3)';
    } catch (e) {
      return false;
    } finally {
      if (parent && parent.parentNode) parent.parentNode.removeChild(parent);
      if (style && style.parentNode) style.parentNode.removeChild(style);
    }
  }

  function probeRandomUuid() {
    try {
      return typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function';
    } catch (e) {
      return false;
    }
  }

  function probeHasSelector() {
    var parent = null;
    try {
      parent = document.createElement('div');
      parent.appendChild(document.createElement('span'));
      return typeof parent.matches === 'function' && parent.matches(':has(span)');
    } catch (e) {
      return false;
    } finally {
      if (parent && parent.parentNode) parent.parentNode.removeChild(parent);
    }
  }

  function runCapabilityChecks() {
    var missing = [];
    if (!probeMatchMediaListener()) missing.push('MediaQueryList.addEventListener');
    if (typeof Object.hasOwn !== 'function') missing.push('Object.hasOwn');
    if (typeof WeakRef !== 'function') missing.push('WeakRef');
    if (typeof ResizeObserver !== 'function') missing.push('ResizeObserver');
    if (typeof OffscreenCanvas !== 'function') missing.push('OffscreenCanvas');
    if (!probeRandomUuid()) missing.push('crypto.randomUUID');
    if (!probeCssSupports('color', 'oklch(0.5 0.1 200)')) missing.push('CSS oklch()');
    if (!probeCssSupports('color', 'color-mix(in oklab, red 50%, blue)')) missing.push('CSS color-mix()');
    if (!probeHasSelector()) missing.push('CSS :has()');
    if (!probeCssLayer()) missing.push('CSS @layer');
    return missing;
  }

  window.__GAP_APP_READY__ = false;

  var missing = runCapabilityChecks();
  if (missing.length > 0) {
    // Keep the specific compatibility screen; startup errors below must not replace it.
    window.__GAP_COMPAT_MISSING__ = missing;
    showUnsupported(missing);
    return;
  }

  // Catch module-evaluation or early startup failures before React mounts.
  window.addEventListener('error', function (event) {
    if (window.__GAP_APP_READY__) return;
    if (event && event.target && event.target !== window && event.target.tagName) return;
    var message =
      (event && (event.message || (event.error && event.error.message))) || 'Unknown startup error';
    showStartupError(message);
  });

  window.addEventListener('unhandledrejection', function (event) {
    if (window.__GAP_APP_READY__) return;
    var reason = event ? event.reason : null;
    var message =
      reason && reason.message ? reason.message : String(reason || 'Unknown startup error');
    showStartupError(message);
  });
})();
