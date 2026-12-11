import { SPEC_DOCUMENTS as initialDocuments } from 'virtual:spec-documents';

import { BOARD_APPS } from './catalog';
import type { AppCatalog, BoardAppId, SpecReference } from '../../types';

export type RequirementPrefix = 'B' | 'I' | 'C' | 'X' | 'Q';

export type SpecRequirement = {
  /**
   * `B1`. Unique within its document, and never reused: a requirement that no
   * longer holds is deleted and its number retired with it, so a gap in the
   * sequence is a deletion and a citation of it fails rather than resolving
   * to a different sentence.
   */
  id: string;
  number: number;
  /** The `###` heading it was written under, when its section has divisions. */
  group?: string;
  /** One paragraph, or several separated by a blank line. */
  text: string;
};

export type SpecSection = {
  heading: string;
  prefix: RequirementPrefix;
  requirements: SpecRequirement[];
};

export type SpecDocument = {
  /** Repo-relative path, which is the key the board holds documents by. */
  path: string;
  title: string;
  status?: string;
  authored?: string;
  validationPath?: string;
  /**
   * The validation document beside this spec, when it points at one.
   *
   * `checked` is the requirement ids its scenarios name — what somebody has
   * written down how to prove. Two documents in the corpus do this today, so
   * the mark is drawn only where one is doing it.
   */
  validation?: {
    path: string;
    status?: string;
    /**
     * The claims its scenarios make, resolved to the spec file and id they
     * name: `specs/catalog.md#B53`.
     * Resolved at build time, so a claim counts however its author spelled
     * the handle.
     */
    cites: string[];
  };
  purpose?: string;
  sections: SpecSection[];
  changeLog: string[];
  requirementCount: number;
};

/**
 * A spec as the board shows it: the parsed document plus the handle the
 * catalog cites it by.
 *
 * The handle lives in the catalog rather than in the document, because it is
 * the citation's shape (`example/40`), not the spec's own name. A document
 * nothing cites has no handle and is reachable only through the app that
 * happens to name it.
 */
export type BoardSpec = SpecDocument & {
  /** `example/40`. */
  handle: string;
  /** The address segment: `40`. */
  slug: string;
  specTitle: string;
};

export const SECTION_LABEL: Record<RequirementPrefix, string> = {
  B: 'Behaviors',
  I: 'Invariants',
  C: 'Constraints',
  X: 'Exclusions',
  Q: 'Open Questions',
};

/**
 * A citation of an area rather than a spec.
 *
 * A README can point to a group of specs. Show the citation on the screen
 * record and leave it out of the Specs area, which lists individual specs.
 */
export function isAreaCitation(reference: SpecReference): boolean {
  return /(^|\/)README\.md$/.test(reference.path);
}

function specReferences(app: AppCatalog): SpecReference[] {
  const byId = new Map<string, SpecReference>();
  for (const area of app.areas) {
    for (const screen of area.screens) {
      for (const spec of screen.specs) {
        if (!byId.has(spec.id)) byId.set(spec.id, spec);
      }
    }
  }
  // A note argues against specs too, and may do so before any screen is drawn
  // against them — the contract is written first, the note argues the screens
  // out, the records follow. Its citations have to resolve in the meantime.
  for (const note of app.notes ?? []) {
    for (const spec of note.specs ?? []) {
      if (!byId.has(spec.id)) byId.set(spec.id, spec);
    }
  }
  return [...byId.values()].sort((a, b) =>
    a.id.localeCompare(b.id, undefined, { numeric: true }),
  );
}

/**
 * The address segment for a handle.
 *
 * `example/40` is reached at `40`, which is what a person says out loud.
 * Two of an app's specs can collide there — `shared/ui` and `example/ui`
 * both end in `ui` — and then both fall back to the whole handle, so a link
 * never resolves to the wrong document.
 */
