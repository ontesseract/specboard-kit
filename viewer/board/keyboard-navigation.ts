import { BOARD_APPS, orderedAreas, resolveScreen } from '../catalog/catalog';
import { documentAreas } from './document-areas';
import type {
  AppCatalog,
  BoardScreenState,
  BoardSizeId,
  BoardTheme,
} from '../../types';
import type { BoardRoute } from './route';

export type NavDirection = 'left' | 'right' | 'up' | 'down';

export type NavTarget = { area: string; screen: string };

/**
 * What a keystroke asks for.
 *
 * Paired keys step and stop at the ends, the way the arrows walk the rail and
 * the strip. A single key cycles, because it is the only way that key can
 * reach every value.
 */
export type NavCommand =
  | { kind: 'screen'; step: -1 | 1 }
  | { kind: 'area'; step: -1 | 1 }
  | { kind: 'app'; step: -1 | 1 }
  | { kind: 'size'; step: -1 | 1 }
  | { kind: 'theme' }
  | { kind: 'state' }
  | { kind: 'view' };

export const KEY_COMMANDS: Record<string, NavCommand> = {
  ArrowLeft: { kind: 'screen', step: -1 },
  ArrowRight: { kind: 'screen', step: 1 },
  ArrowUp: { kind: 'area', step: -1 },
  ArrowDown: { kind: 'area', step: 1 },
  '[': { kind: 'app', step: -1 },
  ']': { kind: 'app', step: 1 },
  ',': { kind: 'size', step: -1 },
  '.': { kind: 'size', step: 1 },
  t: { kind: 'theme' },
  s: { kind: 'state' },
  c: { kind: 'view' },
};

/** What the viewer is showing, which is all a command needs to answer. */
export type ViewState = {
  app: AppCatalog;
  areaId: string;
  screenId: string;
  /** The states the screen on show lists, in the order its record gives them. */
  states: BoardScreenState[];
  /**
   * The sizes the screen on show supports, in the order it offers them — the
   * same list the Size control paints. A record may narrow it: a projector
   * offers `stage` and `desktop` only, and stepping the app's whole list would
   * move to sizes the viewer immediately normalizes away.
   */
  sizes: readonly BoardSizeId[];
  sizeId: BoardSizeId;
  theme: BoardTheme;
  state: BoardScreenState;
  view: 'mock' | 'capture';
};

/**
 * One row of the rail, whatever it holds.
 *
 * The rail lists document areas above route areas, and the arrows have to walk
 * exactly what it renders — the same reason `orderedAreas` exists. A document
 * area's entries are specs or a questions page; a route area's are screens.
 * Both are a list of ids with a landing place, which is all the walk needs.
 */
type NavArea = { id: string; entries: string[]; landing: string };

function navAreas(app: AppCatalog): NavArea[] {
  return [
    ...documentAreas(app).map((area) => ({
      id: area.id,
      entries: area.entries.map((entry) => entry.id),
      landing: area.entries[0]?.id ?? '',
    })),
    ...orderedAreas(app).map((area) => ({
      id: area.id,
      entries: area.screens.map((screen) => screen.id),
      landing: resolveScreen(app, area.id).screen.id,
    })),
  ];
}

/** Step within a list and stop at its ends, rather than wrapping round. */
function clampStep<T>(items: readonly T[], current: T, step: number): T | null {
  const index = items.indexOf(current);
  if (index < 0) return null;
  const next = index + step;
  if (next < 0 || next >= items.length) return null;
  return items[next];
}

/** Step within a list and wrap, for a single key that has to reach every value. */
function cycle<T>(items: readonly T[], current: T, step = 1): T | null {
  if (items.length < 2) return null;
  const index = items.indexOf(current);
  if (index < 0) return null;
  return items[(index + step + items.length) % items.length];
}

/**
 * Where an arrow key lands.
 *
 * Left and right walk the strip — the screens of the area on show — and stop
 * at its ends rather than spilling into the next area, so the two axes stay
 * the two axes: a row is an area, and moving between rows is the other key.
 *
 * Up and down walk the rail, and land on the screen the rail's own click
 * lands on: the area's first drawn screen, or its first screen when nothing
 * in it is drawn yet.
 *
 * Returns null when there is nowhere to go, which is how the caller knows to
 * leave the keystroke alone.
 */
