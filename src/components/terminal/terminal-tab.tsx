import { useRef, useEffect, useState } from 'react';
import { Terminal as XTerm } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import { WebLinksAddon } from '@xterm/addon-web-links';
import '@xterm/xterm/css/xterm.css';
import { useTerminalStore } from '@/stores/terminal-store';
import { defaultTerminalSettings, getTerminalTheme } from '@/types/terminal';
import type { TerminalSession } from '@/types/terminal';
import { useSettingsStore } from '@/stores/settings-store';

// Custom hook to get effective theme
function useEffectiveTheme() {
  const themeMode = useSettingsStore((s) => s.settings.theme.themeMode);
  const [effectiveTheme, setEffectiveTheme] = useState<'dark' | 'light'>('dark');

  useEffect(() => {
    if (themeMode === 'system') {
      const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
      setEffectiveTheme(mediaQuery.matches ? 'dark' : 'light');

      const handler = (e: MediaQueryListEvent) => {
        setEffectiveTheme(e.matches ? 'dark' : 'light');
      };
      mediaQuery.addEventListener('change', handler);
      return () => mediaQuery.removeEventListener('change', handler);
    } else {
      setEffectiveTheme(themeMode);
    }
  }, [themeMode]);

  return effectiveTheme;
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

  // Initialize terminal
  useEffect(() => {
    if (!terminalRef.current || xtermRef.current) return;

    const xterm = new XTerm({
      theme: getTerminalTheme(effectiveTheme),
      fontFamily: defaultTerminalSettings.fontFamily,
      fontSize: defaultTerminalSettings.fontSize,
      cursorBlink: defaultTerminalSettings.cursorBlink,
      cursorStyle: defaultTerminalSettings.cursorStyle,
      allowProposedApi: true,
      allowTransparency: false,
      scrollback: 10000,
    });

    const fitAddon = new FitAddon();
    const webLinksAddon = new WebLinksAddon();

    xterm.loadAddon(fitAddon);
    xterm.loadAddon(webLinksAddon);

    xterm.open(terminalRef.current);

    try {
      fitAddon.fit();
    } catch {
      // Element might not be visible yet
    }

    // Handle terminal input - send to SSH
    xterm.onData((data) => {
      writeToSession(session.id, data);
    });

    // Handle resize
    xterm.onResize(({ cols, rows }) => {
      resizeSession(session.id, cols, rows);
    });

    // Register callback for incoming data (binary data as Uint8Array)
    const dataCallback = (data: Uint8Array) => {
      if (xtermRef.current) {
        xtermRef.current.write(data);
      }
    };
    registerDataCallback(session.shellId, dataCallback);

    xtermRef.current = xterm;
    fitAddonRef.current = fitAddon;

    // Focus when ready
    setTimeout(() => {
      xterm.focus();
    }, 100);

    return () => {
      unregisterDataCallback(session.shellId);
      xterm.dispose();
      xtermRef.current = null;
      fitAddonRef.current = null;
    };
  }, [session.shellId, session.id, writeToSession, resizeSession, registerDataCallback, unregisterDataCallback, effectiveTheme]);

  // Update terminal theme when effective theme changes
  useEffect(() => {
    if (xtermRef.current) {
      xtermRef.current.options.theme = getTerminalTheme(effectiveTheme);
    }
  }, [effectiveTheme]);

  // Fit terminal when becoming active
  useEffect(() => {
    if (isActive && fitAddonRef.current) {
      try {
        fitAddonRef.current.fit();
      } catch {
        // Ignore fit errors
      }
    }
    // Focus when active
    if (isActive && xtermRef.current) {
      xtermRef.current.focus();
    }
  }, [isActive]);

  // Handle window/container resize
  useEffect(() => {
    if (!isActive) return;

    const observer = new ResizeObserver(() => {
      if (fitAddonRef.current) {
        try {
          fitAddonRef.current.fit();
        } catch {
          // Ignore fit errors
        }
      }
    });

    if (terminalRef.current) {
      observer.observe(terminalRef.current);
    }

    return () => observer.disconnect();
  }, [isActive]);

  return (
    <div
      className="h-full w-full bg-background"
      style={{ display: isActive ? 'block' : 'none' }}
      onClick={() => {
        if (xtermRef.current) {
          xtermRef.current.focus();
        }
      }}
    >
      <div ref={terminalRef} className="h-full w-full p-1" />
    </div>
  );
}
