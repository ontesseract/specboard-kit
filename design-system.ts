import type { AppCatalog, AppTokens, BoardShell, BoardSizeId, BoardTheme } from './types';

/*
 * A design system is its own record. The board stores it per project
 * (src/server/design-systems.ts); a build takes it from there or from a JSON
 * file in the repo, and compiles each one to its own stylesheet, scoped to the
 * frames drawn in it (build.mjs). So two systems in one board can define
 * different classes, not only different colours.
 *
 * A record is data: it holds no code, so a drawing's own shell components stay
 * in the repo that draws them, and `shell` is what the frame needs to know.
 */

export type DesignSystemFontFace = {
  family: string;
  /** A `data:` URI: the frame loads nothing from anywhere but Google Fonts. */
  src: string;
  weight?: string;
  style?: string;
};

export type DesignSystemFonts = {
  /** The stack a frame's text uses (`--font-app`). */
  sans?: string;
  /** The monospace stack (`--a-font-mono`). */
  mono?: string;
  /** Google Fonts stylesheets, the one outside host the sandbox admits. */
  stylesheets?: string[];
  faces?: DesignSystemFontFace[];
};

export type DesignSystemShell = {
  /** Draw the device's status bar and home indicator. False for a browser app. */
  deviceChrome?: boolean;
  /** Pixels per rem at every size; absent means each size's own. */
  remBasis?: number;
  /** The navigation the system's apps show; `none` for full-bleed screens. */
  navigation?: BoardShell | 'none';
};

export type DesignSystem = {
  id: string;
  name: string;
  /**
   * `shadcn`: the semantic names (`background`, `card-foreground`, `ring`…) map
   * to the Tailwind colours of the same name. `custom`: only what `css` defines.
   */
  contract: 'shadcn' | 'custom';
  /** Token values per theme, by name without a prefix: `background`, `radius`. */
  tokens: Record<BoardTheme, Record<string, string>>;
  /** Extra Tailwind CSS: `@theme`, `@utility`, `@custom-variant`, `@plugin`. */
  css?: string;
  fonts?: DesignSystemFonts;
  /** The sizes the system supports, in toolbar order. */
  sizes: BoardSizeId[];
  shell?: DesignSystemShell;
  /** Where its tokens came from, so `sb design-system import` can pull again. */
  source?: string;
};

/** The variables a frame sets, per theme. Each token `x` is `--a-x`. */
export function designSystemFrameTokens(system: DesignSystem): AppTokens {
  const fonts: Record<string, string> = {
    ...(system.fonts?.sans ? { '--font-app': system.fonts.sans } : {}),
    ...(system.fonts?.mono ? { '--a-font-mono': system.fonts.mono } : {}),
  };
  const theme = (values: Record<string, string>) => ({ ...fonts, ...Object.fromEntries(Object.entries(values).map(([name, value]) => [`--a-${name}`, value])) });
  return { light: theme(system.tokens.light), dark: theme(system.tokens.dark) };
}

/** The token values by name, for what's drawn outside CSS (SVG fills). */
export function designSystemColors(system: DesignSystem): Record<BoardTheme, Record<string, string>> {
  return system.tokens;
}

/**
 * An app drawn in this system: the record's tokens, its sizes where the app
 * draws them, and its shell. An app can draw fewer sizes than its system
 * supports, never more.
 */
export function applyDesignSystem(app: AppCatalog, system: DesignSystem): AppCatalog {
  const sizes = app.sizes.filter((size) => system.sizes.includes(size));
  return {
    ...app,
    tokens: designSystemFrameTokens(system),
    sizes: sizes.length ? sizes : system.sizes,
    deviceChrome: system.shell?.deviceChrome ?? app.deviceChrome,
    remBasis: system.shell?.remBasis ?? app.remBasis,
  };
}
