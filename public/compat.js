/*
 * Startup compatibility layer for Gap.
 *
 * Runs as a classic script before the application module bundle.
 * - Installs small polyfills required by Monaco 0.55 / the app on older
 *   WebKit (Safari 14 / macOS 10.15): MediaQueryList.addEventListener,
 *   Object.hasOwn, WeakRef, FinalizationRegistry, Array/String.at,
 *   Array.findLast/findLastIndex, structuredClone, Intl.Segmenter and
 *   crypto.randomUUID.
 * - Detects modern CSS support (oklch, color-mix, @layer, :has) and loads the
 *   generated /legacy.css stylesheet when needed.
 * - Shows a readable compatibility screen instead of a silent black window
 *   when truly required capabilities are missing or startup fails before mount.
 *
 * Keep this file ES5-compatible and dependency-free.
 */
(function () {
  'use strict';

  var screenEl = null;

  // ---- Polyfills (must run before any module executes) ----

  function installPolyfills() {
    if (typeof window.matchMedia === 'function') {
      var originalMatchMedia = window.matchMedia;
      var wrappedMatchMedia = function (query) {
        var mql = originalMatchMedia.call(window, query);
        try {
          if (mql && typeof mql.addEventListener !== 'function') {
            mql.addEventListener = function (type, listener) {
              if (type === 'change' && typeof mql.addListener === 'function') {
                mql.addListener(listener);
              }
            };
          }
          if (mql && typeof mql.removeEventListener !== 'function') {
            mql.removeEventListener = function (type, listener) {
              if (type === 'change' && typeof mql.removeListener === 'function') {
                mql.removeListener(listener);
              }
            };
          }
        } catch (e) {
          // Ignore non-extensible MediaQueryList implementations.
        }
        return mql;
      };
      try {
        window.matchMedia = wrappedMatchMedia;
      } catch (e) {
        // Ignore read-only matchMedia implementations.
      }
    }

    if (typeof Object.hasOwn !== 'function') {
      Object.hasOwn = function (object, key) {
        if (object === null || object === undefined) {
          throw new TypeError('Cannot convert undefined or null to object');
        }
        return Object.prototype.hasOwnProperty.call(Object(object), key);
      };
    }

    if (typeof window.WeakRef !== 'function') {
      var WeakRefShim = function (target) {
        if (!(this instanceof WeakRefShim)) {
          throw new TypeError("Failed to construct 'WeakRef': Please use the 'new' operator");
        }
        this._target = target;
      };
      WeakRefShim.prototype.deref = function () {
        return this._target;
      };
      try {
        window.WeakRef = WeakRefShim;
      } catch (e) {
        // Ignore.
      }
    }

    if (window.crypto && typeof window.crypto.randomUUID !== 'function') {
      var randomUUID = function () {
        var bytes = new Uint8Array(16);
        window.crypto.getRandomValues(bytes);
        bytes[6] = (bytes[6] & 0x0f) | 0x40;
        bytes[8] = (bytes[8] & 0x3f) | 0x80;
        var hex = [];
        for (var i = 0; i < 16; i++) {
          hex.push((bytes[i] + 0x100).toString(16).slice(1));
        }
        var value = hex.join('');
        return (
          value.slice(0, 8) +
          '-' +
          value.slice(8, 12) +
          '-' +
          value.slice(12, 16) +
          '-' +
          value.slice(16, 20) +
          '-' +
          value.slice(20)
        );
      };
      try {
        Object.defineProperty(window.crypto, 'randomUUID', {
          value: randomUUID,
          configurable: true,
          writable: true,
        });
      } catch (e) {
        try {
          window.crypto.randomUUID = randomUUID;
        } catch (e2) {
          // Ignore.
        }
      }
    }

    function defineMethod(target, name, fn) {
      try {
        Object.defineProperty(target, name, { value: fn, configurable: true, writable: true });
      } catch (e) {
        try {
          target[name] = fn;
        } catch (e2) {
          // Ignore read-only built-ins.
        }
      }
    }

    function toInteger(value) {
      var number = Number(value);
      if (isNaN(number) || number === 0 || !isFinite(number)) {
        return number === Infinity ? Infinity : number === -Infinity ? -Infinity : 0;
      }
      return number < 0 ? Math.ceil(number) : Math.floor(number);
    }

    if (typeof Array.prototype.at !== 'function') {
      defineMethod(Array.prototype, 'at', function (index) {
        var n = toInteger(index);
        if (n < 0) n += this.length;
        if (n < 0 || n >= this.length) return undefined;
        return this[n];
      });
    }

    if (typeof String.prototype.at !== 'function') {
      defineMethod(String.prototype, 'at', function (index) {
        var n = toInteger(index);
        if (n < 0) n += this.length;
        if (n < 0 || n >= this.length) return undefined;
        return this.charAt(n);
      });
    }

    if (typeof Array.prototype.findLast !== 'function') {
      defineMethod(Array.prototype, 'findLast', function (predicate, thisArg) {
        for (var i = this.length - 1; i >= 0; i--) {
          if (predicate.call(thisArg, this[i], i, this)) return this[i];
        }
        return undefined;
      });
    }

    if (typeof Array.prototype.findLastIndex !== 'function') {
      defineMethod(Array.prototype, 'findLastIndex', function (predicate, thisArg) {
        for (var i = this.length - 1; i >= 0; i--) {
          if (predicate.call(thisArg, this[i], i, this)) return i;
        }
        return -1;
      });
    }

    if (typeof window.FinalizationRegistry !== 'function') {
      var FinalizationRegistryShim = function (cleanupCallback) {
        if (typeof cleanupCallback !== 'function') {
          throw new TypeError('FinalizationRegistry requires a cleanup callback');
        }
        this._cleanup = cleanupCallback;
      };
      FinalizationRegistryShim.prototype.register = function () {};
      FinalizationRegistryShim.prototype.unregister = function () {};
      try {
        window.FinalizationRegistry = FinalizationRegistryShim;
      } catch (e) {
        // Ignore.
      }
    }

    if (typeof window.structuredClone !== 'function') {
      var cloneValue = function (value, seen) {
        if (value === null || typeof value !== 'object') return value;
        if (seen.has(value)) return seen.get(value);
        if (value instanceof Date) return new Date(value.getTime());
        if (value instanceof RegExp) return new RegExp(value.source, value.flags || '');
        if (typeof ArrayBuffer !== 'undefined' && value instanceof ArrayBuffer) return value.slice(0);
        if (typeof ArrayBuffer !== 'undefined' && ArrayBuffer.isView && ArrayBuffer.isView(value)) {
          var copiedBuffer = cloneValue(value.buffer, seen);
          if (typeof DataView !== 'undefined' && value instanceof DataView) {
            return new DataView(copiedBuffer, value.byteOffset, value.byteLength);
          }
          return new value.constructor(copiedBuffer, value.byteOffset, value.length);
        }
        if (value instanceof Map) {
          var mapCopy = new Map();
          seen.set(value, mapCopy);
          value.forEach(function (item, key) {
            mapCopy.set(cloneValue(key, seen), cloneValue(item, seen));
          });
          return mapCopy;
        }
        if (value instanceof Set) {
          var setCopy = new Set();
          seen.set(value, setCopy);
          value.forEach(function (item) {
            setCopy.add(cloneValue(item, seen));
          });
          return setCopy;
        }
        if (Array.isArray(value)) {
          var arrayCopy = [];
          seen.set(value, arrayCopy);
          for (var i = 0; i < value.length; i++) {
            if (i in value) arrayCopy[i] = cloneValue(value[i], seen);
          }
          arrayCopy.length = value.length;
          return arrayCopy;
        }
        var objectCopy = {};
        seen.set(value, objectCopy);
        var keys = Object.keys(value);
        for (var j = 0; j < keys.length; j++) {
          objectCopy[keys[j]] = cloneValue(value[keys[j]], seen);
        }
        return objectCopy;
      };
      var structuredCloneShim = function (value) {
        return cloneValue(value, new WeakMap());
      };
      try {
        window.structuredClone = structuredCloneShim;
      } catch (e) {
        // Ignore.
      }
    }

    if (typeof Intl !== 'undefined' && typeof Intl.Segmenter !== 'function') {
      var SegmenterShim = function (locales, options) {
        this._granularity = options && options.granularity ? String(options.granularity) : 'grapheme';
      };
      SegmenterShim.prototype.resolvedOptions = function () {
        return { locale: 'en', granularity: this._granularity };
      };
      SegmenterShim.prototype.segment = function (input) {
        var text = String(input);
        var segments = [];
        var i;
        if (this._granularity === 'grapheme') {
          i = 0;
          while (i < text.length) {
            var code = text.charCodeAt(i);
            var size = code >= 0xd800 && code <= 0xdbff && i + 1 < text.length ? 2 : 1;
            segments.push({ segment: text.slice(i, i + size), index: i, input: text, isWordLike: false });
            i += size;
          }
        } else if (this._granularity === 'word') {
          var wordPattern = /[A-Za-z0-9_\u00c0-\uffff]+|\s+|[^\sA-Za-z0-9_\u00c0-\uffff]/g;
          var match;
          while ((match = wordPattern.exec(text))) {
            segments.push({
              segment: match[0],
              index: match.index,
              input: text,
              isWordLike: /^[A-Za-z0-9_\u00c0-\uffff]/.test(match[0]),
            });
          }
        } else {
          var start = 0;
          for (i = 0; i < text.length; i++) {
            if (text.charAt(i) === '.' || text.charAt(i) === '!' || text.charAt(i) === '?') {
              segments.push({ segment: text.slice(start, i + 1), index: start, input: text, isWordLike: false });
              start = i + 1;
            }
          }
          if (start < text.length) {
            segments.push({ segment: text.slice(start), index: start, input: text, isWordLike: false });
          }
        }
        var result = {
          containing: function (index) {
            for (var k = 0; k < segments.length; k++) {
              var item = segments[k];
              if (index >= item.index && index < item.index + item.segment.length) return item;
            }
            return undefined;
          },
        };
        if (typeof Symbol !== 'undefined' && Symbol.iterator) {
          result[Symbol.iterator] = function () {
            var nextIndex = 0;
            var iterator = {
              next: function () {
                if (nextIndex >= segments.length) return { value: undefined, done: true };
                return { value: segments[nextIndex++], done: false };
              },
            };
            if (Symbol.iterator) iterator[Symbol.iterator] = function () { return iterator; };
            return iterator;
          };
        }
        return result;
      };
      SegmenterShim.supportedLocalesOf = function (locales) {
        if (typeof locales === 'string') return [locales];
        return Array.isArray(locales) ? locales.slice() : [];
      };
      try {
        Intl.Segmenter = SegmenterShim;
      } catch (e) {
        // Ignore.
      }
    }
  }

  installPolyfills();

  // ---- Readable fallback screen (self-contained CSS; no Tailwind dependency) ----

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
      '#gap-compat-screen button:hover{background:#2d3c57;}',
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
      'This system WebView is missing capabilities required by Gap. Gap supports macOS 10.15 Catalina or newer (WebKit 15609+), Windows with a current WebView2 runtime, and Linux with WebKitGTK 4.1.',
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

  // ---- CSS capability detection + legacy stylesheet loading ----

  function probeCssSupports(property, value) {
    try {
      return (
        typeof CSS !== 'undefined' &&
        typeof CSS.supports === 'function' &&
        CSS.supports(property, value)
      );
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

  function cssNeedsLegacy() {
    if (typeof CSS === 'undefined' || typeof CSS.supports !== 'function') return true;
    if (!probeCssSupports('color', 'oklch(0.5 0.1 200)')) return true;
    if (!probeCssSupports('color', 'color-mix(in oklab, red 50%, blue)')) return true;
    if (!probeHasSelector()) return true;
    if (!probeCssLayer()) return true;
    return false;
  }

  function loadLegacyCss() {
    window.__GAP_LEGACY_CSS__ = true;
    if (document.getElementById('gap-legacy-css')) return;
    // legacy.css is a complete replacement for the modern Tailwind/Monaco
    // bundle. Disable the prebuilt stylesheet so old WebKit (which ignores
    // @layer rules) and partially-modern WebKit (which understands some
    // individual transform/animation rules) never apply both sheets and
    // compose transforms twice.
    var modernLinks = document.querySelectorAll('link[rel="stylesheet"]');
    for (var i = 0; i < modernLinks.length; i++) {
      var modernLink = modernLinks[i];
      if (modernLink.id === 'gap-legacy-css') continue;
      try {
        modernLink.disabled = true;
        modernLink.setAttribute('data-gap-disabled', 'true');
      } catch (e) {
        // Ignore stylesheets that cannot be disabled.
      }
    }
    var link = document.createElement('link');
    link.id = 'gap-legacy-css';
    link.rel = 'stylesheet';
    link.href = '/legacy.css';
    (document.head || document.documentElement).appendChild(link);
  }

  // ---- Capability check (only truly required, un-polyfillable APIs) ----

  function runCapabilityChecks() {
    var missing = [];
    if (typeof window.matchMedia !== 'function') {
      missing.push('window.matchMedia');
    } else {
      try {
        var mql = window.matchMedia('(min-width: 0px)');
        if (!mql || typeof mql.addEventListener !== 'function') missing.push('MediaQueryList.addEventListener');
      } catch (e) {
        missing.push('window.matchMedia');
      }
    }
    if (typeof ResizeObserver !== 'function') missing.push('ResizeObserver');
    if (!window.crypto || typeof window.crypto.getRandomValues !== 'function') {
      missing.push('crypto.getRandomValues');
    } else if (typeof window.crypto.randomUUID !== 'function') {
      missing.push('crypto.randomUUID');
    }
    return missing;
  }

  window.__GAP_APP_READY__ = false;

  var missing = runCapabilityChecks();
  if (missing.length > 0) {
    window.__GAP_UNSUPPORTED__ = true;
    window.__GAP_COMPAT_MISSING__ = missing;
    showUnsupported(missing);
    return;
  }

  if (cssNeedsLegacy()) {
    loadLegacyCss();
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
