import { useMemo } from 'react';

import { BOARD_APPS, BOARD_APP_COLORS } from '../catalog/catalog';
import {
  NoteReactContext,
  type NoteContextValue,
} from '../../note/note-context';
import { isBoardSizeId } from '../../sizes';
import { appSpecs, findRequirement } from '../catalog/spec-documents';
import type {
  AppCatalog,
  BoardAppId,
  BoardTheme,
  NotePage as NoteRecord,
} from '../../types';
import { buildBoardHash } from './route';

/**
 * A note on the page: the header from its record, then its `Page` inside the
 * context that answers its addresses.
 *
 * The note names screens and citations; this is where they are resolved
 * against the catalog and the specs, so the kit's note primitives (`note/`)
 * import nothing from the registry that imports them. A screen that resolves
 * to nothing renders an amber placeholder naming the address, and the suite
 * fails on it — a note must not quietly show a picture of a screen that has
 * moved.
 */
export function NotePage({
  app,
  note,
  theme,
}: {
  app: AppCatalog;
  note: NoteRecord;
  theme: BoardTheme;
}) {
  const value = useMemo<NoteContextValue>(
    () => ({
      app,
      theme,
      resolveScreen: (at, options = {}) => {
        // `area/screen`, or `app/area/screen` for another app's. Any other
        // shape is a malformed address, not a shorter one: reading the first
        // two segments of `home/home/typo` would resolve it to Home.
        const parts = at.split('/');
        if (parts.length !== 2 && parts.length !== 3) return undefined;
        const target =
          parts.length === 3
            ? BOARD_APPS.find((candidate) => candidate.id === parts[0])
            : app;
        const [areaId, screenId] = parts.length === 3 ? parts.slice(1) : parts;
        if (!target || !areaId || !screenId) return undefined;
        const area = target.areas.find((candidate) => candidate.id === areaId);
        const record = area?.screens.find(
          (candidate) => candidate.id === screenId,
        );
        if (!area || !record) return undefined;
        const proposal = options.proposal
          ? record.proposals?.find(
              (candidate) => candidate.id === options.proposal,
            )
          : undefined;
        if (options.proposal && !proposal) return undefined;
        if (!(proposal?.draw ?? record.draw)) return undefined;
        // The stage opens only the sizes and states the record draws, so a
        // note asking for another would show a view its caption cannot open.
        // That is an address resolving to nothing, and fails the suite (I26).
        // A theme the target app lacks falls back as the stage's does: a
        // light-only app embedded while the toolbar is dark shows light.
        const sizes = record.sizes?.length ? record.sizes : target.sizes;
        const size =
          options.size && isBoardSizeId(options.size)
            ? options.size
            : undefined;
        if (options.size && !(size && sizes.includes(size))) return undefined;
        const state = record.states.find(
          (candidate) => candidate === (options.state ?? 'default'),
        );
        if (!state) return undefined;
        const theme =
          options.theme && target.themes.includes(options.theme)
            ? options.theme
            : target.defaultTheme;
        return {
          app: target,
          colors: BOARD_APP_COLORS[target.id as BoardAppId],
          area,
          record,
          proposal,
          theme,
          href: buildBoardHash({
            app: target.id,
            area: area.id,
            screen: record.id,
            size,
            theme,
            state,
            proposal: proposal?.id,
            changes: options.changes || undefined,
            callouts: options.callouts ? 'on' : undefined,
          }),
        };
      },
      resolveCitation: (citation) => {
        // `handle#id` and nothing else, as with a screen's address: reading
        // the first two parts of `example/16#B1#typo` would link it to B1.
        const parts = citation.split('#');
        if (parts.length !== 2) return undefined;
        const [handle, requirementId] = parts;
        if (!handle || !requirementId) return undefined;
        const spec = appSpecs(app).find(
          (candidate) => candidate.handle === handle,
        );
        if (!spec) return undefined;
        const requirement = findRequirement(spec, requirementId);
        if (!requirement) return undefined;
        return {
          // Carry the note's theme, so the spec opens as the reader sees
          // the board and going back stays put.
          href: buildBoardHash({
            app: app.id,
            area: 'specs',
            screen: spec.slug,
            req: requirementId,
            theme: app.themes.includes(theme) ? theme : undefined,
          }),
          text: requirement.text,
        };
      },
    }),
    [app, theme],
  );

  return (
    <div className="min-h-0 flex-1 overflow-y-auto bg-sb-bg">
      <article className="mx-auto flex max-w-[1180px] flex-col gap-8 px-8 py-8">
        <header className="flex flex-col gap-2">
          {/* One badge style for the kicker (design/10): status chips, with the
              date as plain caption text between them. */}
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-medium text-sb-ink-3">
            <span className="inline-flex h-5 items-center rounded-full bg-sb-surface-2 px-2 text-sb-ink-2">
              Scratchpad
            </span>
            <span className="tabular-nums">Opened {note.opened}</span>
            {note.note ? (
              <span
                className={
                  note.marked
                    ? 'inline-flex h-5 items-center gap-1.5 rounded-full bg-sb-attn-t px-2 text-sb-attn before:size-1.5 before:rounded-full before:bg-current'
                    : 'inline-flex h-5 items-center rounded-full bg-sb-surface-2 px-2 text-sb-ink-2'
                }
              >
                {note.note}
              </span>
            ) : null}
          </div>
          <h1 className="text-[28px] font-bold leading-[34px] tracking-[-0.02em] text-sb-ink">
            {note.title}
          </h1>
          {note.specs?.length ? (
            <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-sb-ink-3">
              <span>Argues against</span>
              {note.specs.map((spec) => {
                const page = appSpecs(app).find(
                  (candidate) => candidate.handle === spec.id,
                );
                const href = page
                  ? buildBoardHash({
                      app: app.id,
                      area: 'specs',
                      screen: page.slug,
                      theme: app.themes.includes(theme) ? theme : undefined,
                    })
                  : undefined;
                return href ? (
                  <a
                    key={spec.id}
                    href={href}
                    title={spec.title}
                    className="rounded bg-sb-accent-soft px-1 font-sb-mono text-xs font-semibold text-sb-accent-ink no-underline hover:underline"
                  >
                    {spec.id}
                  </a>
                ) : (
                  <span
                    key={spec.id}
                    title={spec.title}
                    className="rounded border border-sb-line bg-sb-paper px-1.5 py-0.5"
                  >
                    {spec.id}
                  </span>
                );
              })}
            </div>
          ) : null}
        </header>
        <NoteReactContext.Provider value={value}>
          <note.Page />
        </NoteReactContext.Provider>
      </article>
    </div>
  );
}
