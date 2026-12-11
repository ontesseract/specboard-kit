import type { ReactNode } from 'react';

import { usePanels } from './panels';
import { PhoneCloseButton, PhoneMenuButton, usePhoneNav } from './phone-nav';

/**
 * The top bar: one 48 px row in three zones, the app and where you are, the
 * device and theme, then links (design/10 B8). The zones are the children.
 */
export function WorkspaceToolbar({ start, middle, end }: { start: ReactNode; middle?: ReactNode; end?: ReactNode }) {
  return (
    <div className="bd-toolbar grid h-12 shrink-0 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3 border-b border-sb-line bg-sb-surface px-3">
      <div className="flex min-w-0 items-center gap-2">
        <PhoneMenuButton />
        {start}
      </div>
      <div className="flex items-center gap-2">{middle}</div>
      <div className="flex min-w-0 items-center justify-end gap-1.5">{end}</div>
    </div>
  );
}

/** The area rail: 224 px, folded to 56 px of initials with `\`. */
export function WorkspaceRail({ children, label }: { children: ReactNode; label: string }) {
  const phone = usePhoneNav();
  const { collapsed } = usePanels();
  return (
    <nav
      ref={phone?.railRef}
      id="bd-rail"
      data-folded={collapsed ? 'true' : undefined}
      className={`bd-rail sb-fold ${collapsed ? 'w-14' : 'w-56'} shrink-0 overflow-y-auto overflow-x-hidden border-r border-sb-line bg-sb-surface py-2`}
      aria-label={label}
      title={label}
    >
      <PhoneCloseButton />
      {children}
    </nav>
  );
}

/** A rail row: 28 px, inset 8 px, radius 6; selected is accent-soft with no side bar. */
export const railRowClass = (active: boolean) =>
  `mx-2 flex h-7 w-[calc(100%-16px)] items-center justify-between gap-2 rounded-md px-2 text-left text-xs ${
    active ? 'bg-sb-accent-soft font-medium text-sb-accent-ink' : 'text-sb-ink-2 hover:bg-sb-surface-2 hover:text-sb-ink'
  }`;

/** Group heading in the rail: sentence case, 11/600, never mono capitals. */
export const railGroupClass = 'px-4 pb-1 pt-3 text-[11px] font-semibold text-sb-ink-3';
