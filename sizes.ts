import type { BoardShell, BoardSize, BoardSizeId } from './types';

/**
 * The default shell switches from docked tabs to a sidebar at this width.
 */
export const MOBILE_BREAKPOINT = 768;

/** The content column the shell caps at on wide screens. */
export const MAX_CONTENT_WIDTH = 900;

/** The docked tab bar's content height; the safe-area inset sits under it. */
export const DOCKED_TAB_BAR_CONTENT_HEIGHT = 64;

export function shellForWidth(width: number): BoardShell {
  // Strict: a 768-point window is regular and gets the sidebar.
  return width < MOBILE_BREAKPOINT ? 'tabs' : 'sidebar';
}

const NATIVE_REM = 14;
const WEB_REM = 16;

export const BOARD_SIZES: Record<BoardSizeId, BoardSize> = {
  phone: {
    id: 'phone',
    label: 'Phone 390',
    width: 390,
    height: 844,
    shell: shellForWidth(390),
    remBasis: NATIVE_REM,
    safeTop: 59,
    safeBottom: 34,
    radius: 44,
    device: 'phone',
  },
  /**
   * The small phone, drawn small.
   *
   * It is 89% of the 390's height and 96% of its width, and the only reason it
   * is in the set is to show what stops fitting — so it borrows the 390's
   * scale rather than filling the stage on its own terms. Scaled to fit like
   * everything else, the two phones were indistinguishable and the size
   * answered nothing.
   */
  'phone-se': {
    id: 'phone-se',
    label: 'SE 375',
    width: 375,
    height: 667,
    shell: shellForWidth(375),
    remBasis: NATIVE_REM,
    safeTop: 20,
    safeBottom: 0,
    radius: 18,
    device: 'phone',
    scaleAs: 'phone',
  },
  tablet: {
    id: 'tablet',
    label: 'iPad 820',
    width: 820,
    height: 1180,
    shell: shellForWidth(820),
    remBasis: NATIVE_REM,
    safeTop: 24,
    safeBottom: 20,
    radius: 22,
    device: 'tablet',
  },
  'tablet-landscape': {
    id: 'tablet-landscape',
    label: 'iPad 1180',
    width: 1180,
    height: 820,
    shell: shellForWidth(1180),
    remBasis: NATIVE_REM,
    safeTop: 24,
    safeBottom: 20,
    radius: 22,
    device: 'tablet',
  },
  desktop: {
    id: 'desktop',
    label: 'Desktop 1440',
    width: 1440,
    height: 900,
    shell: shellForWidth(1440),
    remBasis: WEB_REM,
    safeTop: 0,
    safeBottom: 0,
    radius: 10,
    device: 'desktop',
  },
  /**
   * A projector or a television: 16:9, and nothing else in the set is.
   *
   * The widest desktop frame is 1.6:1, so a screen meant to fill a room was
   * being judged inside a letterbox. A stage has no chrome and nothing that
   * scrolls; what it has is distance, which is why its type runs several times
   * larger than anywhere else.
   */
  stage: {
    id: 'stage',
    label: 'Stage 1920',
    width: 1920,
    height: 1080,
    shell: shellForWidth(1920),
    remBasis: WEB_REM,
    safeTop: 0,
    safeBottom: 0,
    radius: 6,
    device: 'desktop',
  },
  /**
   * An LED wall or a lobby strip: 32:9, twice a stage laid side by side.
   *
   * A venue's wide outputs get their own layout, with the
   * headline beside the content rather than above it, and a 16:9 frame cannot
   * show whether that layout holds.
   */
  wall: {
    id: 'wall',
    label: 'Wall 3840',
    width: 3840,
    height: 1080,
    shell: shellForWidth(3840),
    remBasis: WEB_REM,
    safeTop: 0,
    safeBottom: 0,
    radius: 6,
    device: 'desktop',
  },
  /**
   * A portrait LED column beside a stage: a stage turned on its side.
   *
   * Like the stage and the wall it has no pointer and no chrome. It is in the
   * set for the portrait layout, where everything stacks.
   */
  column: {
    id: 'column',
    label: 'Column 1080',
    width: 1080,
    height: 1920,
    shell: shellForWidth(1080),
    remBasis: WEB_REM,
    safeTop: 0,
    safeBottom: 0,
    radius: 6,
    device: 'desktop',
  },
};

export const BOARD_SIZE_IDS = Object.keys(BOARD_SIZES) as BoardSizeId[];

export function isBoardSizeId(value: string): value is BoardSizeId {
  // `in` walks the prototype, so `toString` and `constructor` would answer
  // true and the viewer would read a function where a size belongs.
  return Object.hasOwn(BOARD_SIZES, value);
}

/**
 * The box a size is scaled against: its reference when it names one, itself
 * otherwise.
 *
 * Callers scale by this and lay out by the size's own points, which is what
 * makes a smaller size look smaller instead of merely being labelled so.
 */
export function scaleReference(size: BoardSize): BoardSize {
  return size.scaleAs ? BOARD_SIZES[size.scaleAs] : size;
}
