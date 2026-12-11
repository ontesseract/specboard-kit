import type { CSSProperties } from 'react';

import { DrawingReactContext, useDrawing } from './drawing-context';
import { cn } from './rn';
import type {
  AppTokens,
  DrawingContext,
  BoardAppId,
  BoardScreenState,
  BoardSize,
  BoardTheme,
  CalloutMode,
  ScreenDrawing,
} from '../types';

type DeviceFrameProps = {
  app: BoardAppId;
  tokens: AppTokens;
  colors: Record<BoardTheme, Record<string, string>>;
  theme: BoardTheme;
  size: BoardSize;
  state: BoardScreenState;
  changes: boolean;
  /** Draw the status bar and home indicator over the screen. */
  chrome?: boolean;
  /** How the callouts behave: off, numbered, or followed. */
  callouts?: CalloutMode;
  /** The record's callout ids in order, which is their numbering. */
  calloutOrder?: string[];
  /** Each region's title by id, for the control the region becomes. */
  calloutLabels?: Record<string, string>;
  /** The regions a press does something to, when that is fewer than all. */
  calloutInteractive?: string[];
  /** Follow a shell's navigation target; set only while walking. */
  onGo?: (target: string) => void;
  activeCallout?: string;
  onCallout?: (id: string) => void;
  /**
   * Which surface this frame is. Every strip thumbnail is a real frame too, so
   * `[data-app]` alone matches eight elements on a page and its first match is
   * a 44-point thumbnail, not the stage. The render sweep needs to name the
   * one frame under review.
   */
  surface?: 'stage' | 'thumbnail';
  /** Overrides the size's own rem basis, for an app that is not native. */
  remBasis?: number;
  /** Scopes the frame to its design system's stylesheet. */
  designSystem?: string;
  draw: ScreenDrawing;
  /**
   * Remounts the drawing when it changes.
   *
   * Two drawings rarely hold the same hooks in the same order, and without a
   * key React would carry one screen's hook state into the next and throw on
   * the mismatch — which is exactly what walking the strip with the arrow keys
   * would do.
   */
  drawingKey?: string;
};

/**
 * The drawing, as a component.
 *
 * A `ScreenDrawing` is a function, and calling it inline in `DeviceFrame`'s
 * own JSX would run it during `DeviceFrame`'s render — outside the provider
 * below, so a drawing that called `useDrawing()` in its own body read the
 * wrong context and threw. Rendering it here puts every hook a drawing holds
 * inside the provider, and inside a component of its own.
 */
function Drawing({ draw }: { draw: ScreenDrawing }) {
  const ctx = useDrawing();
  return <>{draw(ctx)}</>;
}

function StatusBar({ size, theme }: { size: BoardSize; theme: BoardTheme }) {
  if (size.device === 'desktop' || size.safeTop === 0) return null;
  const ink = theme === 'dark' ? '#FFFFFF' : '#000000';
  const island = size.device === 'phone' && size.safeTop > 40;
  return (
    <div
      // The sweep's blank-frame check counts painted nodes inside the frame,
      // and the chrome is painted whether or not the drawing rendered
      // anything. Marked so that check can walk past it.
      data-chrome="status-bar"
      className="pointer-events-none absolute inset-x-0 top-0 z-30"
      style={{ height: size.safeTop, color: ink }}
    >
      <div
        className="absolute inset-x-0 flex items-center justify-between font-semibold"
        style={{
          top: island ? 14 : 0,
          height: island ? 22 : size.safeTop,
          padding:
            size.device === 'tablet' ? '0 18px' : island ? '0 34px' : '0 18px',
          fontSize: island ? 16 : 12,
          fontFamily: 'var(--font-app)',
        }}
      >
        <span>9:41</span>
        <span className="flex items-center gap-1.5" aria-hidden>
          <svg width="18" height="12" viewBox="0 0 18 12">
            <rect
              x="0"
              y="8"
              width="3"
              height="4"
              rx=".6"
              fill="currentColor"
            />
            <rect
              x="5"
              y="5.5"
              width="3"
              height="6.5"
              rx=".6"
              fill="currentColor"
            />
            <rect
              x="10"
              y="3"
              width="3"
              height="9"
              rx=".6"
              fill="currentColor"
            />
            <rect
              x="15"
              y="0"
              width="3"
              height="12"
              rx=".6"
              fill="currentColor"
            />
          </svg>
          <svg width="16" height="12" viewBox="0 0 16 12">
            <path
              d="M8 11.2 5.9 8.6a3 3 0 0 1 4.2 0Zm3.6-4.4a5.6 5.6 0 0 0-7.2 0L3 5.3a7.8 7.8 0 0 1 10 0Zm2.9-3.4a9.9 9.9 0 0 0-13 0L0 1.9a12 12 0 0 1 16 0Z"
              fill="currentColor"
            />
          </svg>
          <svg width="27" height="12" viewBox="0 0 27 12">
            <rect
              x=".5"
              y=".5"
              width="22"
              height="11"
              rx="3"
              stroke="currentColor"
              fill="none"
              opacity=".4"
            />
            <rect
              x="2"
              y="2"
              width="19"
              height="8"
              rx="1.6"
              fill="currentColor"
            />
            <path d="M24 4v4a2 2 0 0 0 0-4Z" fill="currentColor" opacity=".4" />
          </svg>
        </span>
      </div>
      {island ? (
        <div className="absolute left-1/2 top-[11px] h-[37px] w-[126px] -translate-x-1/2 rounded-full bg-black" />
      ) : null}
    </div>
  );
}

