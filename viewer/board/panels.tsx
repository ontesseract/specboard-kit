import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';

import { usePhoneNav } from './phone-nav';

// Blueprint (design/10 B8): `\` folds the rail to its icons and the record
// panel away, and `?` opens the shortcut list. Kept per viewer where the frame
// may keep anything (its storage can be off-limits in the sandbox, so every
// read and write is guarded); below 1280 px both start folded, which leaves
// the device room (design/10 Q1).
const KEY = 'sb.board.panels';
const NARROW = 1280;

type Panels = {
  collapsed: boolean;
  toggle: () => void;
  shortcuts: boolean;
  setShortcuts: (open: boolean) => void;
};

const Context = createContext<Panels>({ collapsed: false, toggle: () => {}, shortcuts: false, setShortcuts: () => {} });

function initial(): boolean {
  try {
    const saved = window.localStorage.getItem(KEY);
    if (saved === 'folded') return true;
    if (saved === 'open') return false;
  } catch {
    /* storage is off in this frame */
  }
  return typeof window !== 'undefined' && window.innerWidth < NARROW;
}

export function PanelsProvider({ children }: { children: ReactNode }) {
  const [collapsed, setCollapsed] = useState(initial);
  const [shortcuts, setShortcuts] = useState(false);
  // A phone drawer makes the toolbar inert, so `?` waits until it closes.
  const phone = usePhoneNav();
  const drawerOpen = useRef(false);
  drawerOpen.current = Boolean(phone?.open);

  const toggle = useCallback(() => {
    setCollapsed((was) => {
      const next = !was;
      try {
        window.localStorage.setItem(KEY, next ? 'folded' : 'open');
      } catch {
        /* storage is off in this frame */
      }
      return next;
    });
  }, []);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target?.isContentEditable || (target && /^(input|textarea|select)$/i.test(target.tagName))) return;
      if (event.key === '\\') {
        event.preventDefault();
        toggle();
      } else if (event.key === '?') {
        if (drawerOpen.current) return;
        event.preventDefault();
        setShortcuts((open) => !open);
      } else if (event.key === 'Escape') {
        setShortcuts(false);
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [toggle]);

  return <Context.Provider value={{ collapsed, toggle, shortcuts, setShortcuts }}>{children}</Context.Provider>;
}

export const usePanels = () => useContext(Context);
