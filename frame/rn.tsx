import { clsx, type ClassValue } from 'clsx';
import {
  createContext,
  useContext,
  type CSSProperties,
  type ReactNode,
} from 'react';
import { twMerge } from 'tailwind-merge';

/**
 * React Native's two building blocks, as web elements.
 *
 * `V` is a View: a column flexbox that clips nothing and grows only when told
 * to. `T` is a Text: a block of type with no margin. A screen written with
 * these accepts the same class strings the Expo component carries, which is
 * what makes a drawing cheap to keep honest.
 */
/**
 * The app's own `cn`, and for the same reason.
 *
 * A plain join leaves conflicting utilities to stylesheet order, so
 * `CardContent`'s `p-6 pt-0` beat a caller's `p-5` and every card in the
 * catalog lost its top padding — the opposite of what the app renders, where
 * tailwind-merge drops the loser. Merging the same way as the rendered app
 * lets a class string copied out of a component mean the same thing here.
 */
export function cn(...parts: ClassValue[]): string {
  return twMerge(clsx(parts));
}

type ViewProps = {
  className?: string;
  style?: CSSProperties;
  children?: ReactNode;
  testID?: string;
  title?: string;
};

export function V({ className, style, children, testID, title }: ViewProps) {
  return (
    <div
      className={cn('rn-view', className)}
      style={style}
      data-testid={testID}
      title={title}
    >
      {children}
    </div>
  );
}

type TextProps = {
  className?: string;
  style?: CSSProperties;
  children?: ReactNode;
  numberOfLines?: number;
};

/**
 * Whether a `T` is already inside another one.
 *
 * React Native lays a nested `Text` inline inside its parent — that is how a
 * fraction like `3` over `/8` is one line with two sizes. Emitting every `T`
 * as a block made each nested run start a new line, so a composition the app
 * writes as one sentence broke into several. A root `T` stays a block; a
 * nested one is a span.
 */
const NestedTextContext = createContext(false);

/**
 * React Native and the DOM disagree about a bare number here.
 *
 * `lineHeight: 24` is 24 points in React Native, and a *ratio* in CSS —
 * React leaves `line-height` unitless because that is legal CSS. A drawing
 * ported straight from a component therefore asked for a line box a hundred
 * times too tall, which pushed a projector scene entirely below its own frame
 * while rendering no error at all. Numbers are points here, as they are in the
 * app; a string passes through untouched, so a deliberate ratio still works.
 */
function toRnStyle(style?: CSSProperties): CSSProperties | undefined {
  if (!style || typeof style.lineHeight !== 'number') return style;
  return { ...style, lineHeight: `${style.lineHeight}px` };
}

export function T({ className, style, children, numberOfLines }: TextProps) {
  const nested = useContext(NestedTextContext);
  const clamp: CSSProperties | undefined = numberOfLines
    ? {
        display: '-webkit-box',
        WebkitLineClamp: numberOfLines,
        WebkitBoxOrient: 'vertical',
        overflow: 'hidden',
      }
    : undefined;
  const Tag = nested ? 'span' : 'div';
  const resolved = toRnStyle(style);
  return (
    <NestedTextContext.Provider value>
      <Tag
        className={cn(nested ? 'rn-text-inline' : 'rn-text', className)}
        style={clamp ? { ...clamp, ...resolved } : resolved}
      >
        {children}
      </Tag>
    </NestedTextContext.Provider>
  );
}
