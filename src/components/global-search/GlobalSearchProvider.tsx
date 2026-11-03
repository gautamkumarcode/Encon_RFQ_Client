// ---------------------------------------------------------------------------
// Global Search wiring: one controller instance shared by the Navbar trigger
// and the palette, plus the document-level hotkeys (Ctrl/⌘+K, "/").
// Mounted once in the DashboardShell.
// ---------------------------------------------------------------------------
'use client';

import React, { createContext, useContext, useEffect, useMemo } from 'react';
import { useGlobalSearchController, type GlobalSearchController } from './useGlobalSearch';

const GlobalSearchContext = createContext<GlobalSearchController | null>(null);

export function GlobalSearchProvider({ children }: { children: React.ReactNode }) {
  const controller = useGlobalSearchController();
  const { open, openPalette, close } = controller;

  // Global hotkeys: Ctrl/⌘+K toggles, "/" opens (unless typing in a field).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing = !!target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        open ? close() : openPalette();
      } else if (e.key === '/' && !typing && !open) {
        e.preventDefault();
        openPalette();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, openPalette, close]);

  const value = useMemo(() => controller, [controller]);
  return <GlobalSearchContext.Provider value={value}>{children}</GlobalSearchContext.Provider>;
}

export function useGlobalSearch(): GlobalSearchController {
  const ctx = useContext(GlobalSearchContext);
  if (!ctx) throw new Error('useGlobalSearch must be used within GlobalSearchProvider');
  return ctx;
}
