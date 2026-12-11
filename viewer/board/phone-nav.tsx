import { createContext, useContext, useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';

// The desktop layout shows the rail, filmstrip, stage
// and record panel side by side. Below 760px the stage takes the column
// (styles.css, `.bd-*`), and the two side panes become drawers: the area rail
// slides in from the left behind the menu button, and the record or spec
// panel from the right behind Details. Escape, the backdrop, the close button
// or moving to another screen closes either; focus stays inside while one is
// open and goes back to the button that opened it.
export const PHONE_QUERY = '(max-width: 760px)';

type Drawer = 'areas' | 'details';

type PhoneNav = {
  open: Drawer | null;
  setOpen: (open: Drawer | null) => void;
  railRef: RefObject<HTMLElement | null>;
  buttonRef: RefObject<HTMLButtonElement | null>;
  detailsButtonRef: RefObject<HTMLButtonElement | null>;
  /** The record or spec panel on show, registered by the panel itself. */
  panel: HTMLElement | null;
  setPanel: (el: HTMLElement | null) => void;
};

const Context = createContext<PhoneNav | null>(null);
const FOCUSABLE = 'a[href], button:not([disabled]), select, [tabindex]:not([tabindex="-1"])';

export function PhoneNavProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState<Drawer | null>(null);
  const [panel, setPanel] = useState<HTMLElement | null>(null);
  const railRef = useRef<HTMLElement | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const detailsButtonRef = useRef<HTMLButtonElement | null>(null);
  const wasOpen = useRef<Drawer | null>(null);

  // Moving to another screen closes either drawer. A change to the view's
  // options alone (`?callout=`, `?req=`, picked inside Details) keeps Details
  // open on what was picked.
  useEffect(() => {
    const screen = (hash: string) => hash.split('?')[0];
    let last = screen(window.location.hash);
    const onHash = () => {
      const now = screen(window.location.hash);
      const moved = now !== last;
      last = now;
      setOpen((open) => (open === 'details' && !moved ? open : null));
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  // Widening past the phone breakpoint puts both panes back in the page, so
  // neither drawer (nor its focus trap) may stay open.
  useEffect(() => {
    const query = window.matchMedia(PHONE_QUERY);
    const onChange = () => {
      if (!query.matches) setOpen(null);
    };
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);

  // A panel that goes away (a page with none) takes its drawer with it.
  useEffect(() => {
    if (!panel && open === 'details') setOpen(null);
  }, [panel, open]);

  useEffect(() => {
    const drawer = open === 'areas' ? railRef.current : open === 'details' ? panel : null;
    if (open) {
      wasOpen.current = open;
      drawer?.querySelector<HTMLElement>(FOCUSABLE)?.focus();
    } else if (wasOpen.current) {
      (wasOpen.current === 'areas' ? buttonRef : detailsButtonRef).current?.focus();
      wasOpen.current = null;
    }
    if (!open || !drawer) return;
    // A modal while open: everything outside the drawer is inert, so a screen
    // reader's swipe and a tap behind the backdrop reach only the drawer.
    const viewer = drawer.closest('.bd-viewer');
    const inert: HTMLElement[] = [];
    for (let node: HTMLElement | null = drawer; node && node !== viewer; node = node.parentElement) {
      for (const sibling of node.parentElement?.children ?? []) {
        if (sibling !== node && sibling instanceof HTMLElement && !sibling.inert && !sibling.classList.contains('bd-scrim')) {
          sibling.inert = true;
          inert.push(sibling);
        }
      }
    }
    drawer.setAttribute('role', 'dialog');
    drawer.setAttribute('aria-modal', 'true');
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(null);
        return;
      }
      if (e.key !== 'Tab') return;
      const items = [...drawer.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.offsetParent !== null);
      if (!items.length) return;
      const first = items[0];
      const last = items[items.length - 1];
      if (!drawer.contains(document.activeElement)) {
        e.preventDefault();
        first.focus();
      } else if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      for (const el of inert) el.inert = false;
      drawer.removeAttribute('role');
      drawer.removeAttribute('aria-modal');
    };
  }, [open, panel]);

  return (
    <Context.Provider value={{ open, setOpen, railRef, buttonRef, detailsButtonRef, panel, setPanel }}>
      <div className="bd-viewer h-full" data-phone-nav={open ?? 'closed'}>
        {children}
        <div className="bd-scrim" aria-hidden="true" onClick={() => setOpen(null)} />
      </div>
    </Context.Provider>
  );
}

export function usePhoneNav() {
  return useContext(Context);
}

/** The toolbar's menu button; shown on phones only. */
export function PhoneMenuButton() {
  const nav = usePhoneNav();
  if (!nav) return null;
  return (
    <button
      ref={nav.buttonRef}
      type="button"
      className="bd-menu items-center justify-center rounded-md border border-sb-line bg-sb-paper"
      aria-label="Open areas"
      aria-expanded={nav.open === 'areas'}
      aria-controls="bd-rail"
      onClick={() => nav.setOpen('areas')}
    >
      <span className="bd-menu-bars" aria-hidden="true">
        <i />
        <i />
        <i />
      </span>
    </button>
  );
}

/** The drawer's close button, first in the rail; shown on phones only. */
export function PhoneCloseButton({ label = 'Close areas' }: { label?: string }) {
  const nav = usePhoneNav();
  if (!nav) return null;
  return (
    <button type="button" className="bd-close rounded-md text-sb-ink-2" aria-label={label} onClick={() => nav.setOpen(null)}>
      ×
    </button>
  );
}

/**
 * The toolbar's Details button, which opens the record or spec panel; shown on
 * phones only, and only while there is a panel to open.
 */
export function PhoneDetailsButton() {
  const nav = usePhoneNav();
  if (!nav?.panel) return null;
  return (
    <button
      ref={nav.detailsButtonRef}
      type="button"
      className="bd-details items-center rounded-md border border-sb-line-strong bg-sb-surface px-2.5 text-xs font-medium text-sb-ink"
      aria-expanded={nav.open === 'details'}
      aria-controls={nav.panel.id || undefined}
      onClick={() => nav.setOpen('details')}
    >
      Details
    </button>
  );
}

/**
 * Registers a side panel as the Details drawer, and opens it when `reveal`
 * changes within the same `scope` on a phone (a requirement picked on a spec
 * page shows what is drawn against it).
 */
export function usePhonePanel(reveal?: string, scope?: string) {
  const nav = usePhoneNav();
  const setPanel = nav?.setPanel;
  const setOpen = nav?.setOpen;
  // Only a new pick within the same scope (one spec) reveals: arriving at
  // another spec that already names a requirement is a move, which closes.
  const last = useRef({ reveal, scope });
  useEffect(() => {
    const was = last.current;
    last.current = { reveal, scope };
    if (reveal && reveal !== was.reveal && scope === was.scope && window.matchMedia(PHONE_QUERY).matches) setOpen?.('details');
  }, [reveal, scope, setOpen]);
  return setPanel;
}
