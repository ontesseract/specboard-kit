import { useEffect, useRef, useState } from 'react';

import {
  AREA_GROUP_ORDER,
  countScreens,
  orderedAreas,
} from '../catalog/catalog';
import { documentAreas } from './document-areas';
import type { AppCatalog, AreaGroup } from '../../types';
import { railGroupClass, railRowClass, WorkspaceRail } from './workspace-chrome';

const GROUP_LABEL: Record<AreaGroup, string> = {
  proposed: 'Proposed',
  patterns: 'Patterns',
  reference: 'Reference',
  entry: 'Entry',
  tabs: 'Tabs',
  stack: 'Stack',
  sheets: 'Sheets',
  workspace: 'Workspace',
};
// The order itself lives with the catalog, so the arrow keys walk exactly
// what this renders.
const GROUP_ORDER = AREA_GROUP_ORDER;

// Pages that need someone: a spec with open Q lines, open questions. Notes and
// references carry no amber dot (design/10 B2: amber only while it's true).
const ATTENTION_PAGES = new Set(['specs', 'questions']);

/** Two letters for a folded rail: the title's first two words, or its first two letters. */
const initials = (title: string) => {
  const words = title.replace(/[^A-Za-z0-9 ]/g, ' ').split(/\s+/).filter(Boolean);
  return (words.length > 1 ? words[0][0] + words[1][0] : (words[0] ?? '?').slice(0, 2)).toUpperCase();
};

function RowLabel({ title, dot }: { title: string; dot?: boolean }) {
  return (
    <>
      <span className="rail-initials hidden w-full text-center text-[11px] font-semibold" aria-hidden="true">
        {initials(title)}
      </span>
      <span className="rail-full flex min-w-0 items-center gap-1.5 truncate">
        {dot ? <span className="inline-block size-1.5 shrink-0 rounded-full bg-sb-mark" aria-label="needs attention" /> : null}
        <span className="truncate">{title}</span>
      </span>
    </>
  );
}

export function Rail({
  app,
  activeArea,
  onSelect,
}: {
  app: AppCatalog;
  activeArea: string;
  onSelect: (areaId: string) => void;
}) {
  // The arrow keys move the selection without the pointer, so the selection
  // has to bring itself into view or a keyboard walk leaves the rail behind.
  const activeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    activeRef.current?.scrollIntoView({ block: 'nearest' });
  }, [activeArea]);

  // A filter over the rail's rows (design/10, after GitBook's page filter). It
  // narrows what shows; the arrows still walk every area.
  const [filter, setFilter] = useState('');
  const shows = (title: string) => !filter.trim() || title.toLowerCase().includes(filter.trim().toLowerCase());

  const pages = documentAreas(app).filter((area) => shows(area.title));
  return (
    <WorkspaceRail label="Areas · ↑ ↓">
      <div className="rail-full px-2 pb-1">
        <input
          type="search"
          value={filter}
          onChange={(event) => setFilter(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Escape') setFilter('');
          }}
          placeholder="Filter"
          aria-label="Filter areas"
          className="h-7 w-full rounded-md border border-sb-line-strong bg-sb-surface-2 px-2 text-xs text-sb-ink placeholder:text-sb-ink-3"
        />
      </div>
      {/* The contract first, then the questions it leaves open, then the
          screens that answer for it — the order the work happens in, and the
          order the arrows walk. */}
      {pages.length > 0 ? (
        <div className="mb-1">
          <div className={`${railGroupClass} rail-full`}>Pages</div>
          {pages.map((area) => {
            const on = area.id === activeArea;
            const attention = ATTENTION_PAGES.has(area.id) && area.entries.some((entry) => entry.marked);
            return (
              <button
                key={area.id}
                ref={on ? activeRef : undefined}
                type="button"
                aria-current={on ? 'true' : undefined}
                onClick={() => onSelect(area.id)}
                className={railRowClass(on)}
                title={area.title}
              >
                <RowLabel title={area.title} dot={attention} />
                <span className="rail-full ml-2 shrink-0 text-[11px] tabular-nums text-sb-ink-3">{area.note}</span>
              </button>
            );
          })}
        </div>
      ) : null}
      {GROUP_ORDER.map((group) => {
        const areas = orderedAreas(app).filter((area) => area.group === group && shows(area.title));
        if (areas.length === 0) return null;
        return (
          <div key={group} className="mb-1">
            <div className={`${railGroupClass} rail-full`}>{GROUP_LABEL[group]}</div>
            {areas.map((area) => {
              const { drawn, total } = countScreens(area);
              const on = area.id === activeArea;
              return (
                <button
                  key={area.id}
                  ref={on ? activeRef : undefined}
                  type="button"
                  aria-current={on ? 'true' : undefined}
                  onClick={() => onSelect(area.id)}
                  className={railRowClass(on)}
                  title={area.title}
                >
                  <RowLabel title={area.title} />
                  <span className="rail-full ml-2 shrink-0 text-[11px] tabular-nums text-sb-ink-3" title={`${drawn} drawn of ${total}`}>
                    {drawn}/{total}
                  </span>
                </button>
              );
            })}
          </div>
        );
      })}
      {filter.trim() && pages.length === 0 && !orderedAreas(app).some((area) => shows(area.title)) ? (
        <p className="rail-full px-4 py-2 text-xs text-sb-ink-3">
          No area matches.{' '}
          <button type="button" className="text-sb-accent underline" onClick={() => setFilter('')}>
            Clear
          </button>
        </p>
      ) : null}
    </WorkspaceRail>
  );
}