function HomeIndicator({
  size,
  theme,
}: {
  size: BoardSize;
  theme: BoardTheme;
}) {
  if (size.safeBottom === 0) return null;
  return (
    <div
      data-chrome="home-indicator"
      className="pointer-events-none absolute left-1/2 z-30 -translate-x-1/2 rounded-full"
      style={{
        bottom: 8,
        width: size.device === 'tablet' ? 240 : 134,
        height: 5,
        background: theme === 'dark' ? '#FFFFFF' : '#000000',
        opacity: 0.85,
      }}
    />
  );
}

/**
 * Tailwind's own scales, in points, for a frame at this rem basis.
 *
 * Tailwind v4 emits spacing as `calc(var(--spacing) * n)` and type as
 * `var(--text-sm)`, both in `rem` — and `rem` resolves against the document
 * root, so setting `font-size` on the frame changes nothing on its own.
 * Redefining the variables themselves in points is what makes `p-4` fourteen
 * points on a phone and sixteen on the web, which is the difference uniwind's
 * rem polyfill makes on a device. Line heights are unitless ratios and follow
 * on their own.
 */
const TEXT_SCALE: Record<string, number> = {
  xs: 0.75,
  sm: 0.875,
  base: 1,
  lg: 1.125,
  xl: 1.25,
  '2xl': 1.5,
  '3xl': 1.875,
  '4xl': 2.25,
  '5xl': 3,
  '6xl': 3.75,
  '7xl': 4.5,
};

/**
 * Tailwind's container scale, in rem multiples.
 *
 * `max-w-sm` and its siblings read `var(--container-*)`, so they were the last
 * scale still measured against the document root: a `max-w-xl` card the app
 * renders 504 points wide stayed 576 here.
 */
const CONTAINER_SCALE: Record<string, number> = {
  '3xs': 16,
  '2xs': 18,
  xs: 20,
  sm: 24,
  md: 28,
  lg: 32,
  xl: 36,
  '2xl': 42,
  '3xl': 48,
  '4xl': 56,
  '5xl': 64,
  '6xl': 72,
  '7xl': 80,
};

function scaleVariables(remBasis: number): Record<string, string> {
  const variables: Record<string, string> = {
    '--spacing': `${remBasis * 0.25}px`,
  };
  for (const [name, multiple] of Object.entries(TEXT_SCALE)) {
    variables[`--text-${name}`] = `${remBasis * multiple}px`;
  }
  for (const [name, multiple] of Object.entries(CONTAINER_SCALE)) {
    variables[`--container-${name}`] = `${remBasis * multiple}px`;
  }
  return variables;
}

/**
 * The device. Fixed at the size's points, painted in the app's tokens for
 * the theme, with the rem basis the app's Tailwind polyfill uses on that
 * device — so `p-4` is fourteen points on a phone here, as it is on a phone.
 */
export function DeviceFrame({
  app,
  tokens,
  colors,
  theme,
  size,
  state,
  changes,
  chrome = true,
  surface = 'thumbnail',
  remBasis,
  designSystem,
  draw,
  drawingKey,
  callouts = 'off',
  calloutOrder = [],
  calloutLabels,
  calloutInteractive,
  activeCallout,
  onCallout,
  onGo,
}: DeviceFrameProps) {
  const basis = remBasis ?? size.remBasis;
  const ctx: DrawingContext = {
    app,
    theme,
    size,
    state,
    changes,
    callouts,
    calloutOrder,
    calloutLabels,
    calloutInteractive,
    activeCallout,
    onCallout,
    navigate: onGo,
    colors: colors[theme],
  };
  const vars = tokens[theme] as CSSProperties;
  const frameStyle: CSSProperties = {
    ...vars,
    ...scaleVariables(basis),
    width: size.width,
    height: size.height,
    borderRadius: size.radius,
    fontSize: basis,
  };
  return (
    <DrawingReactContext.Provider value={ctx}>
      <div
        className={cn(
          'rn-root relative overflow-hidden shadow-[0_24px_50px_-30px_rgba(2,6,23,.7)] ring-1 ring-black/25',
          changes && 'board-changes-on',
        )}
        style={frameStyle}
        data-app={app}
        data-design-system={designSystem}
        data-theme={theme}
        data-size={size.id}
        // Drives the `native:` variant: a phone or tablet frame stands for the
        // iOS/Android build, a desktop frame for the web build.
        data-device={size.device}
        data-surface={surface}
      >
        <Drawing key={drawingKey} draw={draw} />
        {chrome ? <StatusBar size={size} theme={theme} /> : null}
        {chrome ? <HomeIndicator size={size} theme={theme} /> : null}
      </div>
    </DrawingReactContext.Provider>
  );
}
