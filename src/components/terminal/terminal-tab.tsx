import { useRef, useEffect } from 'react';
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
      // Enable features for programs like btop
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
        // xterm.js can write Uint8Array directly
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
  }, [session.shellId, session.id, writeToSession, resizeSession, registerDataCallback, unregisterDataCallback]);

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
      className="h-full w-full bg-[#1E1E1E]"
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
