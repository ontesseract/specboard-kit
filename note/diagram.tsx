import type { ReactNode } from 'react';

/*
 * A small kit for the diagrams a note draws: boxes, arrows and labels on one
 * SVG, painted in the board's tokens so they follow the board's own scheme.
 *
 * Deliberately not a layout engine. A diagram in a design note has a dozen
 * boxes whose positions carry meaning — what sits above what, what is inside
 * what — and a hand-placed grid says that better than an auto-layout that
 * moves the moment a box is added. Coordinates are in a viewBox of the
 * author's choosing; the SVG scales to the measure it is given.
 *
 * `var(--sb-*)` works inside an SVG attribute because those are real custom
 * properties on the document root — unlike the `--color-*` names Tailwind
 * resolves at build time, which is why the frames never use them (I16).
 */

export type Tone = 'paper' | 'accent' | 'mark' | 'ink';

const FILL: Record<Tone, string> = {
  paper: 'var(--sb-paper)',
  accent: 'var(--sb-accent-t)',
  mark: 'var(--sb-mark-t)',
  ink: 'var(--sb-ink)',
};

const STROKE: Record<Tone, string> = {
  paper: 'var(--sb-line)',
  accent: 'var(--sb-accent)',
  mark: 'var(--sb-mark)',
  ink: 'var(--sb-ink)',
};

const TEXT: Record<Tone, string> = {
  paper: 'var(--sb-ink)',
  accent: 'var(--sb-accent-ink)',
  mark: 'var(--sb-mark-ink)',
  ink: 'var(--sb-paper)',
};

const SANS = 'var(--font-sb-sans)';
const MONO = 'var(--font-sb-mono)';

export function Diagram({
  width,
  height,
  title,
  children,
}: {
  /** The viewBox, which is also the largest size the drawing takes on the page. */
  width: number;
  height: number;
  /** Read out to a screen reader, and the figure's accessible name. */
  title: string;
  children: ReactNode;
}) {
  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      width="100%"
      style={{ maxWidth: width, height: 'auto', display: 'block' }}
      role="img"
      aria-label={title}
      fontFamily={SANS}
    >
      <defs>
        <marker
          id="board-arrow-head"
          viewBox="0 0 10 10"
          refX="9"
          refY="5"
          markerWidth="7"
          markerHeight="7"
          orient="auto-start-reverse"
        >
          <path d="M 0 0 L 10 5 L 0 10 z" fill="var(--sb-ink-2)" />
        </marker>
      </defs>
      {children}
    </svg>
  );
}

/** A named box, with optional lines of detail under the name. */
export function Box({
  x,
  y,
  w,
  h,
  title,
  lines = [],
  tone = 'paper',
  mono = false,
}: {
  x: number;
  y: number;
  w: number;
  h: number;
  title: string;
  lines?: string[];
  tone?: Tone;
  /** Set the detail lines in the mono face: column names, ids, addresses. */
  mono?: boolean;
}) {
  const padding = 10;
  return (
    <g>
      <rect
        x={x}
        y={y}
        width={w}
        height={h}
        rx={6}
        fill={FILL[tone]}
        stroke={STROKE[tone]}
        strokeWidth={1}
      />
      <text
        x={x + padding}
        y={y + padding + 11}
        fontSize={12}
        fontWeight={700}
        fill={TEXT[tone]}
      >
        {title}
      </text>
      {lines.map((line, index) => (
        <text
          key={`${line}-${index}`}
          x={x + padding}
          y={y + padding + 11 + 15 * (index + 1)}
          fontSize={10.5}
          fontFamily={mono ? MONO : SANS}
          fill={tone === 'ink' ? 'var(--sb-paper)' : 'var(--sb-ink-2)'}
        >
          {line}
        </text>
      ))}
    </g>
  );
}

/** A straight or elbowed arrow between two points, with a label at its middle. */
export function Arrow({
  from,
  to,
  label,
  dashed = false,
  /** Route through this point instead of drawing a straight line. */
  via,
}: {
  from: [number, number];
  to: [number, number];
  label?: string;
  dashed?: boolean;
  via?: [number, number];
}) {
  const points = via ? [from, via, to] : [from, to];
  const d = points
    .map(([px, py], index) => `${index === 0 ? 'M' : 'L'} ${px} ${py}`)
    .join(' ');
  const middle = via ?? [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2];
  return (
    <g>
      <path
        d={d}
        fill="none"
        stroke="var(--sb-ink-2)"
        strokeWidth={1.25}
        strokeDasharray={dashed ? '4 3' : undefined}
        markerEnd="url(#board-arrow-head)"
      />
      {label ? (
        <text
          x={middle[0]}
          y={middle[1] - 5}
          fontSize={10}
          textAnchor="middle"
          fill="var(--sb-ink-2)"
          stroke="var(--sb-paper)"
          strokeWidth={3}
          paintOrder="stroke"
        >
          {label}
        </text>
      ) : null}
    </g>
  );
}

/** A free label: a lane name, a note beside a box. */
export function Label({
  x,
  y,
  text,
  tone = 'paper',
  anchor = 'start',
  mono = false,
}: {
  x: number;
  y: number;
  text: string;
  tone?: Tone;
  anchor?: 'start' | 'middle' | 'end';
  mono?: boolean;
}) {
  return (
    <text
      x={x}
      y={y}
      fontSize={mono ? 10 : 10.5}
      fontFamily={mono ? MONO : SANS}
      textAnchor={anchor}
      fill={tone === 'paper' ? 'var(--sb-ink-3)' : TEXT[tone]}
      letterSpacing={mono ? undefined : 0.4}
    >
      {text}
    </text>
  );
}

/** A dashed region grouping boxes, named at its top-left. */
export function Lane({
  x,
  y,
  w,
  h,
  title,
}: {
  x: number;
  y: number;
  w: number;
  h: number;
  title: string;
}) {
  return (
    <g>
      <rect
        x={x}
        y={y}
        width={w}
        height={h}
        rx={8}
        fill="none"
        stroke="var(--sb-line)"
        strokeDasharray="5 4"
      />
      <text
        x={x + 10}
        y={y + 15}
        fontSize={9.5}
        fontFamily={MONO}
        letterSpacing={1}
        fill="var(--sb-ink-3)"
      >
        {title.toUpperCase()}
      </text>
    </g>
  );
}