export function specSlugs(handles: readonly string[]): Map<string, string> {
  const tails = new Map<string, number>();
  for (const handle of handles) {
    const tail = handle.slice(handle.lastIndexOf('/') + 1);
    tails.set(tail, (tails.get(tail) ?? 0) + 1);
  }
  return new Map(
    handles.map((handle) => {
      const tail = handle.slice(handle.lastIndexOf('/') + 1);
      return [
        handle,
        (tails.get(tail) ?? 0) > 1 ? handle.replace(/\//g, '-') : tail,
      ];
    }),
  );
}

const SPECS_BY_APP = new Map<BoardAppId, BoardSpec[]>();
/*
 * The corpus is fetched once, after sign-in, and handed in below. A hot update
 * of the catalog re-runs this module, which would put back the empty registry
 * a hosted or dev client bundle starts with — every spec and question gone
 * from the rail, and the open spec page "missing", so the address fell back to
 * a screen (`catalog/10#I28`). Vite keeps `import.meta.hot.data` across
 * those re-runs, so the fetched corpus is kept there and read back first.
 */
type HotData = { specDocuments?: Record<string, SpecDocument> } | undefined;

/** The corpus to start from: the one a hot update kept, else the bundle's. */
export function restoreSpecDocuments(
  hotData: HotData,
  initial: Record<string, SpecDocument>,
): Record<string, SpecDocument> {
  return hotData?.specDocuments ?? initial;
}

/** Keep the fetched corpus where the next hot update of this module reads it. */
export function rememberSpecDocuments(
  hotData: HotData,
  documents: Record<string, SpecDocument>,
): void {
  if (hotData) hotData.specDocuments = documents;
}

let specDocuments: Record<string, SpecDocument> = restoreSpecDocuments(
  import.meta.hot?.data as HotData,
  initialDocuments,
);

/** Called only after the protected corpus request succeeds, before the viewer mounts. */
export function initializeSpecDocuments(
  documents: Record<string, SpecDocument>,
): void {
  specDocuments = documents;
  rememberSpecDocuments(import.meta.hot?.data as HotData, documents);
  SPECS_BY_APP.clear();
  citations = undefined;
}

/**
 * The specs an app's screens name, in the order their handles sort.
 *
 * A spec with no requirement ids is left out: the board has nothing to render
 * against a screen for it, and an empty contract reads as a spec that promises
 * nothing rather than one this build could not parse, such as business specs
 * that are exempt from the convention until somebody verifies them.
 */
export function appSpecs(app: AppCatalog): BoardSpec[] {
  const cached = SPECS_BY_APP.get(app.id);
  if (cached) return cached;

  const references = specReferences(app).filter(
    (reference) => !isAreaCitation(reference),
  );
  const slugs = specSlugs(references.map((reference) => reference.id));
  const specs = references.flatMap((reference) => {
    const document = specDocuments[reference.path];
    if (!document) return [];
    return [
      {
        ...document,
        handle: reference.id,
        slug: slugs.get(reference.id) ?? reference.id,
        specTitle: reference.title,
      },
    ];
  });

  SPECS_BY_APP.set(app.id, specs);
  return specs;
}

/** Every spec any app cites, for a citation that crosses apps. */
export function findSpecByHandle(handle: string): BoardSpec | undefined {
  for (const app of BOARD_APPS) {
    const found = appSpecs(app).find((spec) => spec.handle === handle);
    if (found) return found;
  }
  return undefined;
}

export function findRequirement(
  spec: BoardSpec,
  requirementId: string,
): SpecRequirement | undefined {
  for (const section of spec.sections) {
    const found = section.requirements.find(
      (requirement) => requirement.id === requirementId,
    );
    if (found) return found;
  }
  return undefined;
}

/** The open questions across an app's specs: the Questions page's whole content. */
export type BoardQuestion = {
  spec: BoardSpec;
  requirement: SpecRequirement;
};

/** Every open question in an app's specs. Answered questions are deleted from the spec, so every `Q` line is open. */
export function appQuestions(app: AppCatalog): BoardQuestion[] {
  return appSpecs(app).flatMap((spec) => {
    const section = spec.sections.find((entry) => entry.prefix === 'Q');
    return (section?.requirements ?? []).map((requirement) => ({
      spec,
      requirement,
    }));
  });
}

/**
 * A region of a drawing that claims a requirement.
 *
 * The other direction of a callout's `spec` list, which is the direction a
 * spec page is read in: not "what does this region promise" but "who promised
 * this line, and has anyone".
 */
export type RequirementClaim = {
  app: BoardAppId;
  appName: string;
  area: string;
  screen: string;
  screenTitle: string;
  callout: string;
  calloutTitle: string;
  /** Its place in the record's list, which is the badge in the frame. */
  number: number;
};

let CLAIMS: Map<string, RequirementClaim[]> | undefined;
let SPEC_PATHS: Map<string, string> | undefined;

/**
 * A citation keyed by the spec file it names: `example/40#B1` becomes
 * `specs/example/welcome.md#B1`, through the catalog's own spec
 * references. Two handles the catalog gives one file are one key, as the
 * validation claims are; a handle the catalog does not know keeps its text.
 */
function citationKey(citation: string): string {
  if (!SPEC_PATHS) {
    SPEC_PATHS = new Map();
    for (const app of BOARD_APPS) {
      for (const reference of specReferences(app)) {
        if (!SPEC_PATHS.has(reference.id)) {
          SPEC_PATHS.set(reference.id, reference.path);
        }
      }
    }
  }
  const at = citation.indexOf('#');
  if (at < 0) return citation;
  const path = SPEC_PATHS.get(citation.slice(0, at));
  return path ? `${path}${citation.slice(at)}` : citation;
}

function claimIndex(): Map<string, RequirementClaim[]> {
  if (CLAIMS) return CLAIMS;
  const index = new Map<string, RequirementClaim[]>();

  for (const app of BOARD_APPS) {
    for (const area of app.areas) {
      for (const screen of area.screens) {
        (screen.callouts ?? []).forEach((callout, position) => {
          for (const citation of callout.spec ?? []) {
            const key = citationKey(citation);
            index.set(key, [
              ...(index.get(key) ?? []),
              {
                app: app.id,
                appName: app.name,
                area: area.id,
                screen: screen.id,
                screenTitle: screen.title,
                callout: callout.id,
                calloutTitle: callout.title,
                number: position + 1,
              },
            ]);
          }
        });
      }
    }
  }

  CLAIMS = index;
  return index;
}

/** The regions that claim one requirement: `example/40#B1`. */
export function claimsFor(citation: string): RequirementClaim[] {
  return claimIndex().get(citationKey(citation)) ?? [];
}

/**
 * Whether a spec is drawn against at all.
 *
 * "Nobody has drawn this line" is only worth saying about a spec somebody is
 * drawing against. On a spec no callout has ever cited, every line would carry
 * the flag and it would mean nothing.
 */
export function isDrawnAgainst(handle: string): boolean {
  const prefix = citationKey(`${handle}#`);
  for (const citation of claimIndex().keys()) {
    if (citation.startsWith(prefix)) return true;
  }
  return false;
}

/**
 * The screens that name a spec, so a contract says who answers for it.
 *
 * Record-level: a screen cites a document. `claimsFor` is the finer index,
 * where a region of a drawing claims one line of it.
 */
export function screensCiting(
  app: AppCatalog,
  handle: string,
): { area: string; areaTitle: string; screen: string; title: string }[] {
  const found = [];
  for (const area of app.areas) {
    for (const screen of area.screens) {
      if (!screen.specs.some((spec) => spec.id === handle)) continue;
      found.push({
        area: area.id,
        areaTitle: area.title,
        screen: screen.id,
        title: screen.title,
      });
    }
  }
  return found;
}

/**
 * What is known about each requirement of a spec, from evidence rather than
 * from a word somebody typed.
 *
 * `drawn` is a region claiming it; `checked` is a validation scenario naming
 * it. Neither can drift, because both are read from the artifact itself. A
 * document's own status stays a claim about the whole file; this is the part
 * that can be counted.
 */
export type RequirementCoverage = {
  /** Requirements a drawing could show: behaviours. */
  drawable: number;
  /** Of those, the ones a region claims. */
  drawn: number;
  /** Requirements a validation scenario names, when it names any. */
  covered?: number;
  /** How many it could name. */
  checkable?: number;
  /**
   * Of the covered ones, how many a document that passes names.
   *
   * A written scenario is a procedure, not a proof. The validation document
   * says which it is — `planned-validation` until its harness exists and has
   * been run — so a requirement is *covered* as soon as a scenario names it
   * and *checked* only once the document that named it says its scenarios
   * pass. Counted per requirement rather than taken from the spec's own
   * neighbouring document, because the citation and the status can come from
   * two different files.
   */
  checked?: number;
};

/** A validation document that names a requirement, and what it says of itself. */
export type CitationSource = {
  /** Repo-relative path of the validation document making the citation. */
  path: string;
  /** Its `Status` field: `implemented`, `planned-validation`, or absent. */
  status?: string;
};

/**
 * Every citation any validation document makes, and which of them were made
 * by a document that has been run.
 *
 * A scenario proves the requirement it names wherever it is written down, not
 * only in the validation document sitting beside that requirement's own spec:
 * the Recorder document is where the session-export invariants are actually
 * exercised, and two of them belong to other specs. Reading only the
 * neighbouring document lost those proofs in silence — the citation was
 * written, resolved against a real requirement, and then never counted.
 */
let citations: Map<string, CitationSource[]> | undefined;

/**
 * Built on first read from the documents the viewer was initialized with, and
 * dropped when they are replaced: the client bundle ships an empty corpus and
 * receives the real one only after the protected request succeeds, so an
 * index taken at module load would count no citation at all.
 */
function citationIndex(): Map<string, CitationSource[]> {
  if (citations) return citations;
  const index = new Map<string, CitationSource[]>();
  for (const document of Object.values(specDocuments)) {
    if (!document.validation) continue;
    const source: CitationSource = {
      path: document.validation.path,
      status: document.validation.status,
    };
    for (const citation of document.validation.cites) {
      const sources = index.get(citation);
      if (sources) sources.push(source);
      else index.set(citation, [source]);
    }
  }
  citations = index;
  return index;
}

/**
 * The validation documents naming this requirement.
 *
 * Provenance is kept rather than collapsed to a flag, because the document
 * that made the citation is the one whose status decides whether the line is
 * proven, and it is the one worth naming when the board is asked where a
 * proof came from.
 */
export function citationSources(
  spec: BoardSpec,
  requirementId: string,
): CitationSource[] {
  return citationIndex().get(`${spec.path}#${requirementId}`) ?? [];
}

export function coverageFor(spec: BoardSpec): RequirementCoverage {
  const behaviours =
    spec.sections.find((section) => section.prefix === 'B')?.requirements ?? [];
  const drawn = behaviours.filter(
    (requirement) => claimsFor(`${spec.handle}#${requirement.id}`).length > 0,
  ).length;

  const all = spec.sections.flatMap((section) =>
    section.prefix === 'X' || section.prefix === 'Q'
      ? []
      : section.requirements,
  );
  const covered = all.filter((requirement) =>
    isCovered(spec, requirement.id),
  ).length;
  const checked = all.filter((requirement) =>
    isChecked(spec, requirement.id),
  ).length;

  return {
    drawable: behaviours.length,
    drawn,
    // Only where somebody is naming this spec's ids at all: on a spec nobody
    // cites, every line would read uncovered and the mark would say nothing
    // about the spec.
    ...(covered > 0 ? { checkable: all.length, covered, checked } : {}),
  };
}

/** Whether a validation scenario anywhere in the corpus names this requirement. */
export function isCovered(spec: BoardSpec, requirementId: string): boolean {
  return citationIndex().has(`${spec.path}#${requirementId}`);
}

/** Whether that scenario has been run: named by a validation document that passes. */
export function isChecked(spec: BoardSpec, requirementId: string): boolean {
  return citationSources(spec, requirementId).some(
    (source) => source.status === 'implemented',
  );
}

/**
 * What the board can honestly say about a covered line, and where it read it.
 *
 * Three states, not two. A document that says `planned-validation` has told
 * us its scenarios have not been run; a document with no `Status` field has
 * told us nothing, and reporting that as "not run" turns missing metadata
 * into a claim about the work. Most of the corpus is still statusless, so
 * that distinction is the difference between a gap and a false negative.
 */
export function coverageNote(spec: BoardSpec, requirementId: string): string {
  const sources = citationSources(spec, requirementId);
  const run = sources.filter((source) => source.status === 'implemented');
  const where = (list: CitationSource[]) =>
    list.map((source) => source.path).join(', ');
  if (run.length > 0) return `Proved by a scenario in ${where(run)}`;
  if (sources.every((source) => source.status === 'planned-validation')) {
    return `Named by a scenario in ${where(sources)}, which has not been run`;
  }
  // Per source, because two documents can cite the same line and say
  // different things about themselves — `example/19#I28` is named by one with
  // no status and one still carrying the legacy `partial`. Collapsing them
  // reported the second document's status as though it were both.
  return `Named by a scenario in ${sources
    .map((source) =>
      source.status === undefined
        ? `${source.path} (no status recorded)`
        : source.status === 'planned-validation'
          ? `${source.path} (not run)`
          : `${source.path} (status \`${source.status}\`, not yet migrated)`,
    )
    .join(', ')}`;
}
