import { useCallback, useEffect, useRef, useSyncExternalStore } from 'react';

import { buildBoardHash, parseBoardRoute, type BoardRoute } from './route';

/** Tells the shell framing the board where it now is (board-hash), so its address links to the screen on show. */
export function reportHash() {
  if (window.parent !== window) window.parent.postMessage({ type: 'board-hash', version: 1, hash: window.location.hash }, '*');
}

function subscribe(onChange: () => void) {
  window.addEventListener('hashchange', onChange);
  return () => window.removeEventListener('hashchange', onChange);
}

function getSnapshot() {
  return window.location.hash;
}

function getServerSnapshot() {
  return '';
}

/** The current route and a way to change part of it. Every change is a hash write, so it is a history entry and a link. */
export function useBoardRoute(): [
  BoardRoute,
  (patch: Partial<BoardRoute>) => void,
] {
  const hash = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const route = parseBoardRoute(hash);
  const navigate = useCallback((patch: Partial<BoardRoute>) => {
    const current = parseBoardRoute(window.location.hash);
    window.location.hash = buildBoardHash({ ...current, ...patch });
  }, []);
  return [route, navigate];
}

/**
 * Write the resolved route back into the address.
 *
 * Opened with no hash, or with segments that name nothing, the viewer falls
 * back to a real screen but the address still says nothing — so the Link
 * button copies a URL that does not open what the copier is looking at. The
 * contract is that a link says exactly what to look at, so the address is
 * corrected once the view resolves. `replace` rather than an assignment,
 * because landing on a page should not leave a history entry behind that goes
 * back to an address that never worked.
 *
 * replaceState fires no hashchange, so the shell is told here: on the first
 * render whatever the address is, and after every correction (T-646 review).
 */
export function useCanonicalHash(
  resolved: BoardRoute,
  { keep = false }: { keep?: boolean } = {},
): void {
  const canonical = buildBoardHash(resolved);
  const first = useRef(true);
  useEffect(() => {
    const correct = !keep && window.location.hash !== canonical;
    if (correct) window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}${canonical}`);
    if (correct || first.current) reportHash();
    first.current = false;
  }, [canonical, keep]);
}
