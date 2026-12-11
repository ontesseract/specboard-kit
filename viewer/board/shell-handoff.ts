import { appArea, BOARD_APPS } from '../catalog/catalog';
import { appSpecs } from '../catalog/spec-documents';
import { isDocumentAreaId } from './document-areas';
import { parseBoardRoute } from './route';

/**
 * A spec, the open questions, a note or a reference, asked for inside Spec
 * Board: the shell has a page for each, so the board asks the shell to
 * open it there. The board's own address goes back to the app first, so the
 * browser's Back returns to the screens rather than into this hand-off again.
 *
 * The shell trusts none of it: it checks every field and opens only its own
 * routes (src/pages/board.view.tsx).
 */
export type Handoff =
  | { kind: 'spec'; path: string; req?: string }
  | { kind: 'specs'; area: string }
  | { kind: 'page'; slug: string; section?: string };

export function handOffDocument(post: (message: Handoff) => void, report: () => void, from?: string): boolean {
  const route = parseBoardRoute(window.location.hash);
  if (!isDocumentAreaId(route.area)) return false;
  const app = BOARD_APPS.find((candidate) => candidate.id === route.app) ?? BOARD_APPS[0];
  if (!app) return false;
  let message: Handoff;
  if (route.area === 'specs') {
    const spec = route.screen ? appSpecs(app).find((candidate) => candidate.slug === route.screen) : undefined;
    message = spec ? { kind: 'spec', path: spec.path, req: route.req } : { kind: 'specs', area: appArea(app.id) };
  } else if (route.area === 'questions') {
    message = { kind: 'specs', area: appArea(app.id) };
  } else {
    // Notes and references are one page per app: notes-<app>, a section each.
    message = { kind: 'page', slug: `notes-${app.id}`, section: route.screen };
  }
  // Back to where the reader was (the screen whose citation they followed), else the app.
  const back = from && !isDocumentAreaId(parseBoardRoute(from).area) && /^#\/[^?]/.test(from) ? from : `#/${app.id}`;
  window.history.replaceState(null, '', back);
  report();
  post(message);
  return true;
}
