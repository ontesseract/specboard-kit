import { useEffect, useRef } from 'react';

import type { DocumentArea } from './document-areas';

/**
 * The strip's counterpart for a document area: a second sidebar.
 *
 * The strip renders each screen as a device frame, which is the right thing
 * for a drawing and meaningless for a contract — a spec has no size, and a
 * thumbnail of one is a grey rectangle. A horizontal row of names was the
 * first answer, and it was the wrong shape: eleven specs with their titles do
 * not fit across the top, and the one you are reading scrolled out of view.
 * A column beside the rail holds them all, reads top to bottom like the rail
 * does, and leaves the page its full width.
 */
export function DocumentList({
  area,
  activeEntry,
  onSelect,
}: {
  area: DocumentArea;
  activeEntry: string;
  onSelect: (entryId: string) => void;
}) {
  const activeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: 'nearest' });
  }, [activeEntry, area.id]);

  return (
    <nav
      className="bd-doclist flex w-[232px] shrink-0 flex-col overflow-y-auto border-r border-sb-line bg-sb-surface py-2"
      aria-label={`${area.title} · ← →`}
      title={`${area.title} · ← →`}
    >
      <div className="px-4 pb-1 pt-3 text-[11px] font-semibold text-sb-ink-3">
        {area.title}
      </div>
      {area.entries.map((entry) => {
        const on = entry.id === activeEntry;
        const [handle, ...rest] = entry.title.split(' · ');
        const title = rest.join(' · ');
        return (
          <button
            key={entry.id}
            ref={on ? activeRef : undefined}
            type="button"
            aria-current={on ? 'true' : undefined}
            onClick={() => onSelect(entry.id)}
            className={
              on
                ? 'flex w-full flex-col gap-0.5 border-l-2 border-sb-accent bg-sb-accent-soft px-3 py-2 text-left'
                : 'flex w-full flex-col gap-0.5 border-l-2 border-transparent px-3 py-2 text-left hover:bg-sb-surface-2'
            }
          >
            <span className="flex items-center gap-1.5">
              {entry.marked ? (
                <span className="size-1.5 shrink-0 rounded-full bg-sb-mark" />
              ) : null}
              <span
                // A handle (example/14) is matched and copied, so it's mono;
                // a note's own name isn't.
                className={`${handle.includes('/') ? 'font-sb-mono' : ''} text-[11px] ${on ? 'text-sb-accent-ink' : 'text-sb-ink-3'}`}
              >
                {handle}
              </span>
              {entry.note ? (
                <span className="ml-auto shrink-0 text-[11px] tabular-nums text-sb-ink-3">
                  {entry.note}
                </span>
              ) : null}
            </span>
            <span
              className={
                on
                  ? 'text-[13px] leading-snug text-sb-ink'
                  : 'text-[13px] leading-snug text-sb-ink-2'
              }
            >
              {title || handle}
            </span>
          </button>
        );
      })}
    </nav>
  );
}
