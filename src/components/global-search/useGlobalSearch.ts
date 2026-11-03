// ---------------------------------------------------------------------------
// Global Search controller: term → debounced fan-out over the visible
// sections → grouped + flat results with keyboard navigation. The palette UI
// and the Navbar trigger only ever talk to this hook (via the context).
// ---------------------------------------------------------------------------
'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '../../context/AuthContext';
import { SEARCH_SECTIONS } from './sections';
import type { SearchHit, SectionState } from './types';
import type { NavAccess } from '../../config/navigation';

const DEBOUNCE_MS = 250;

export interface FlatResult {
  hit: SearchHit;
  sectionId: string;
}

export function useGlobalSearchController() {
  const { user, hasPermission } = useAuth();
  const router = useRouter();

  const [open, setOpen] = useState(false);
  const [term, setTerm] = useState('');
  const [debounced, setDebounced] = useState('');
  const [states, setStates] = useState<Record<string, SectionState>>({});
  const [activeIndex, setActiveIndex] = useState(0);

  // Race guard: only the newest run may write results.
  const runId = useRef(0);

  const access: NavAccess = useMemo(
    () => ({ userRole: String(user?.role ?? ''), hasPermission }),
    [user?.role, hasPermission],
  );

  const sections = useMemo(() => SEARCH_SECTIONS.filter((s) => s.visible(access)), [access]);

  // --- debounce the typed term ----------------------------------------------
  useEffect(() => {
    const t = setTimeout(() => setDebounced(term), DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [term]);

  // --- fan out over the visible sections ------------------------------------
  useEffect(() => {
    const query = debounced.trim();
    const id = ++runId.current;

    if (!open || !query) {
      setStates({});
      return;
    }

    // Optimistic shape: mark sections that will run as loading.
    const running = sections.filter((s) => query.length >= s.minChars);
    setStates((prev) => {
      const next: Record<string, SectionState> = {};
      for (const s of sections) {
        next[s.id] = prev[s.id] && prev[s.id].hits.length && query.length >= s.minChars
          ? { ...prev[s.id], loading: running.includes(s) }
          : { loading: running.includes(s), hits: [], settled: !running.includes(s) };
      }
      return next;
    });

    for (const s of running) {
      s.search(query, access)
        .then((hits) => {
          if (runId.current === id) setStates((p) => ({ ...p, [s.id]: { loading: false, hits, settled: true } }));
        })
        .catch(() => {
          // A section that fails simply shows nothing — never break the palette.
          if (runId.current === id) setStates((p) => ({ ...p, [s.id]: { loading: false, hits: [], settled: true } }));
        });
    }
  }, [debounced, open, sections, access]);

  // --- flat list in section order (keyboard navigation) ----------------------
  const flat: FlatResult[] = useMemo(
    () => sections.flatMap((s) => (states[s.id]?.hits ?? []).map((hit) => ({ hit, sectionId: s.id }))),
    [sections, states],
  );

  useEffect(() => {
    setActiveIndex((i) => Math.min(i, Math.max(0, flat.length - 1)));
  }, [flat.length]);

  // --- actions ---------------------------------------------------------------
  const openPalette = useCallback(() => {
    setOpen(true);
    setActiveIndex(0);
  }, []);

  const close = useCallback(() => {
    setOpen(false);
    setTerm('');
    setDebounced('');
    setStates({});
  }, []);

  const go = useCallback(
    (href: string) => {
      close();
      router.push(href);
    },
    [close, router],
  );

  // keep the latest flat list reachable from the stable move() callback
  const flatRef = useRef<FlatResult[]>([]);
  flatRef.current = flat;

  const move = useCallback((delta: number) => {
    setActiveIndex((i) => {
      const n = flatRef.current.length;
      if (!n) return 0;
      return (i + delta + n) % n; // wrap around, like every good palette
    });
  }, []);

  const selectActive = useCallback(() => {
    const sel = flatRef.current[activeIndex];
    if (sel) go(sel.hit.href);
  }, [activeIndex, go]);

  const onInputKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLInputElement>) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        move(1);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        move(-1);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        selectActive();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        close();
      }
    },
    [move, selectActive, close],
  );

  const anyLoading = sections.some((s) => states[s.id]?.loading);
  const totalHits = flat.length;

  return {
    open,
    term,
    setTerm,
    states,
    sections,
    flat,
    activeIndex,
    setActiveIndex,
    anyLoading,
    totalHits,
    openPalette,
    close,
    go,
    onInputKeyDown,
  };
}

export type GlobalSearchController = ReturnType<typeof useGlobalSearchController>;
