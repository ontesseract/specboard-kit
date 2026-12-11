import { useEffect, useRef, useState, type ReactNode } from 'react';

import { DeviceFrame } from '../frame/device-frame';
import { cn } from '../frame/rn';
import { BOARD_SIZES } from '../sizes';
import type { BoardScreenState, BoardSizeId, BoardTheme } from '../types';
import { useNote } from './note-context';

/*
 * The scratchpad's vocabulary.
 *
 * A note is prose, diagrams and screens on one page, in whatever order the
 * argument needs — the shape a Claude artifact takes, held in the catalog so
 * the screens in it are the catalog's own drawings rather than pictures of
 * them. Everything here is painted in the board's tokens (`--sb-*`), because
 * a note is the board talking about an app; the frames inside it are painted
 * in the app's.
 *
 * `Screen` is the one primitive that matters: any record, at any size, in any
 * state, scaled to the column it sits in and captioned with a link to the
 * address that opens it on the stage. A `Screens` row holds several — a phone
 * beside an iPad beside a desktop — which is the whole reason a note exists
 * rather than a record at one size.
 */

/**
 * A titled division of the note.
 *
 * The title is not a link to `#<id>`: the board routes on the hash, so an
 * in-page anchor would replace the note's address and the viewer would read
 * `screens` as an app it does not have and open the first screen of another app.
 */
export function Section({
  id,
  kicker,
  title,
  children,
}: {
  id: string;
  /** A small line above the title: the question the section answers, or a number. */
  kicker?: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <section id={id} className="flex flex-col gap-5">
      <header className="flex flex-col gap-1 border-t border-sb-line pt-5">
        {kicker ? (
          <span className="font-sb-mono text-[10px] uppercase tracking-widest text-sb-ink-3">
            {kicker}
          </span>
        ) : null}
        <h2 className="text-[20px] font-bold leading-tight text-sb-ink">
          {title}
        </h2>
      </header>
      {children}
    </section>
  );
}

/**
 * Paragraphs at a reading measure. Plain HTML inside — `p`, `ul`, `ol`,
 * `strong`, `code`, `a` — styled by `.board-note-prose` in styles.css, so a
 * paragraph is written as a paragraph rather than as a component.
 */
export function Prose({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('board-note-prose max-w-[72ch]', className)}>
      {children}
    </div>
  );
}

/** A remark set beside the argument: a caveat, a decision, a question still open. */
export function Aside({
  tone = 'note',
  title,
  children,
}: {
  tone?: 'note' | 'mark' | 'accent';
  title?: string;
  children: ReactNode;
}) {
  return (
    <aside
      data-tone={tone}
      className={cn(
        'board-note-prose max-w-[72ch] rounded-md border px-4 py-3 text-[13.5px]',
        tone === 'mark' && 'border-sb-mark bg-sb-mark-t',
        tone === 'accent' && 'border-sb-accent bg-sb-accent-t',
        tone === 'note' && 'border-sb-line bg-sb-paper',
      )}
    >
      {title ? (
        <div
          className={cn(
            'mb-1 font-sb-mono text-[10px] uppercase tracking-widest',
            tone === 'mark' && 'text-sb-mark-ink',
            tone === 'accent' && 'text-sb-accent-ink',
            tone === 'note' && 'text-sb-ink-3',
          )}
        >
          {title}
        </div>
      ) : null}
      {children}
    </aside>
  );
}

/**
 * A diagram or a table on its own surface, with a caption under it.
 *
 * The caption is the figure's one `figcaption`; the title above is a label,
 * not a second caption, because a figure takes one.
 */
