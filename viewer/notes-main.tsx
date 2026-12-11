import { StrictMode, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';

import { NotePage } from './board/note-page';
import { parseBoardRoute } from './board/route';
import { applySystemScheme, useSystemScheme } from './board/use-system-scheme';
import { BOARD_APPS } from './catalog/catalog';
import { appSpecs, initializeSpecDocuments } from './catalog/spec-documents';
import type { BoardTheme } from '../types';
import { requestSpecs } from './shell-specs';

/*
 * An app's notes and references as one Spec Board page: what the
 * Screens board's scratchpad and references held, now a Page in the project
 * (`notes-<app>`, one section each, `#<id>` opens one).
 *
 * Built per app (pnpm scripts run screen-notes) with only the catalogs its
 * notes draw, so the drawings are live in the page. Links to a screen or a
 * spec line ask the shell to open its own page for it.
 */

const app = BOARD_APPS[0]!;
type Section = { id: string; title: string; kind: 'note' | 'reference'; note?: string };
const SECTIONS: Section[] = [
  ...(app.notes ?? []).map((n) => ({ id: n.id, title: n.title, kind: 'note' as const, note: n.note })),
  ...(app.references ?? []).map((r) => ({ id: r.id, title: r.title, kind: 'reference' as const, note: r.note })),
];
const FOCUSABLE = 'a[href], button:not([disabled])';

function useSection() {
  const read = () => {
    const id = decodeURIComponent(window.location.hash.replace(/^#/, ''));
    return SECTIONS.find((s) => s.id === id)?.id ?? SECTIONS[0]?.id ?? '';
  };
  const [id, setId] = useState(read);
  useEffect(() => {
    const on = () => setId(read());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  return id;
}

function useTheme(): BoardTheme {
  const query = typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  const [dark, setDark] = useState(() => !!query?.matches);
  useEffect(() => {
    if (!query) return;
    const on = () => setDark(query.matches);
    query.addEventListener('change', on);
    return () => query.removeEventListener('change', on);
  }, [query]);
  const want: BoardTheme = dark ? 'dark' : 'light';
  return app.themes.includes(want) ? want : app.defaultTheme;
}

// The board's own addresses (#/example/home/today, #/example/specs/16?req=B3)
// mean nothing in a page: the shell opens the screen or the spec line instead.
function useShellLinks() {
  useEffect(() => {
    if (window.parent === window) return;
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.('a[href^="#/"]');
      if (!a) return;
      e.preventDefault();
      const href = a.getAttribute('href') ?? '';
      const route = parseBoardRoute(href);
      if (route.area === 'specs') {
        const target = BOARD_APPS.find((x) => x.id === route.app) ?? app;
        const spec = appSpecs(target).find((x) => x.slug === route.screen);
        if (spec) window.parent.postMessage({ type: 'board-open', version: 1, kind: 'spec', path: spec.path, req: route.req }, '*');
        return;
      }
      window.parent.postMessage({ type: 'board-open', version: 1, kind: 'screen', hash: href }, '*');
    };
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, []);
}

// Phones: the section list is a drawer behind a menu button in a sticky bar
// that names the section; Escape, the backdrop, the close button or picking a
// section closes it, focus stays inside while it's open and returns after.
function useDrawer(section: string) {
  const [open, setOpen] = useState(false);
  const drawer = useRef<HTMLElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const was = useRef(false);
  useEffect(() => setOpen(false), [section]);
  useEffect(() => {
    if (open) {
      was.current = true;
      drawer.current?.querySelector<HTMLElement>(FOCUSABLE)?.focus();
    } else if (was.current) {
      was.current = false;
      button.current?.focus();
    }
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') return setOpen(false);
      if (e.key !== 'Tab' || !drawer.current) return;
      const items = [...drawer.current.querySelectorAll<HTMLElement>(FOCUSABLE)];
      const first = items[0];
      const last = items[items.length - 1];
      if (!first || !last) return;
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);
  return { open, setOpen, drawer, button };
}

function NotesPage() {
  useSystemScheme();
  useShellLinks();
  const section = useSection();
  const theme = useTheme();
  const { open, setOpen, drawer, button } = useDrawer(section);
  const current = SECTIONS.find((s) => s.id === section);
  const note = current?.kind === 'note' ? app.notes?.find((n) => n.id === section) : undefined;
  const Reference = current?.kind === 'reference' ? app.references?.find((r) => r.id === section)?.Page : undefined;
  const group = (kind: Section['kind'], label: string) => {
    const list = SECTIONS.filter((s) => s.kind === kind);
    if (!list.length) return null;
    return (
      <>
        <div className="px-3 pb-1 pt-3 font-sb-mono text-[9.5px] uppercase tracking-widest text-sb-ink-3">{label}</div>
        {list.map((s) => (
          <a
            key={s.id}
            href={`#${s.id}`}
            aria-current={s.id === section ? 'page' : undefined}
            onClick={() => setOpen(false)}
            className={
              s.id === section
                ? 'block border-r-2 border-sb-accent bg-sb-accent-t px-3 py-2 text-[13px] text-sb-accent-ink no-underline'
                : 'block px-3 py-2 text-[13px] text-sb-ink-2 no-underline hover:bg-sb-paper-2'
            }
          >
            {s.title}
            {s.note ? <span className="ml-2 font-sb-mono text-[10px] text-sb-ink-3">{s.note}</span> : null}
          </a>
        ))}
      </>
    );
  };
  return (
    <div className="nt-page flex h-dvh flex-col bg-sb-bg text-sb-ink" data-drawer={open ? 'open' : 'closed'}>
      <header className="nt-bar sticky top-0 z-20 flex items-center gap-3 border-b border-sb-line bg-sb-paper px-4 py-2">
        <button
          ref={button}
          type="button"
          className="nt-menu items-center justify-center rounded-md border border-sb-line bg-sb-paper"
          aria-label="Open sections"
          aria-expanded={open}
          aria-controls="nt-rail"
          onClick={() => setOpen(true)}
        >
          <span aria-hidden="true">☰</span>
        </button>
        <span className="min-w-0 flex-1 truncate text-sm font-semibold">
          <span className="nt-app text-sb-ink-3">{app.name} notes · </span>
          {current?.title ?? 'No notes'}
        </span>
      </header>
      <div className="flex min-h-0 flex-1">
        <nav ref={drawer} id="nt-rail" className="nt-rail w-[240px] shrink-0 overflow-y-auto border-r border-sb-line bg-sb-paper" aria-label="Sections">
          <button type="button" className="nt-close ml-auto mr-2 mt-2 rounded-md px-2 text-xl text-sb-ink-2" aria-label="Close sections" onClick={() => setOpen(false)}>
            ×
          </button>
          {group('note', 'Notes')}
          {group('reference', 'References')}
        </nav>
        <div className="nt-scrim" aria-hidden="true" onClick={() => setOpen(false)} />
        <main className="flex min-w-0 flex-1 flex-col">
          {note ? (
            <NotePage key={note.id} app={app} note={note} theme={theme} />
          ) : Reference ? (
            <div className="min-h-0 flex-1 overflow-y-auto">
              <Reference />
            </div>
          ) : (
            <p className="p-8 text-sb-ink-2">This app has no notes or references.</p>
          )}
        </main>
      </div>
    </div>
  );
}

// Dark before the first paint on a dark system (the board renders later).
applySystemScheme();

const root = document.getElementById('root');
if (root) {
  void requestSpecs().then((shell) => {
    if (shell) initializeSpecDocuments(shell.documents);
    createRoot(root).render(
      <StrictMode>
        <NotesPage />
      </StrictMode>,
    );
  });
}
