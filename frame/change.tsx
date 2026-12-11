import type { ReactNode } from 'react';

import { useDrawing } from './drawing-context';
import { cn } from './rn';

/**
 * A region a proposal changed. Wraps the changed element without altering its
 * layout, and the changes overlay outlines it with its number. The number
 * matches an entry in the proposal's `changes` list, which carries the note.
 */
export function Change({
  id,
  className,
  children,
}: {
  id: number;
  className?: string;
  children: ReactNode;
}) {
  const { changes } = useDrawing();
  return (
    <div
      className={cn('rn-view board-change', className)}
      data-change={changes ? String(id) : undefined}
    >
      {children}
    </div>
  );
}
