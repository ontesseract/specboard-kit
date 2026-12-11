// The screen manifest: every screen this board draws and the spec lines
// its callouts claim, published beside the board so Spec Board's spec pages
// can say which screens answer for each requirement without opening the board.
//
// The kit runs this module in Node to write manifest.json.
import { appArea, BOARD_APPS } from './catalog/catalog';

export type ManifestScreen = {
  app: string;
  appName: string;
  area: string;
  areaTitle: string;
  screen: string;
  title: string;
  status: string;
  /** The spec files the record names, by repo path (or a board spec's id). */
  specs: { handle: string; path: string }[];
  /** Each callout's claimed lines: the spec's path, the requirement, and the callout. */
  claims: { path: string; req: string; callout: string; title: string; number: number }[];
  /** The tickets its callouts cite by id, for a release ticket with no spec. */
  tickets: string[];
};

const TICKET_ID = /^T-\d{1,6}$/;

export function buildManifest() {
  const screens: ManifestScreen[] = [];
  for (const app of BOARD_APPS) {
    // The record maps each citation handle to its spec file.
    const pathOf = new Map<string, string>();
    for (const area of app.areas) for (const s of area.screens) for (const spec of s.specs) if (!pathOf.has(spec.id)) pathOf.set(spec.id, spec.path);
    for (const note of app.notes ?? []) for (const spec of note.specs ?? []) if (!pathOf.has(spec.id)) pathOf.set(spec.id, spec.path);
    for (const area of app.areas) {
      for (const s of area.screens) {
        if (!s.draw && !s.proposals?.some((p) => p.draw)) continue;
        const claims: ManifestScreen['claims'] = [];
        const tickets = new Set<string>();
        (s.callouts ?? []).forEach((c, i) => {
          for (const citation of c.spec ?? []) {
            if (TICKET_ID.test(citation)) tickets.add(citation);
            const [handle, req] = citation.split('#');
            if (!handle || !req) continue;
            claims.push({ path: pathOf.get(handle) ?? handle, req, callout: c.id, title: c.title, number: i + 1 });
          }
        });
        screens.push({
          app: app.id,
          appName: app.name,
          area: area.id,
          areaTitle: area.title,
          screen: s.id,
          title: s.title,
          status: s.status,
          specs: s.specs.map((x) => ({ handle: x.id, path: x.path })),
          claims,
          tickets: [...tickets],
        });
      }
    }
  }
  return { version: 1 as const, screens };
}

/** The apps with notes or references: each becomes a page, notes-<app>. */
export function buildNotesIndex() {
  return BOARD_APPS.filter((app) => (app.notes?.length ?? 0) + (app.references?.length ?? 0) > 0).map((app) => ({
    app: app.id,
    name: app.name,
    area: appArea(app.id),
    sections: [...(app.notes ?? []).map((n) => ({ id: n.id, title: n.title })), ...(app.references ?? []).map((r) => ({ id: r.id, title: r.title }))],
  }));
}

/** Each app and the design system it's drawn in, so a kit build can check them. */
export function buildAppIndex() {
  return BOARD_APPS.map((app) => ({ id: app.id, designSystem: app.designSystem }));
}

/**
 * Each drawn screen's record and the functions that draw it (T-646). The kit
 * finds where each function is defined and uploads that module and the local
 * files it imports, so an agent without the repo can read the screen.
 */
export function buildScreenRecords() {
  const out: { app: string; area: string; screen: string; title: string; status: string; record: Record<string, unknown>; draws: unknown[] }[] = [];
  for (const app of BOARD_APPS) {
    for (const area of app.areas) {
      for (const s of area.screens) {
        if (!s.draw && !s.proposals?.some((p) => p.draw)) continue;
        const { draw, proposals, ...rest } = s;
        out.push({
          app: app.id,
          area: area.id,
          screen: s.id,
          title: s.title,
          status: s.status,
          record: {
            ...rest,
            appName: app.name,
            areaTitle: area.title,
            group: area.group,
            designSystem: app.designSystem,
            sizes: s.sizes ?? app.sizes,
            proposals: proposals?.map(({ draw: _draw, ...p }) => p),
          },
          // The screen's own drawing first: its module is the entry.
          draws: [draw, ...(proposals ?? []).map((p) => p.draw)].filter(Boolean),
        });
      }
    }
  }
  return out;
}
