import { DeviceFrame } from '../../frame/device-frame';
import { BOARD_APP_COLORS } from '../catalog/catalog';
import { scaleReference } from '../../sizes';
import type {
  AppCatalog,
  BoardSize,
  BoardTheme,
  ScreenRecord,
} from '../../types';

// 72 × 156 for a phone (design/10 B8): big enough to tell screens apart.
const THUMB_HEIGHT = 156;

/** A screen at thumbnail size: the same drawing, scaled, so the strip is honest. */
export function Thumbnail({
  app,
  screen,
  size,
  theme,
}: {
  app: AppCatalog;
  screen: ScreenRecord;
  size: BoardSize;
  theme: BoardTheme;
}) {
  // Scaled against the reference, laid out at its own points: a size that
  // exists to be smaller reads as smaller in the strip too, not only on the
  // stage.
  const scale = THUMB_HEIGHT / scaleReference(size).height;
  const width = Math.round(size.width * scale);
  const height = Math.round(size.height * scale);
  if (!screen.draw) {
    return (
      <div
        className="flex items-center justify-center rounded-lg border border-dashed border-sb-line-strong bg-sb-surface"
        style={{ width, height }}
      >
        <span className="text-[11px] text-sb-ink-3">Planned</span>
      </div>
    );
  }
  const draw = screen.draw;
  return (
    <div className="overflow-hidden rounded-lg shadow-[var(--sb-e1)]" style={{ width, height }}>
      <div
        style={{
          transform: `scale(${scale})`,
          transformOrigin: 'top left',
          width: size.width,
          height: size.height,
        }}
      >
        <DeviceFrame
          app={app.id}
          tokens={app.tokens}
          designSystem={app.designSystem}
          colors={BOARD_APP_COLORS[app.id]}
          theme={theme}
          size={size}
          state="default"
          changes={false}
          chrome={false}
          remBasis={app.remBasis}
          draw={draw}
          drawingKey={`${app.id}:${screen.id}`}
        />
      </div>
    </div>
  );
}
