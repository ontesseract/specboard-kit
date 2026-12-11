import { useEffect } from 'react';

import { DeviceFrame } from '../../frame/device-frame';
import { BOARD_APP_COLORS } from '../catalog/catalog';
import { isBoardSizeId } from '../../sizes';
import type {
  AppCatalog,
  Area,
  BoardScreenState,
  BoardSize,
  BoardTheme,
  ScreenRecord,
} from '../../types';

/**
 * Capture tools watch for this message so a wrong address never becomes a baseline.
 */
export const FRAME_REFUSED = 'spec-board frame refused:';

/** Begins a refusal's reason when the drawing is not drawn at the size or theme asked: no key, rather than a refused one. */
export const NOT_OFFERED = 'not offered:';

/** The themes the board knows: one the address names outside these is refused plainly, never "not offered". */
const KNOWN_THEMES: readonly string[] = [
  'light',
  'dark',
] satisfies BoardTheme[];

type FrameOnlyProps = {
  app: AppCatalog;
  area: Area;
  screen: ScreenRecord;
  /** The proposal the address names, if any, whether or not the screen has it. */
  proposalId?: string;
  size: BoardSize;
  theme: BoardTheme;
  state: BoardScreenState;
  changes: boolean;
  /**
   * What the address asked for, before the board fell back: an area, screen, size or theme it names that
   * did not resolve to itself is refused, never drawn as the fallback.
   */
  requested?: {
    app?: string;
    area?: string;
    screen?: string;
    size?: string;
    theme?: string;
  };
};

/**
 * The drawing's frame alone (`?frame=1`): at its own size and scale 1, at the
 * top left, square, with no caption, rail, toolbar or panel around it, the
 * callouts off and nothing to walk. A drawing image is taken of this
 * at a viewport the drawing's size, so the
 * board's own chrome never reaches a drawing's pixels.
 *
 * An address it cannot draw truthfully — an area, screen, size or theme the
 * board would fall back from, a screen not drawn yet, a proposal the screen
 * does not have — is refused out loud rather than shown as an empty frame, as
 * another size or screen, or as the baseline.
 */
export function FrameOnly({
  app,
  area,
  screen,
  proposalId,
  size,
  theme,
  state,
  changes,
  requested = {},
}: FrameOnlyProps) {
  const proposal =
    proposalId === undefined
      ? undefined
      : screen.proposals?.find((candidate) => candidate.id === proposalId);
  const draw = proposal?.draw ?? screen.draw;
  const address = `${app.id}/${area.id}/${screen.id}`;
  // Capture tools can skip known sizes and themes the drawing does not offer.
  const refused =
    requested.app !== undefined && requested.app !== app.id
      ? `the board has no app "${requested.app}"`
      : requested.area !== undefined && requested.area !== area.id
        ? `${app.id} has no area "${requested.area}"`
        : requested.screen !== undefined && requested.screen !== screen.id
          ? `${app.id}/${area.id} has no screen "${requested.screen}"`
          : requested.size !== undefined && requested.size !== size.id
            ? // Only a size the board knows is "not offered"; an unknown one is a plain refusal the adapter keeps.
              `${isBoardSizeId(requested.size) ? `${NOT_OFFERED} ` : ''}${address} is not drawn at ${requested.size} (it is drawn at ${(screen.sizes?.length ? screen.sizes : app.sizes).join(', ')})`
            : requested.theme !== undefined && requested.theme !== theme
              ? `${KNOWN_THEMES.includes(requested.theme) ? `${NOT_OFFERED} ` : ''}${app.id} has no ${requested.theme} theme (it has ${app.themes.join(', ')})`
              : proposalId !== undefined && !proposal
                ? `${address} has no proposal "${proposalId}"`
                : !draw
                  ? `${address} is not drawn yet`
                  : undefined;

  // Logging is the effect here: the renderer's console is how the bench hears it.
  useEffect(() => {
    if (refused) console.error(`${FRAME_REFUSED} ${refused}`);
  }, [refused]);

  return (
    // Black behind the frame, so the board's own background never reaches a drawing's pixels.
    <div
      className="overflow-hidden bg-black"
      style={{ width: size.width, height: size.height }}
    >
      {refused || !draw ? (
        <div data-frame-refused="" className="p-4 text-white">
          {FRAME_REFUSED} {refused}
        </div>
      ) : (
        <DeviceFrame
          surface="stage"
          app={app.id}
          tokens={app.tokens}
          designSystem={app.designSystem}
          colors={BOARD_APP_COLORS[app.id]}
          theme={theme}
          // Square: a corner would show what is behind the frame.
          size={{ ...size, radius: 0 }}
          state={state}
          changes={changes}
          chrome={app.deviceChrome ?? true}
          remBasis={app.remBasis}
          draw={draw}
          drawingKey={`${app.id}:${area.id}:${screen.id}:${proposal?.id ?? 'baseline'}:${state}`}
          callouts="off"
        />
      )}
    </div>
  );
}
