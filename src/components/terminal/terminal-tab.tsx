import { useRef, useEffect, useState, useCallback, type CSSProperties } from 'react';
import { Terminal as XTerm } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import { WebLinksAddon } from '@xterm/addon-web-links';
import '@xterm/xterm/css/xterm.css';
import { useTerminalStore } from '@/stores/terminal-store';
import { defaultTerminalSettings, getTerminalTheme } from '@/types/terminal';
import type { TerminalSession } from '@/types/terminal';
import { useSettingsStore } from '@/stores/settings-store';

/** Resolve the current themeMode to an effective 'dark' | 'light' value. */
function useEffectiveTheme(): 'dark' | 'light' {
  const themeMode = useSettingsStore((s) => s.settings.theme.themeMode);
  const [resolved, setResolved] = useState<'dark' | 'light'>(() => {
    if (typeof window === 'undefined') return 'dark';
    if (themeMode === 'system') {
      return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }
    return themeMode;
  });

  useEffect(() => {
    if (themeMode !== 'system') {
      setResolved(themeMode);
      return;
    }

    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    setResolved(mq.matches ? 'dark' : 'light');

    const handler = (e: MediaQueryListEvent) => setResolved(e.matches ? 'dark' : 'light');
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, [themeMode]);

  return resolved;
}

interface TerminalTabProps {
  session: TerminalSession;
  isActive: boolean;
}

export function TerminalTab({ session, isActive }: TerminalTabProps) {
  const terminalRef = useRef<HTMLDivElement>(null);
  const xtermRef = useRef<XTerm | null>(null);
  const fitAddonRef = useRef<FitAddon | null>(null);
  const { writeToSession, resizeSession, registerDataCallback, unregisterDataCallback } =
    useTerminalStore();
  const effectiveTheme = useEffectiveTheme();
  const editorTheme = useSettingsStore((s) => s.settings.theme.editorTheme);

  const tryFit = useCallback(() => {
    try { fitAddonRef.current?.fit(); } catch {}
  }, []);

  // Initialize terminal once per session
  useEffect(() => {
    if (!terminalRef.current || xtermRef.current) return;

    const xterm = new XTerm({
      theme: getTerminalTheme(effectiveTheme, editorTheme),
      fontFamily: defaultTerminalSettings.fontFamily,
      fontSize: defaultTerminalSettings.fontSize,
      cursorBlink: defaultTerminalSettings.cursorBlink,
      cursorStyle: defaultTerminalSettings.cursorStyle,
      allowProposedApi: true,
      scrollback: 10000,
    });

    const fitAddon = new FitAddon();
    const webLinksAddon = new WebLinksAddon();

    xterm.loadAddon(fitAddon);
    xterm.loadAddon(webLinksAddon);

    xterm.open(terminalRef.current);
    tryFit();

    xterm.onData((data) => writeToSession(session.id, data));
    xterm.onResize(({ cols, rows }) => resizeSession(session.id, cols, rows));

    const dataCallback = (data: Uint8Array) => {
      if (xtermRef.current) xtermRef.current.write(data);
    };
    registerDataCallback(session.shellId, dataCallback);

    xtermRef.current = xterm;
    fitAddonRef.current = fitAddon;

    setTimeout(() => xterm.focus(), 100);

    return () => {
      unregisterDataCallback(session.shellId);
      xterm.dispose();
      xtermRef.current = null;
      fitAddonRef.current = null;
    };
  }, [session.shellId, session.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // React to theme changes — update xterm colors and force repaint
  useEffect(() => {
    const xterm = xtermRef.current;
    if (!xterm) return;

    const theme = getTerminalTheme(effectiveTheme, editorTheme);
    xterm.options.theme = { ...theme };
    // Force canvas repaint after theme change
    xterm.refresh(0, xterm.rows - 1);
    tryFit();
  }, [effectiveTheme, editorTheme, tryFit]);

  // Fit + focus when becoming active
  useEffect(() => {
    if (!isActive) return;
    tryFit();
    xtermRef.current?.focus();
  }, [isActive, tryFit]);

  // Resize observer
  useEffect(() => {
    if (!isActive || !terminalRef.current) return;

    const observer = new ResizeObserver(tryFit);
    observer.observe(terminalRef.current);
    return () => observer.disconnect();
  }, [isActive, tryFit]);

  // Get the background color matching current theme for seamless edge
  const themeBg = getTerminalTheme(effectiveTheme, editorTheme).background;
  const wrapperStyle = {
    display: isActive ? 'block' : 'none',
    backgroundColor: themeBg,
    '--term-bg': themeBg,
  } as CSSProperties;

  return (
    <div
      className="h-full w-full"
      style={wrapperStyle}
      onClick={() => xtermRef.current?.focus()}
    >
      <div ref={terminalRef} className="h-full w-full p-1" />
    </div>
  );
}
