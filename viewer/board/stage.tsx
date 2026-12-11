import { useEffect, useRef, useState } from 'react';

import { DeviceFrame } from '../../frame/device-frame';
import type {
  AppCatalog,
  BoardScreenState,
  BoardSize,
  BoardTheme,
  CalloutMode,
  ScreenDrawing,
} from '../../types';
import { BOARD_APP_COLORS } from '../catalog/catalog';
import { scaleReference } from '../../sizes';
import { fitScale } from './fit-scale';

/** The band the frame's label occupies above it (design/10 B8). */
const CAPTION_BAND = 32;
/** Room under the frame for the floating canvas toolbar. */
const PILL_BAND = 72;

/** What the frame label says: the screen's title, its size, and the rest of the view. */
export type FrameLabel = { title: string; size: string; meta: string };

type StageProps = {
  app: AppCatalog;
  size: BoardSize;
  theme: BoardTheme;
  state: BoardScreenState;
  changes: boolean;
  draw?: ScreenDrawing;
  /** Identifies the drawing on show, so a different one remounts. */
  drawingKey: string;
  label: FrameLabel;
  callouts: CalloutMode;
  calloutOrder: string[];
  calloutLabels?: Record<string, string>;
  calloutInteractive?: string[];
  activeCallout?: string;
  onCallout?: (id: string) => void;
  onGo?: (target: string) => void;
};

/** The device at true points, scaled down only when the stage is smaller than it. */
export function Stage({
  app,
  size,
  theme,
  state,
  changes,
  draw,
  drawingKey,
  label,
  callouts,
  calloutOrder,
  calloutLabels,
  calloutInteractive,
  activeCallout,
  onCallout,
  onGo,
}: StageProps) {
  const boxRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ width: 0, height: 0 });

  useEffect(() => {
    const element = boxRef.current;
    if (!element) return;
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (entry)
        setBox({
          width: entry.contentRect.width,
          height: entry.contentRect.height,
        });
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  // The frame sits below the caption, so the caption's own band is part of
  // what has to fit. Leaving it outside made the flex item's margin box taller
  // than the stage whenever height was the limiting constraint, which scrolled
  // the stage and clipped the frame's bottom edge.
  // The frame is scaled against its reference size and then laid out at its
  // own points, so a size that names one — the small phone — shows the
  // difference instead of being scaled up to match.
  const reference = scaleReference(size);
  const scale =
    box.width > 0
      ? fitScale(
          box.width,
          box.height - CAPTION_BAND - PILL_BAND,
          reference.width,
          reference.height,
        )
      : 1;

  return (
    <div
      ref={boxRef}
      className="board-stage-grid relative flex min-h-0 flex-1 items-start justify-center overflow-auto bg-sb-canvas p-6"
      style={{ paddingBottom: PILL_BAND }}
    >
      {draw ? (
        <div className="flex flex-col items-center">
          {/* The frame's own label, above it (after Framer and MagicPath),
              rather than a caption in the page's corner. It may run wider
              than a small frame, centred over it. */}
          <div className="flex max-w-[min(560px,90vw)] items-baseline gap-2 overflow-hidden whitespace-nowrap" style={{ height: CAPTION_BAND }}>
            <span className="truncate text-xs font-semibold text-sb-ink">{label.title}</span>
            <span className="shrink-0 rounded bg-sb-surface-3 px-1 font-sb-mono text-[11px] text-sb-ink-2">{label.size}</span>
            <span className="truncate text-[11px] text-sb-ink-3">{label.meta}</span>
          </div>
          <div style={{ width: size.width * scale, height: size.height * scale }}>
          <div
            style={{
              transform: `scale(${scale})`,
              transformOrigin: 'top left',
              width: size.width,
              height: size.height,
            }}
          >
            <DeviceFrame
              surface="stage"
              app={app.id}
              tokens={app.tokens}
              designSystem={app.designSystem}
              colors={BOARD_APP_COLORS[app.id]}
              theme={theme}
              size={size}
              state={state}
              changes={changes}
              chrome={app.deviceChrome ?? true}
              remBasis={app.remBasis}
              draw={draw}
              drawingKey={drawingKey}
              callouts={callouts}
              calloutOrder={calloutOrder}
              calloutLabels={calloutLabels}
              calloutInteractive={calloutInteractive}
              activeCallout={activeCallout}
              onCallout={onCallout}
              onGo={onGo}
            />
          </div>
          </div>
        </div>
      ) : (
        <NotDrawn size={size} scale={scale} label={label} />
      )}
    </div>
  );
}

function NotDrawn({ size, scale, label }: { size: BoardSize; scale: number; label: FrameLabel }) {
  return (
    <div className="flex flex-col items-center">
      <div className="flex max-w-[min(560px,90vw)] items-baseline gap-2 overflow-hidden whitespace-nowrap" style={{ height: CAPTION_BAND }}>
        <span className="truncate text-xs font-semibold text-sb-ink">{label.title}</span>
        <span className="shrink-0 rounded bg-sb-surface-3 px-1 font-sb-mono text-[11px] text-sb-ink-2">{label.size}</span>
      </div>
      <div
        className="flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-sb-line-strong bg-sb-surface/60 text-center"
        style={{ width: size.width * scale, height: size.height * scale }}
      >
        <div className="text-[13px] font-semibold text-sb-ink-2">Not drawn yet</div>
        <div className="max-w-[220px] text-xs leading-relaxed text-sb-ink-2">
          The record exists so the spec and decisions have a home. Draw it as a{' '}
          <span className="font-sb-mono">.tsx</span> under this area and set{' '}
          <span className="font-sb-mono">draw</span> on the record.
        </div>
      </div>
    </div>
  );
}
