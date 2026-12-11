import { BOARD_APPS } from '../catalog/catalog';
import { isBoardSizeId } from '../../sizes';
import type {
  BoardAppId,
  BoardScreenState,
  BoardSizeId,
  BoardTheme,
  CalloutMode,
} from '../../types';

/**
 * The address of a view: `#/example/home/home?size=phone&theme=dark&changes=1`.
 *
 * Hash-based so the built site is one file that works from any path, including
 * inside an artifact. Every control in the toolbar is a parameter, so a link
 * says exactly what to look at.
 */
export type BoardRoute = {
  app: BoardAppId;
  area?: string;
  screen?: string;
  size?: BoardSizeId;
  theme?: BoardTheme;
  state?: BoardScreenState;
  changes?: boolean;
  proposal?: string;
  view?: 'mock' | 'capture';
  /**
   * A requirement on a spec page: `?req=B3`.
   *
   * Its own parameter rather than a fragment, because the hash is already the
   * address — `#/example/specs/40?req=B3` is the page and the line on it,
   * and a citation pasted into a session opens exactly that.
   */
  req?: string;
  /**
   * Whether the overlay is drawn. The frame behaves either way.
   *
   * `on` is the default and stays out of the address, the way `mock` does —
   * a link should carry what is unusual about a view, not restate its
   * defaults.
   */
  callouts?: CalloutMode;
  /** The region picked on the screen: `?callout=tab-bar`. */
  callout?: string;
  /**
   * The drawing's frame alone, at its own size and scale 1, with none of the
   * board around it: `?frame=1`. What a drawing image is taken of
   * so the board's own chrome never reaches a
   * drawing's pixels.
   */
  frame?: boolean;
  /** At `?frame=1`: the app, size and theme exactly as the address names them, before any fallback. */
  asked?: { app?: string; size?: string; theme?: string };
};

/**
 * Read the app ids from the registry so each configured app is reachable by URL.
 */
const APPS: BoardAppId[] = BOARD_APPS.map((app) => app.id);
const THEMES: BoardTheme[] = ['light', 'dark'];
const STATES: BoardScreenState[] = ['default', 'loading', 'empty', 'error'];
const CALLOUT_MODES: CalloutMode[] = ['off', 'on'];

function oneOf<T extends string>(
  values: readonly T[],
  value: string | null,
): T | undefined {
  return value !== null && (values as readonly string[]).includes(value)
    ? (value as T)
    : undefined;
}

export function parseBoardRoute(hash: string): BoardRoute {
  const trimmed = hash.replace(/^#/, '');
  const [pathPart, queryPart = ''] = trimmed.split('?');
  const segments = pathPart.split('/').filter(Boolean);
  const params = new URLSearchParams(queryPart);
  const app = oneOf(APPS, segments[0] ?? null) ?? APPS[0] ?? '';
  const sizeParam = params.get('size');
  const view = params.get('view');
  return {
    app,
    area: segments[1],
    screen: segments[2],
    size: sizeParam && isBoardSizeId(sizeParam) ? sizeParam : undefined,
    theme: oneOf(THEMES, params.get('theme')),
    state: oneOf(STATES, params.get('state')),
    changes: params.get('changes') === '1' ? true : undefined,
    proposal: params.get('proposal') ?? undefined,
    req: params.get('req') ?? undefined,
    callouts: oneOf(CALLOUT_MODES, params.get('callouts')),
    callout: params.get('callout') ?? undefined,
    view: view === 'capture' ? 'capture' : view === 'mock' ? 'mock' : undefined,
    frame: params.get('frame') === '1' ? true : undefined,
    // At ?frame=1, what the address names as it is, known or not, so the frame refuses what it cannot draw (REV-D B2).
    ...(params.get('frame') === '1'
      ? {
          asked: {
            app: segments[0],
            size: sizeParam ?? undefined,
            theme: params.get('theme') ?? undefined,
          },
        }
      : {}),
  };
}

/**
 * A document page's canonical address.
 *
 * A note's frames follow the theme, so a note carries the theme it is drawn
 * in. A spec, a questions page or a reference has no theme of its own, but
 * keeps the one the viewer arrived with, so going back to a screen from one
 * does not drop the board to the app's default.
 */
export function documentRoute({
  app,
  area,
  screen,
  req,
  isNote,
  noteTheme,
  arrivedTheme,
  supportedThemes,
}: {
  app: BoardAppId;
  area: string;
  screen: string;
  req?: string;
  isNote: boolean;
  noteTheme: BoardTheme;
  arrivedTheme?: BoardTheme;
  /** The app's themes; an arrival theme it cannot draw is dropped. */
  supportedThemes: readonly BoardTheme[];
}): BoardRoute {
  return {
    app,
    area,
    screen,
    theme: isNote
      ? noteTheme
      : arrivedTheme && supportedThemes.includes(arrivedTheme)
        ? arrivedTheme
        : undefined,
    req,
  };
}

export function buildBoardHash(route: BoardRoute): string {
  const path = [route.app, route.area, route.screen].filter(Boolean).join('/');
  const params = new URLSearchParams();
  if (route.size) params.set('size', route.size);
  if (route.theme) params.set('theme', route.theme);
  if (route.state && route.state !== 'default')
    params.set('state', route.state);
  if (route.changes) params.set('changes', '1');
  if (route.proposal) params.set('proposal', route.proposal);
  if (route.req) params.set('req', route.req);
  // `off` is the default now, so `on` is the value worth carrying. Writing
  // the default instead would strip the parameter the moment a reviewer
  // turned the overlay on, which is what happened.
  if (route.callouts === 'on') params.set('callouts', 'on');
  if (route.callout) params.set('callout', route.callout);
  if (route.view && route.view !== 'mock') params.set('view', route.view);
  if (route.frame) params.set('frame', '1');
  const query = params.toString();
  return `#/${path}${query ? `?${query}` : ''}`;
}
