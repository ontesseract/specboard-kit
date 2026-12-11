import { Keyboard } from 'lucide-react';
import { useEffect, useRef } from 'react';

import { usePanels } from './panels';

/**
 * Every control has a key, so the whole board can be driven without the
 * pointer. Paired keys step and stop at the ends; a single key cycles. The
 * list lives behind `?` (design/10 B8) rather than under every record.
 */
const KEYS: { keys: string; label: string }[] = [
  { keys: '← →', label: 'Screens' },
  { keys: '↑ ↓', label: 'Areas' },
  { keys: '[ ]', label: 'Apps' },
  { keys: ', .', label: 'Sizes' },
  { keys: 't', label: 'Theme' },
  { keys: 's', label: 'State' },
  { keys: 'c', label: 'Mock or capture' },
  { keys: '\\', label: 'Fold the panels' },
  { keys: '?', label: 'This list' },
];

export function ShortcutsButton() {
  const { shortcuts, setShortcuts } = usePanels();
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  // A press outside closes it, and focus goes back to the button it came from.
  useEffect(() => {
    if (!shortcuts) return;
    const onDown = (event: PointerEvent) => {
      if (box.current && !box.current.contains(event.target as Node) && !button.current?.contains(event.target as Node)) setShortcuts(false);
    };
    window.addEventListener('pointerdown', onDown);
    return () => window.removeEventListener('pointerdown', onDown);
  }, [shortcuts, setShortcuts]);
  // Opening moves focus into the list, whichever way it opened (the button or
  // `?`); closing hands it back to where it was.
  const opener = useRef<HTMLElement | null>(null);
  const wasOpen = useRef(false);
  useEffect(() => {
    if (shortcuts && !wasOpen.current) {
      opener.current = (document.activeElement as HTMLElement | null) ?? button.current;
      box.current?.focus({ preventScroll: true });
    } else if (!shortcuts && wasOpen.current) {
      (opener.current && document.contains(opener.current) ? opener.current : button.current)?.focus({ preventScroll: true });
    }
    wasOpen.current = shortcuts;
  }, [shortcuts]);

  return (
    <div className="relative">
      <button
        ref={button}
        type="button"
        aria-expanded={shortcuts}
        aria-controls="bd-shortcuts"
        onClick={() => setShortcuts(!shortcuts)}
        className="inline-flex size-7 items-center justify-center rounded-md text-sb-ink-2 hover:bg-sb-surface-2 hover:text-sb-ink"
        title="Keyboard shortcuts · ?"
        aria-label="Keyboard shortcuts"
      >
        <Keyboard size={16} strokeWidth={1.75} aria-hidden="true" />
      </button>
      {shortcuts ? (
        <div
          ref={box}
          id="bd-shortcuts"
          role="dialog"
          tabIndex={-1}
          aria-label="Keyboard shortcuts"
          className="sb-pop sb-float absolute right-0 top-9 z-40 w-60 rounded-lg bg-sb-surface p-3"
        >
          <div className="mb-2 text-xs font-semibold text-sb-ink">Keyboard shortcuts</div>
          <dl className="grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-1.5 text-xs text-sb-ink-2">
            {KEYS.map((entry) => (
              <div key={entry.keys} className="contents">
                <dt>
                  <kbd className="sb-kbd">{entry.keys}</kbd>
                </dt>
                <dd>{entry.label}</dd>
              </div>
            ))}
          </dl>
        </div>
      ) : null}
    </div>
  );
}
