import { useRef, useEffect, useCallback } from 'react';
import { Terminal as XTerm } from '@xterm/xterm';
import { FitAddon } from '@xterm/addon-fit';
import { WebLinksAddon } from '@xterm/addon-web-links';
import '@xterm/xterm/css/xterm.css';
import { useTerminalStore } from '@/stores/terminal-store';
import { terminalTheme, defaultTerminalSettings } from '@/types/terminal';
import type { TerminalSession } from '@/types/terminal';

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

  useEffect(() => {
    if (!terminalRef.current || xtermRef.current) return;

    const xterm = new XTerm({
      theme: terminalTheme,
      fontFamily: defaultTerminalSettings.fontFamily,
      fontSize: defaultTerminalSettings.fontSize,
      cursorBlink: defaultTerminalSettings.cursorBlink,
      cursorStyle: defaultTerminalSettings.cursorStyle,
      allowProposedApi: true,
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

    // Handle terminal input
    xterm.onData((data) => {
      writeToSession(session.id, data);
    });

    // Handle resize
    xterm.onResize(({ cols, rows }) => {
      resizeSession(session.id, cols, rows);
    });

    // Register callback for incoming data
    const dataCallback = (data: string) => {
      xterm.write(data);
    };
    registerDataCallback(session.shellId, dataCallback);

    xtermRef.current = xterm;
    fitAddonRef.current = fitAddon;

    return () => {
      unregisterDataCallback(session.shellId);
      xterm.dispose();
      xtermRef.current = null;
      fitAddonRef.current = null;
    };
  }, [session.shellId]); // Only re-create when shellId changes

  // Fit terminal when becoming active
  useEffect(() => {
    if (isActive && fitAddonRef.current) {
      try {
        fitAddonRef.current.fit();
      } catch {
        // Ignore fit errors
      }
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
      className="h-full w-full bg-[#1E1E1E]"
      style={{ display: isActive ? 'block' : 'none' }}
    >
      <div ref={terminalRef} className="h-full w-full" />
    </div>
  );
}
