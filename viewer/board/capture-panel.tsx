import type {
  AppCatalog,
  Area,
  BoardScreenState,
  BoardSize,
  BoardTheme,
  ScreenRecord,
} from '../../types';

/**
 * Where a capture will go. Nothing is captured yet: captures are v2, produced
 * by the Playwright harness against the Expo web build and kept out of git.
 * The panel names the file the viewer will look for, so the harness and the
 * viewer agree before either exists.
 */
export function capturePath(
  app: AppCatalog,
  area: Area,
  screen: ScreenRecord,
  size: BoardSize,
  theme: BoardTheme,
  state: BoardScreenState,
): string {
  // Area, screen, size, theme and state together are what a capture is of.
  // A screen id is unique inside its area and not across the app — Admin has
  // a `posts` in Content and another in Community — so a path without the
  // area makes two different screens overwrite one file.
  return `apps/spec-board/captures/${app.id}/${area.id}/${screen.id}/${size.id}-${theme}-${state}.png`;
}

export function CapturePanel({
  app,
  area,
  screen,
  size,
  theme,
  state,
}: {
  app: AppCatalog;
  area: Area;
  screen: ScreenRecord;
  size: BoardSize;
  theme: BoardTheme;
  state: BoardScreenState;
}) {
  return (
    <div className="board-stage-grid flex min-h-0 flex-1 items-start justify-center overflow-auto bg-sb-canvas p-6 pb-[72px]">
      <div
        className="mt-8 flex flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-sb-line-strong bg-sb-surface/70 p-6 text-center"
        style={{ width: Math.min(size.width, 520), minHeight: 320 }}
      >
        <div className="inline-flex h-5 items-center gap-1.5 rounded-full bg-sb-attn-t px-2 text-[11px] font-medium text-sb-attn before:size-1.5 before:rounded-full before:bg-current">
          Captured · v2
        </div>
        <div className="text-[13px] font-semibold text-sb-ink">
          No capture for this screen yet
        </div>
        <div className="max-w-[360px] text-xs leading-relaxed text-sb-ink-2">
          Captures come from the layout-parity harness against the Expo web
          build, signed in as a seeded test account, at this size,
          theme and state. When one exists the viewer shows it here beside the
          drawing.
        </div>
        <div className="rounded-md bg-sb-surface-2 px-3 py-2 font-sb-mono text-xs text-sb-ink-2 [overflow-wrap:anywhere]">
          {capturePath(app, area, screen, size, theme, state)}
        </div>
      </div>
    </div>
  );
}
