import type { CSSProperties, ReactNode } from 'react';

import { useDrawing } from './drawing-context';
import { cn } from './rn';

/**
 * A part of a shell that goes somewhere when the board is walked.
 *
 * The same box as `V`, so swapping one for the other moves nothing; with the
 * board in Walk it becomes a control — focusable, named, pressed by click or
 * Enter or Space — that asks the viewer to follow `to`. In every other mode,
 * and wherever `to` is undefined (a tab with nothing behind it yet), it is a
 * plain view. A drawing still holds no behaviour: it names a destination and
 * the viewer resolves it against the catalog.
 *
 * `tab:<area>` opens the area's root screen, `screen:<id>` a screen by id,
 * `back` the current area's root, and a callout target (`area/screen`,
 * `sheet:id`) what it says.
 */
export function Go({
  to,
  label,
  className,
  style,
  children,
}: {
  to?: string;
  /** What the control is called, for the reader who cannot see it. */
  label?: string;
  className?: string;
  style?: CSSProperties;
  children?: ReactNode;
}) {
  const { navigate } = useDrawing();
  // Live whenever the viewer hands the frame a way to navigate. Walking is
  // the default and the only mode; a capture and a document get no handler,
  // and a shell drawn without one is a drawing of a shell.
  const press =
    navigate && to
      ? (event: { stopPropagation: () => void }) => {
          event.stopPropagation();
          navigate(to);
        }
      : undefined;

  return (
    <div
      className={cn('rn-view', press && 'board-go', className)}
      style={style}
      data-go={press ? to : undefined}
      role={press ? 'button' : undefined}
      tabIndex={press ? 0 : undefined}
      aria-label={press ? (label ?? to) : undefined}
      onClick={press}
      onKeyDown={
        press
          ? (event) => {
              if (event.key !== 'Enter' && event.key !== ' ') return;
              event.preventDefault();
              press(event);
            }
          : undefined
      }
    >
      {children}
    </div>
  );
}
