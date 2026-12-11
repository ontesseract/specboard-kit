import type {
  AppCatalog,
  Area,
  AreaGroup,
  BoardAppId,
  BoardTheme,
  ScreenRecord,
} from '../../types';
// The config names the registry of apps included in the bundle.
import { BOARD_APPS as REGISTERED, BOARD_APP_AREAS, BOARD_APP_COLORS as COLORS } from 'virtual:board-apps';
import { BOARD_DESIGN_SYSTEMS } from 'virtual:board-design-systems';

import { applyDesignSystem, designSystemColors } from '../../design-system';

// An app without a design system supplies its own tokens, sizes and shell.
const systemOf = (app: AppCatalog) => (app.designSystem ? BOARD_DESIGN_SYSTEMS[app.designSystem] : undefined);
export const BOARD_APPS: AppCatalog[] = REGISTERED.map((app: AppCatalog) => {
  const system = systemOf(app);
  return system ? applyDesignSystem(app, system) : app;
});

/** The project area an app draws: its id, unless the registry says otherwise. */
export function appArea(id: BoardAppId): string {
  return (BOARD_APP_AREAS as Partial<Record<BoardAppId, string>>)[id] ?? id;
}

/** The first app (in the board's order) that draws one of these project areas. */
export function appForAreas(areas: string[]): BoardAppId | null {
  const set = new Set(areas);
  const areaOf = BOARD_APP_AREAS as Partial<Record<BoardAppId, string>>;
  return BOARD_APPS.find((a) => set.has(areaOf[a.id] ?? a.id))?.id ?? null;
}
/** Each registry's colours cover exactly its own apps, the ones in BOARD_APPS. */
export const BOARD_APP_COLORS: Record<BoardAppId, Record<BoardTheme, Record<string, string>>> = {
  ...Object.fromEntries(BOARD_APPS.flatMap((app) => {
    const system = systemOf(app);
    return system ? [[app.id, designSystemColors(system)]] : [];
  })),
  ...(COLORS as Record<BoardAppId, Record<BoardTheme, Record<string, string>>>),
};

/**
 * The order the rail shows areas in, and therefore the order the arrow keys
 * walk them.
 *
 * The pages come first because that is the order the work happens in; the
 * route areas follow in the order a user meets them. This lived in the rail
 * until the arrows disagreed with it: they were walking each catalog's raw
 * array, so an app that happened to list a stack area before its workspace
 * jumped to the stack while the rail showed the workspace above it. One
 * ordering, used by both.
 */
export const AREA_GROUP_ORDER: AreaGroup[] = [
  'proposed',
  'patterns',
  'reference',
  'entry',
  'tabs',
  'workspace',
  'stack',
  'sheets',
];

/** An app's areas in the order they are shown, grouped and stable within a group. */
export function orderedAreas(app: AppCatalog): Area[] {
  const grouped = AREA_GROUP_ORDER.flatMap((group) =>
    app.areas.filter((area) => area.group === group),
  );
  // Anything whose group is missing from the order above would otherwise
  // vanish from the rail; keep it visible at the end rather than silently.
  const trailing = app.areas.filter((area) => !grouped.includes(area));
  return [...grouped, ...trailing];
}

export function getApp(id: BoardAppId): AppCatalog {
  return BOARD_APPS.find((app) => app.id === id) ?? BOARD_APPS[0];
}

export type ScreenSelection = { area: Area; screen: ScreenRecord };

/**
 * The screen a route names, or the first drawn screen in the area, or the
 * first drawn screen in the app. A route that names nothing still lands on a
 * drawing.
 */
/**
 * Area groups that hold pages rather than routes.
 *
 * They sort above the route areas because that is the order the work happens
 * in, which is right for the rail and wrong for any question of the form
 * "where does this app start".
 */
export const PAGE_GROUPS: AreaGroup[] = ['proposed', 'patterns', 'reference'];

export function resolveScreen(
  app: AppCatalog,
  areaId?: string,
  screenId?: string,
): ScreenSelection {
  const area = app.areas.find((candidate) => candidate.id === areaId);
  if (area) {
    const screen =
      area.screens.find((candidate) => candidate.id === screenId) ??
      area.screens.find((candidate) => candidate.draw) ??
      area.screens[0];
    return { area, screen };
  }
  // With no area named, land on the app's first screen — not on the first
  // page. The proposed screens, the patterns and the components sheet sort
  // above the route areas because that is the order the work happens in,
  // which is right for the rail and wrong for an opening view: someone who
  // types `#/shop` wants the storefront, not the pattern sheet about it.
  const ordered = orderedAreas(app);
  const screenAreas = ordered.filter(
    (candidate) => !PAGE_GROUPS.includes(candidate.group),
  );
  for (const candidate of [...screenAreas, ...ordered]) {
    const screen = candidate.screens.find((entry) => entry.draw);
    if (screen) return { area: candidate, screen };
  }
  return { area: app.areas[0], screen: app.areas[0].screens[0] };
}

export function countScreens(area: Area): { drawn: number; total: number } {
  return {
    drawn: area.screens.filter((screen) => screen.draw).length,
    total: area.screens.length,
  };
}
