import { useCallback, useEffect, useRef, useState } from 'react';
import { produce, type Draft } from 'immer';
import type { Design } from './types';
import { TEMPLATES } from './templates';

const KEY = 'atlas-architect:design:v1';
const HISTORY_LIMIT = 150;
const COALESCE_MS = 600;

function load(): Design {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const d = JSON.parse(raw) as Design;
      if (d && d.version === 1) return d;
    }
  } catch {
    /* ignore */
  }
  return TEMPLATES.find((t) => t.id === 'multi-region')!.build();
}

interface State {
  design: Design;
  past: Design[];
  future: Design[];
}

export function useDesignStore() {
  const [state, setState] = useState<State>(() => ({ design: load(), past: [], future: [] }));
  const lastPush = useRef(0);

  useEffect(() => {
    const t = setTimeout(() => {
      try {
        localStorage.setItem(KEY, JSON.stringify(state.design));
      } catch {
        /* ignore */
      }
    }, 300);
    return () => clearTimeout(t);
  }, [state.design]);

  const update = useCallback((recipe: (d: Draft<Design>) => void) => {
    setState((s) => {
      const next = produce(s.design, recipe);
      if (next === s.design) return s;
      const now = Date.now();
      const coalesce = now - lastPush.current < COALESCE_MS;
      lastPush.current = now;
      return {
        design: next,
        past: coalesce ? s.past : [...s.past.slice(-HISTORY_LIMIT), s.design],
        future: [],
      };
    });
  }, []);

  const replace = useCallback((d: Design) => {
    lastPush.current = 0;
    setState((s) => ({ design: d, past: [...s.past.slice(-HISTORY_LIMIT), s.design], future: [] }));
  }, []);

  const undo = useCallback(() => {
    lastPush.current = 0;
    setState((s) => (s.past.length ? { design: s.past[s.past.length - 1], past: s.past.slice(0, -1), future: [s.design, ...s.future] } : s));
  }, []);

  const redo = useCallback(() => {
    lastPush.current = 0;
    setState((s) => (s.future.length ? { design: s.future[0], past: [...s.past, s.design], future: s.future.slice(1) } : s));
  }, []);

  return { design: state.design, update, replace, undo, redo, canUndo: state.past.length > 0, canRedo: state.future.length > 0 };
}

export type Update = ReturnType<typeof useDesignStore>['update'];
