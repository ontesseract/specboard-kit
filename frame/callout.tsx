import type { ReactNode } from 'react';

import { useDrawing, useIsGround } from './drawing-context';
import { cn } from './rn';

/**
 * A named region of a drawing.
 *
 * Wraps what it marks without altering its layout, the way `<Change>` does —
 * the drawing has to look the same with the overlay off, or the board is
 * showing a screen the app will not have.
 *
 * The number comes from the record's `callouts` order rather than a prop, so
 * the badge in the frame and the legend in the panel cannot disagree. A region
 * the record does not declare renders its children and nothing else: the test
 * fails on the mismatch, and the board does not paint a badge it cannot
 * explain.
 */
export function Callout({
  id,
  className,
  children,
}: {
  id: string;
  className?: string;
  children: ReactNode;
}) {
  const {
    callouts,
    calloutOrder,
    calloutLabels,
    calloutInteractive,
    activeCallout,
    onCallout,
  } = useDrawing();
  const ground = useIsGround();
  // The screen under a sheet is context, not the record on the stage: its
  // regions are neither numbered nor counted, so a sheet over Settings does
  // not answer for Settings' seven.
  if (ground) {
    return <div className={cn('rn-view', className)}>{children}</div>;
  }
  const index = calloutOrder.indexOf(id);
  const number = index >= 0 ? index + 1 : undefined;
  // A declared region is a region whatever the overlay is doing: the frame
  // behaves by default, and the toggle only decides whether the badges and
  // outlines are drawn over the top.
  const shown = number !== undefined;

  if (!shown) {
    return (
      <div
        className={cn('rn-view', className)}
        // A region the record does not declare is a typo, not a feature: it
        // gets no badge and no number, and the catalog test reads this
        // attribute to say which drawing placed it. Without it the mistake is
        // invisible — an undeclared region simply renders plain.
        // A region the record does not declare is a typo whether or not the
        // overlay is on, so it marks itself either way.
        data-callout-undeclared={number === undefined ? id : undefined}
      >
        {children}
      </div>
    );
  }

  const active = activeCallout === id;
  // `walk` drops the badges: it is for handing someone a frame and letting
  // them try it, and a numbered overlay is the opposite of that.
  const marked = callouts === 'on';
  const label = calloutLabels?.[id] ?? id;

  // A region that responds is a control, so it is one: focusable, named by
  // its title, and pressed by Enter or Space as well as a click. A walkthrough
  // nobody can reach from the keyboard is not a walkthrough.
  const responds =
    onCallout && (calloutInteractive?.includes(id) ?? true)
      ? onCallout
      : undefined;
  const press = responds
    ? (event: { stopPropagation: () => void }) => {
        // A region inside a region: the innermost one is the answer, so the
        // press stops here rather than also selecting its parent.
        event.stopPropagation();
        responds(id);
      }
    : undefined;

  // The region's own box takes the pointer; a visually hidden button beside
  // the content takes the keyboard and the accessibility tree. Putting the
  // role on the box would nest one control inside another wherever regions
  // nest — a button inside a card — and nested controls are
  // announced unreliably. The button is a sibling of the content, so a nested
  // region's button is never inside this one.
  return (
    <div
      className={cn(
        'rn-view board-callout',
        // The pointer is a promise that a press does something. A region
        // that names a part and goes nowhere makes no such promise.
        press && 'board-callout-live',
        marked && 'board-callout-marked',
        active && 'board-callout-active',
        className,
      )}
      data-callout={id}
      data-callout-number={marked ? String(number) : undefined}
      onClick={press}
    >
      {press ? (
        <button
          type="button"
          className="board-callout-key"
          aria-label={label}
          aria-pressed={marked ? active : undefined}
          onClick={press}
        />
      ) : null}
      {children}
    </div>
  );
}
