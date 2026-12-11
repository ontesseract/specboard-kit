import { useEffect, useRef, useState } from 'react';

import type { AppCatalog, Area, BoardSize, BoardTheme } from '../../types';
import { Thumbnail } from './thumbnail';

export function Strip({
  app,
  area,
  activeScreen,
  size,
  theme,
  onSelect,
}: {
  app: AppCatalog;
  area: Area;
  activeScreen: string;
  size: BoardSize;
  theme: BoardTheme;
  onSelect: (screenId: string) => void;
}) {
  // Same reason as the rail: a keyboard walk has to drag the strip along with
  // it, and `inline: 'nearest'` scrolls the strip without moving the page.
  const activeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [activeScreen, area.id]);

  // The edges fade where there's more to scroll (design/10 B8): the strip used
  // to clip its last label with nothing to say it went on.
  const boxRef = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState({ left: false, right: false });
  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const measure = () => setMore({ left: box.scrollLeft > 4, right: box.scrollLeft + box.clientWidth < box.scrollWidth - 4 });
    measure();
    box.addEventListener('scroll', measure, { passive: true });
    const observer = new ResizeObserver(measure);
    observer.observe(box);
    return () => {
      box.removeEventListener('scroll', measure);
      observer.disconnect();
    };
  }, [area.id, size]);

  return (
    <div
      ref={boxRef}
      className="bd-strip flex shrink-0 gap-4 overflow-x-auto border-b border-sb-line bg-sb-surface px-4 py-3"
      data-more-left={more.left ? 'true' : undefined}
      data-more-right={more.right ? 'true' : undefined}
      role="tablist"
      aria-label={`${area.title} screens · ← →`}
      title="Screens · ← →"
    >
      {area.screens.map((screen) => {
        const on = screen.id === activeScreen;
        // Amber marks a screen with something open on it: a proposal against a
        // built screen, or a whole screen drawn as a proposal.
        const hasProposal =
          (screen.proposals?.length ?? 0) > 0 || screen.status === 'proposed';
        return (
          <button
            key={screen.id}
            ref={on ? activeRef : undefined}
            type="button"
            role="tab"
            aria-selected={on}
            onClick={() => onSelect(screen.id)}
            className="flex shrink-0 flex-col items-center gap-2 rounded-lg p-1 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-sb-accent"
          >
            <div
              className={
                on
                  ? 'rounded-lg ring-2 ring-sb-accent ring-offset-2 ring-offset-sb-surface'
                  : 'rounded-lg ring-1 ring-sb-line'
              }
            >
              <Thumbnail app={app} screen={screen} size={size} theme={theme} />
            </div>
            <span
              className={`line-clamp-2 w-full max-w-[200px] text-center text-[11px] leading-4 ${on ? 'font-semibold text-sb-ink' : 'text-sb-ink-2'}`}
            >
              {hasProposal ? (
                <span className="mr-1 inline-block size-1.5 rounded-full bg-sb-mark align-middle" aria-label="has a proposal" />
              ) : null}
              {screen.title}
            </span>
          </button>
        );
      })}
    </div>
  );
}
