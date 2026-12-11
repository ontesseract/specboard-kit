import { BOARD_APPS, PAGE_GROUPS } from '../catalog/catalog';
import type {
  AppCatalog,
  BoardScreenState,
  ScreenRecord,
} from '../../types';
import type { BoardRoute } from './route';

/**
 * Where a callout's `goes` entry points.
 *
 * Two shapes, because there are two kinds of somewhere-else on a board. A
 * screen is an area and a record: `learn/learn` inside this app, or
 * `example/learn/learn` from another. A sheet is `sheet:options` — a record
 * in this app whose `presentation` is `sheet`, which the viewer opens over the
 * screen that hosts it rather than navigating away from it.
 *
 * A target that resolves to nothing is a defect the catalog test fails on: a
 * region that claims to go somewhere and does not is worse on a board than a
 * region that claims nothing.
 */
export type CalloutTarget = {
  /** What to show in the panel. */
  label: string;
  /** The route patch that opens it. */
  patch: Partial<BoardRoute>;
};

function findScreen(
  app: AppCatalog,
  screenId: string,
): { area: string; screen: ScreenRecord } | undefined {
  for (const area of app.areas) {
    const screen = area.screens.find((candidate) => candidate.id === screenId);
    if (screen) return { area: area.id, screen };
  }
  return undefined;
}

/**
 * The patch that opens a screen from where the reviewer is.
 *
 * The state carries over when the destination offers it: the options sheet
 * opened from a screen in its `empty` state is that state's options, not the
 * default ones. A destination without that state starts at its own
 * default rather than at an address it would normalise away.
 */
function patchFor(
  screen: ScreenRecord,
  area: string,
  state: BoardScreenState | undefined,
  app?: AppCatalog['id'],
): Partial<BoardRoute> {
  return {
    ...(app ? { app } : {}),
    area,
    screen: screen.id,
    callout: undefined,
    state: state && screen.states.includes(state) ? state : undefined,
    proposal: undefined,
    changes: undefined,
  };
}

/**
 * Where a shell's navigation goes, from where the reviewer is.
 *
 * Three forms of the shell's own: `tab:<area>` is the area's root — the first
 * record in it, which is how every catalog orders an area; `screen:<id>` is a
 * record anywhere in the app; `back` is the current area's root, or from an
 * area whose first record is itself pushed (Journal, Notifications, a post
 * detail) the app's first tab root, and nothing from a tab root itself;
 * `home` is that first tab root, for a shell form that collapses its
 * navigation to a menu control. Anything else is a callout target.
 */
export function resolveWalkTarget(
  app: AppCatalog,
  target: string,
  current: { area: string; screen: string },
  state?: BoardScreenState,
): CalloutTarget | undefined {
  const root = (areaId: string) => {
    const area = app.areas.find((candidate) => candidate.id === areaId);
    const screen = area?.screens[0];
    if (!area || !screen) return undefined;
    return { label: screen.title, patch: patchFor(screen, area.id, state) };
  };

  const home = (): CalloutTarget | undefined => {
    // What the app says, first: an app without a tab bar has to name its own
    // home, because nothing about its record order implies one.
    if (app.home) {
      const [areaId, screenId] = app.home.split('/');
      const area = app.areas.find((candidate) => candidate.id === areaId);
      const screen = area?.screens.find(
        (candidate) => candidate.id === screenId,
      );
      if (area && screen) {
        return { label: screen.title, patch: patchFor(screen, area.id, state) };
      }
    }
    for (const area of app.areas) {
      const tabRoot = area.screens.find(
        (candidate) => candidate.presentation === 'tab-root' && candidate.draw,
      );
      if (tabRoot) {
        return {
          label: tabRoot.title,
          patch: patchFor(tabRoot, area.id, state),
        };
      }
    }
    // Otherwise the first drawn *route*. The proposed screens, the pattern sheets
    // and the reference pages sort above the routes because that is the order
    // the work happens in, and a menu that opened one would leave the app.
    const routes = app.areas.filter(
      (area) => !PAGE_GROUPS.includes(area.group),
    );
    for (const area of [...routes, ...app.areas]) {
      const first = area.screens.find((candidate) => candidate.draw);
      if (first)
        return { label: first.title, patch: patchFor(first, area.id, state) };
    }
    return undefined;
  };

  if (target === 'home') return home();
  if (target === 'back') {
    const resolved = root(current.area);
    if (resolved && resolved.patch.screen !== current.screen) return resolved;
    // On the area's own root. A tab root has nothing behind it; a pushed
    // root — an area that is all pushed screens — came from a tab.
    const here = findScreen(app, current.screen)?.screen;
    if (!here || here.presentation === 'tab-root') return undefined;
    return home();
  }
  if (target.startsWith('tab:')) return root(target.slice('tab:'.length));
  if (target.startsWith('screen:')) {
    const found = findScreen(app, target.slice('screen:'.length));
    if (!found) return undefined;
    return {
      label: found.screen.title,
      patch: patchFor(found.screen, found.area, state),
    };
  }
  return resolveCalloutTarget(app, target, state);
}

export function resolveCalloutTarget(
  app: AppCatalog,
  target: string,
  state?: BoardScreenState,
): CalloutTarget | undefined {
  if (target.startsWith('sheet:')) {
    const found = findScreen(app, target.slice('sheet:'.length));
    if (!found || found.screen.presentation !== 'sheet') return undefined;
    return {
      label: found.screen.title,
      patch: patchFor(found.screen, found.area, state),
    };
  }

  const segments = target.split('/');
  // `area/screen` in this app, or `app/area/screen` across apps. Anything else
  // is not an address.
  if (segments.length !== 2 && segments.length !== 3) return undefined;
  const [appId, areaId, screenId] =
    segments.length === 3 ? segments : [undefined, ...segments];
  const inApp = appId
    ? BOARD_APPS.find((candidate) => candidate.id === appId)
    : app;
  const area = inApp?.areas.find((candidate) => candidate.id === areaId);
  const screen = area?.screens.find((candidate) => candidate.id === screenId);
  if (!inApp || !area || !screen) return undefined;
  return {
    label: appId ? `${inApp.name} · ${screen.title}` : screen.title,
    patch: patchFor(screen, area.id, state, appId ? inApp.id : undefined),
  };
}