export function Figure({
  title,
  caption,
  children,
}: {
  title?: string;
  caption?: ReactNode;
  children: ReactNode;
}) {
  return (
    <figure className="flex flex-col gap-2">
      {title ? (
        <div className="font-sb-mono text-[10px] uppercase tracking-widest text-sb-ink-3">
          {title}
        </div>
      ) : null}
      <div className="overflow-x-auto rounded-md border border-sb-line bg-sb-paper p-4">
        {children}
      </div>
      {caption ? (
        <figcaption className="max-w-[72ch] text-[12.5px] leading-relaxed text-sb-ink-2">
          {caption}
        </figcaption>
      ) : null}
    </figure>
  );
}

/**
 * A row of screens. Each one takes the width its size needs and shrinks to fit
 * the row when it must — never wrapping, because a phone beside an iPad is
 * the comparison the row was written to make, and a row that wrapped the
 * iPad under the phone would silently stop making it. The author decides
 * what shares a row; a desktop on its own takes the whole measure.
 */
export function Screens({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('flex flex-nowrap items-start gap-6', className)}>
      {children}
    </div>
  );
}

type ScreenProps = {
  /** `area/screen` in this app, or `app/area/screen` to reach another app's. */
  at: string;
  size: BoardSizeId;
  state?: BoardScreenState;
  /** A proposal on the record, by id. */
  proposal?: string;
  /** Outline what the proposal changed, the way the Changes control does. */
  changes?: boolean;
  /** Overrides the toolbar's theme, for a light and a dark side by side. */
  theme?: BoardTheme;
  /**
   * Number the record's regions over the frame and list them under it: the
   * artifact habit of numbered parts of a mock with notes beside them.
   */
  callouts?: boolean;
  /** Replaces the default caption, which names the screen and the size. */
  caption?: ReactNode;
  /**
   * The width the frame is allowed on the page, in CSS pixels. Defaults to
   * the size's own width, so a phone is shown at true points where there is
   * room and a desktop is scaled to the measure.
   */
  width?: number;
};