export function stepView(
  app: AppCatalog,
  areaId: string,
  screenId: string,
  direction: NavDirection,
): NavTarget | null {
  // The rail's order, not the catalog's array order, or up and down disagree
  // with what is on screen.
  const areas = navAreas(app);
  const areaIndex = areas.findIndex((candidate) => candidate.id === areaId);
  if (areaIndex < 0) return null;

  if (direction === 'left' || direction === 'right') {
    const area = areas[areaIndex];
    const entryIndex = area.entries.indexOf(screenId);
    if (entryIndex < 0) return null;
    const next = entryIndex + (direction === 'right' ? 1 : -1);
    if (next < 0 || next >= area.entries.length) return null;
    return { area: area.id, screen: area.entries[next] };
  }

  const nextAreaIndex = areaIndex + (direction === 'down' ? 1 : -1);
  if (nextAreaIndex < 0 || nextAreaIndex >= areas.length) return null;
  const target = areas[nextAreaIndex];
  return { area: target.id, screen: target.landing };
}

/**
 * The route change a command asks for, or null when there is none to make —
 * an end of a list, or a control with only one value, like the theme of an app
 * that ships a single colour scheme.
 */
export function applyCommand(
  command: NavCommand,
  view: ViewState,
): Partial<BoardRoute> | null {
  switch (command.kind) {
    case 'screen':
    case 'area': {
      const direction: NavDirection =
        command.kind === 'screen'
          ? command.step === 1
            ? 'right'
            : 'left'
          : command.step === 1
            ? 'down'
            : 'up';
      const target = stepView(view.app, view.areaId, view.screenId, direction);
      if (!target) return null;
      // A state, a proposal and its overlay all belong to the screen being
      // left behind, so none of them follows the move.
      return {
        area: target.area,
        screen: target.screen,
        state: undefined,
        proposal: undefined,
        changes: undefined,
        // A requirement belongs to the spec it was picked on; carrying `req`
        // onto the next document would select whatever line there happens to
        // share its id. A region id is the same: unique within a record, not
        // across them, and the zoomed wheel names a `wheel` region too.
        req: undefined,
        callout: undefined,
      };
    }
    case 'app': {
      const ids = BOARD_APPS.map((candidate) => candidate.id);
      const next = clampStep(ids, view.app.id, command.step);
      if (next === null) return null;
      // Nothing about one app's view describes another's, so the whole address
      // resets to that app's own defaults.
      return {
        app: next,
        area: undefined,
        screen: undefined,
        size: undefined,
        theme: undefined,
        state: undefined,
        proposal: undefined,
        changes: undefined,
        view: undefined,
        callouts: undefined,
        callout: undefined,
      };
    }
    case 'size': {
      const next = clampStep(view.sizes, view.sizeId, command.step);
      return next === null ? null : { size: next };
    }
    case 'theme': {
      const next = cycle(view.app.themes, view.theme);
      return next === null ? null : { theme: next };
    }
    case 'state': {
      const next = cycle(view.states, view.state);
      // A proposal's changes are drawn against a state; stepping the state
      // keeps both, since the overlay is about the screen and not the state.
      return next === null ? null : { state: next };
    }
    case 'view':
      return { view: view.view === 'mock' ? 'capture' : 'mock' };
  }
}

/**
 * Whether a keystroke is the viewer's to take.
 *
 * A modifier means the browser's shortcut, and a field means the person is
 * typing — neither is a request to change what is on the stage.
 */
export function readKeystroke(event: {
  key: string;
  metaKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  target: EventTarget | null;
}): NavCommand | null {
  if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey)
    return null;
  const command = KEY_COMMANDS[event.key];
  if (!command) return null;
  const target = event.target as HTMLElement | null;
  if (target?.isContentEditable) return null;
  if (target && /^(input|textarea|select)$/i.test(target.tagName)) return null;
  return command;
}
