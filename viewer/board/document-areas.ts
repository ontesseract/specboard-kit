import { appQuestions, appSpecs } from '../catalog/spec-documents';
import type { AppCatalog } from '../../types';

/**
 * The areas that hold documents rather than screens.
 *
 * Specs and questions are derived from the specs an app's screens cite, not
 * authored in its catalog, so a spec added to a record appears here without
 * anyone listing it twice. Notes and references are authored on the catalog,
 * because nothing else knows about them. None of them are `Area`s: an `Area`
 * holds records with drawings, and these hold pages that have no size of
 * their own.
 *
 * They sort above the route areas because that is the order the work happens
 * in — the scratchpad where a design is argued out, the contract, the
 * questions it leaves open, then the screens that answer for it.
 */
export const DOCUMENT_AREA_IDS = [
  'scratchpad',
  'specs',
  'questions',
  'references',
] as const;

export type DocumentAreaId = (typeof DOCUMENT_AREA_IDS)[number];

export type DocumentEntry = {
  /** The address segment: a spec's slug, or the single questions page. */
  id: string;
  title: string;
  /** A short count shown beside the title in the rail and the list. */
  note?: string;
  /** Amber, the way the strip marks a screen with something open on it. */
  marked?: boolean;
};

export type DocumentArea = {
  id: DocumentAreaId;
  title: string;
  /**
   * What the rail shows beside the title.
   *
   * Not the entry count: Questions is one page holding thirty-five questions,
   * and a bare "1" beside "Specs 11" says the wrong thing about both.
   */
  note: string;
  entries: DocumentEntry[];
};

export function isDocumentAreaId(id: string | undefined): id is DocumentAreaId {
  return (DOCUMENT_AREA_IDS as readonly string[]).includes(id ?? '');
}

/**
 * Inside Spec Board the board holds screens only: specs and their open
 * questions have the shell's Spec pages, and notes and references are Pages,
 * so an address to one is handed to the shell (shell-handoff.ts). Opened on
 * its own, the board still shows them.
 */
let inShell = false;
/** Set once the shell has answered (main.tsx): an ordinary embed keeps its documents. */
export function enterShell() {
  inShell = true;
}

export function documentAreas(app: AppCatalog): DocumentArea[] {
  if (inShell) return [];
  const specs = appSpecs(app);
  const questions = appQuestions(app);

  const areas: DocumentArea[] = [];

  // The scratchpad first: prose, diagrams and screens at every size on one
  // page, which is where a design is argued out before it belongs to a
  // record. Authored on the catalog, since a page that embeds live drawings
  // cannot be derived from anything.
  const notes = app.notes ?? [];
  if (notes.length > 0) {
    areas.push({
      id: 'scratchpad',
      title: 'Scratchpad',
      note: String(notes.length),
      entries: notes.map(({ id, title, note, marked }) => ({
        id,
        title,
        note,
        marked,
      })),
    });
  }

  if (specs.length > 0) {
    areas.push({
      id: 'specs',
      title: 'Specs',
      note: String(specs.length),
      entries: specs.map((spec) => {
        const openHere = spec.sections.find((section) => section.prefix === 'Q')
          ?.requirements.length;
        return {
          id: spec.slug,
          title: `${spec.handle} · ${spec.specTitle}`,
          note: String(spec.requirementCount),
          marked: Boolean(openHere),
        };
      }),
    });
  }

  // One Questions page per app that has specs, whatever the count: the page
  // with nothing on it is the state worth reaching, and a direct address to it
  // must not turn into an ordinary screen the day the last question closes.
  if (specs.length > 0) {
    areas.push({
      id: 'questions',
      title: 'Questions',
      note: `${questions.length} open`,
      entries: [
        {
          id: 'questions',
          title: 'Open questions',
          note: `${questions.length} open`,
          marked: questions.length > 0,
        },
      ],
    });
  }

  // Tables read straight from the app's own data, beside the contracts rather
  // than inside one. Authored in the catalog, because no record cites them:
  // they are what a spec's promises are checked against, not a promise.
  const references = app.references ?? [];
  if (references.length > 0) {
    areas.push({
      id: 'references',
      title: 'References',
      note: String(references.length),
      entries: references.map(({ id, title, note, marked }) => ({
        id,
        title,
        note,
        marked,
      })),
    });
  }

  return areas;
}

export function findDocumentArea(
  app: AppCatalog,
  areaId: string | undefined,
): DocumentArea | undefined {
  return documentAreas(app).find((area) => area.id === areaId);
}
