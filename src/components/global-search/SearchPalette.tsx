// ---------------------------------------------------------------------------
// Global Search palette — pure view over the controller hook. Keyboard first
// (↑↓ navigate, ⏎ open, esc close), mouse friendly (hover selects, click
// goes). Styling follows the house rules: rounded-xl container, rounded-md
// rows, top-aligned dialog, slate/obsidian palette.
// ---------------------------------------------------------------------------
'use client';

import React, { useEffect, useRef } from 'react';
import { Loader2, Search, X } from 'lucide-react';
import { useGlobalSearch } from './GlobalSearchProvider';
import type { SearchHit } from './types';

// Bold the matched substring so results explain themselves.
function Mark({ text, term }: { text: string; term: string }) {
  const q = term.trim().toLowerCase();
  if (!q) return <>{text}</>;
  const i = text.toLowerCase().indexOf(q);
  if (i < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, i)}
      <span className="font-bold text-white">{text.slice(i, i + q.length)}</span>
      {text.slice(i + q.length)}
    </>
  );
}

function Kbd({ children }: { children: React.ReactNode }) {
  return (
    <kbd className="rounded border border-slate-700 bg-slate-800/80 px-1.5 py-0.5 font-mono text-[9px] font-semibold text-slate-400">
      {children}
    </kbd>
  );
}

export default function SearchPalette() {
  const { open, term, setTerm, states, sections, flat, activeIndex, setActiveIndex, anyLoading, totalHits, close, go, onInputKeyDown } =
    useGlobalSearch();

  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  // Focus + reset scroll every time the palette opens.
  useEffect(() => {
    if (open) {
      inputRef.current?.focus();
      if (listRef.current) listRef.current.scrollTop = 0;
    }
  }, [open]);

  // Keep the keyboard-selected row in view.
  useEffect(() => {
    const el = listRef.current?.querySelector<HTMLElement>(`[data-idx="${activeIndex}"]`);
    el?.scrollIntoView({ block: 'nearest' });
  }, [activeIndex]);

  if (!open) return null;

  let flatCursor = -1; // mirrors the hook's flat order while rendering groups

  const renderHit = (hit: SearchHit, index: number, selected: boolean) => {
    const Icon = hit.icon;
    return (
      <button
        key={hit.key}
        data-idx={index}
        onMouseEnter={() => setActiveIndex(index)}
        onClick={() => go(hit.href)}
        className={`flex w-full items-center gap-3 rounded-md px-3 py-2 text-left transition-colors ${
          selected ? 'bg-slate-800 ring-1 ring-thermal-500/40' : 'hover:bg-slate-800/50'
        }`}
      >
        <Icon className={`h-4 w-4 shrink-0 ${selected ? 'text-thermal-500' : 'text-slate-500'}`} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-xs font-semibold text-slate-100">
            <Mark text={hit.title} term={term} />
          </span>
          {hit.subtitle && <span className="block truncate text-[11px] text-slate-500">{hit.subtitle}</span>}
        </span>
        {hit.badge && (
          <span className="shrink-0 rounded bg-slate-800 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-slate-500">
            {hit.badge}
          </span>
        )}
      </button>
    );
  };

  const showEmpty = term.trim() && !anyLoading && totalHits === 0;

  return (
    <div className="fixed inset-0 z-[60] flex items-start justify-center bg-black/60 p-4 pt-[12vh]" onClick={close}>
      <div
        className="flex max-h-[70vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-slate-700 bg-slate-900 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Global search"
      >
        {/* Search input */}
        <div className="flex items-center gap-3 border-b border-slate-800 px-4">
          <Search className="h-4 w-4 shrink-0 text-slate-500" />
          <input
            ref={inputRef}
            type="text"
            value={term}
            onChange={(e) => setTerm(e.target.value)}
            onKeyDown={onInputKeyDown}
            placeholder="Search pages, RFQs, orders, clients…"
            className="h-12 w-full bg-transparent text-sm text-slate-100 placeholder-slate-500 focus:outline-none"
          />
          {anyLoading && <Loader2 className="h-4 w-4 shrink-0 animate-spin text-thermal-500" />}
          <button onClick={close} className="rounded-md p-1.5 text-slate-500 hover:bg-slate-800 hover:text-slate-200" aria-label="Close search">
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Grouped results */}
        <div ref={listRef} className="flex-1 space-y-1 overflow-y-auto p-2">
          {!term.trim() && (
            <p className="px-3 py-6 text-center text-xs text-slate-500">
              Type to search across the whole workspace — results open right here.
            </p>
          )}

          {sections.map((section) => {
            const st = states[section.id];
            const hits = st?.hits ?? [];
            const eligible = term.trim().length >= section.minChars;
            if (!st?.loading && (!eligible || hits.length === 0)) return null; // hide idle empty groups
            const header = section.label;
            return (
              <div key={section.id}>
                <div className="flex items-center justify-between px-3 pb-1 pt-2">
                  <span className="text-[10px] font-bold uppercase tracking-widest text-slate-500">{header}</span>
                  {st?.loading && <Loader2 className="h-3 w-3 animate-spin text-slate-600" />}
                </div>
                {hits.map((hit) => renderHit(hit, ++flatCursor, flatCursor === activeIndex))}
              </div>
            );
          })}

          {showEmpty && (
            <p className="px-3 py-6 text-center text-xs text-slate-500">
              No matches for <span className="font-semibold text-slate-300">“{term.trim()}”</span>
            </p>
          )}
        </div>

        {/* Footer hints */}
        <div className="flex items-center gap-3 border-t border-slate-800 px-4 py-2.5 text-[10px] text-slate-500">
          <span className="flex items-center gap-1">
            <Kbd>↑</Kbd>
            <Kbd>↓</Kbd> navigate
          </span>
          <span className="flex items-center gap-1">
            <Kbd>⏎</Kbd> open
          </span>
          <span className="flex items-center gap-1">
            <Kbd>esc</Kbd> close
          </span>
          <span className="ml-auto flex items-center gap-1">
            <Kbd>Ctrl</Kbd>
            <Kbd>K</Kbd> anytime
          </span>
        </div>
      </div>
    </div>
  );
}