/** A record at a size, scaled to the column it sits in, captioned and linked. */
export function Screen({
  at,
  size: sizeId,
  state = 'default',
  proposal,
  changes = false,
  theme: themeOverride,
  callouts = false,
  caption,
  width,
}: ScreenProps) {
  const note = useNote();
  const size = BOARD_SIZES[sizeId];
  const resolved = note.resolveScreen(at, {
    proposal,
    size: sizeId,
    state,
    theme: themeOverride ?? note.theme,
    changes,
    callouts,
  });
  // The theme the target app actually carries, so the frame, the caption and
  // the link all show the view the stage would open.
  const theme = resolved?.theme ?? themeOverride ?? note.theme;

  // The frame is laid out at its own points and scaled to the box it was
  // given, never up: the same rule as the stage. The box is measured because
  // a row of three shares the measure and a note has no fixed width.
  const boxRef = useRef<HTMLDivElement>(null);
  const [boxWidth, setBoxWidth] = useState(0);
  useEffect(() => {
    const element = boxRef.current;
    if (!element || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry) setBoxWidth(entry.contentRect.width);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  // Against the size's own width, not its `scaleReference`. The stage scales
  // the small phone by the 390's box so it reads smaller in the same room;
  // here the box is already the size's own width, and dividing by the
  // reference as well drew SE 375 at 361.
  const natural = Math.min(width ?? size.width, size.width);
  const scale =
    boxWidth > 0
      ? Math.min(1, boxWidth / size.width, natural / size.width)
      : natural / size.width;

  if (!resolved) {
    return (
      <div
        ref={boxRef}
        data-screen={at}
        data-screen-missing=""
        className="flex flex-col items-center justify-center gap-1 rounded-md border border-dashed border-sb-mark bg-sb-mark-t p-6 text-center"
        style={{ width: Math.round(size.width * scale) }}
      >
        <span className="font-sb-mono text-[10px] uppercase tracking-widest text-sb-mark-ink">
          not found
        </span>
        <span className="font-sb-mono text-[11px] text-sb-mark-ink">{at}</span>
      </div>
    );
  }

  const { app, colors, record } = resolved;
  const draw = resolved.proposal?.draw ?? record.draw;
  const calloutList = callouts ? (record.callouts ?? []) : [];
  const calloutOrder = calloutList.map((callout) => callout.id);
  const title = `${record.title}${resolved.proposal ? ` · ${resolved.proposal.title}` : ''}`;

  return (
    <figure
      ref={boxRef}
      data-screen={at}
      className="flex min-w-0 flex-col gap-2"
      style={{ flex: `0 1 ${natural}px`, maxWidth: '100%' }}
    >
      <div
        className="overflow-hidden rounded-lg ring-1 ring-sb-line"
        style={{
          width: Math.round(size.width * scale),
          height: Math.round(size.height * scale),
        }}
      >
        <div
          style={{
            transform: `scale(${scale})`,
            transformOrigin: 'top left',
            width: size.width,
            height: size.height,
          }}
        >
          {draw ? (
            <DeviceFrame
              surface="thumbnail"
              app={app.id}
              tokens={app.tokens}
              designSystem={app.designSystem}
              colors={colors}
              theme={theme}
              size={size}
              state={state}
              changes={changes}
              chrome={app.deviceChrome ?? true}
              remBasis={app.remBasis}
              draw={draw}
              drawingKey={`${app.id}:${record.id}:${resolved.proposal?.id ?? 'baseline'}:${state}`}
              callouts={callouts && calloutOrder.length > 0 ? 'on' : 'off'}
              calloutOrder={calloutOrder}
              calloutLabels={Object.fromEntries(
                calloutList.map((callout) => [callout.id, callout.title]),
              )}
              calloutInteractive={[]}
            />
          ) : null}
        </div>
      </div>
      <figcaption className="flex flex-col gap-1">
        <a
          href={resolved.href}
          className="font-sb-mono text-[10.5px] text-sb-ink-2 no-underline hover:text-sb-accent-ink hover:underline"
          title="Open on the stage"
        >
          {caption ?? (
            <>
              {title}
              <span className="text-sb-ink-3">
                {' · '}
                {size.label}
                {state !== 'default' ? ` · ${state}` : ''}
                {themeOverride ? ` · ${theme}` : ''}
              </span>
            </>
          )}
        </a>
        {calloutList.length > 0 ? (
          <ol className="flex flex-col gap-0.5 text-[11.5px] leading-snug text-sb-ink-2">
            {calloutList.map((callout, index) => (
              <li key={callout.id} className="flex gap-2">
                <span className="mt-px inline-flex size-4 shrink-0 items-center justify-center rounded-full bg-sb-mark font-sb-mono text-[9px] font-bold text-[#1f1500]">
                  {index + 1}
                </span>
                <span>
                  <span className="font-semibold text-sb-ink">
                    {callout.title}
                  </span>
                  {callout.does ? ` — ${callout.does}` : ''}
                </span>
              </li>
            ))}
          </ol>
        ) : null}
      </figcaption>
    </figure>
  );
}

/**
 * A citation as a chip: `example/25#B3`, linked to the line on the spec page.
 *
 * Checked at test time the way a callout's is: a citation that names nothing
 * renders amber and fails the suite, so a note cannot quietly point at a
 * promise that was renamed out from under it.
 */
export function Cite({ id }: { id: string }) {
  const note = useNote();
  const resolved = note.resolveCitation(id);
  if (!resolved) {
    return (
      <span
        data-cite={id}
        data-cite-missing=""
        className="rounded border border-sb-mark bg-sb-mark-t px-1 py-px font-sb-mono text-[10px] text-sb-mark-ink"
      >
        {id}
      </span>
    );
  }
  return (
    <a
      data-cite={id}
      href={resolved.href}
      title={resolved.text}
      className="rounded border border-sb-accent bg-sb-accent-t px-1 py-px font-sb-mono text-[10px] text-sb-accent-ink no-underline hover:underline"
    >
      {id}
    </a>
  );
}
