import type { SpecDocument } from './catalog/spec-documents';

// The board and its notes pages run in Spec Board's sandboxed frames: an
// opaque origin with no network, so what they know arrives from the shell
// around them. Before the first render they ask for the project's specs; a
// frame opened with no shell, or a shell that doesn't answer in time, draws
// without them.
//
// On the Screens page, the document Spec Board served carries a proof (a meta
// element ahead of the board's own markup, written for this one load). The
// board says hello to the shell with it and a MessagePort of its own, and asks
// on that port; the shell answers only a hello with the right proof, so its
// answer reaches this document and no other.
//
// In a hosted page (notes) there is no proof: the ask goes on the window with
// port: true, and the shell answers on a MessagePort it hands this document
// after the frame loads (the first board-port message only; one sent later, to
// whatever document is in the frame then, is ignored here). An older shell
// answers on the window, as before.
const SPECS_WAIT_MS = 4_000;
const PROOF_META = 'specboard-frame-proof';
const PROOF = /^[A-Za-z0-9_-]{20,64}$/;

export type FromShell = { documents: Record<string, SpecDocument>; focus: string[] };

type Answer = { type?: string; version?: number; documents?: unknown; focus?: unknown } | null;

function fromShell(data: Answer): FromShell | null {
  if (!data?.documents || typeof data.documents !== 'object') return null;
  // The project areas in the shell's Focus, if one is on.
  const focus = Array.isArray(data.focus) ? data.focus.filter((a): a is string => typeof a === 'string').slice(0, 500) : [];
  return { documents: data.documents as Record<string, SpecDocument>, focus };
}

export function requestSpecs(): Promise<FromShell | null> {
  if (window.parent === window) return Promise.resolve(null);
  return new Promise((resolve) => {
    let done = false;
    let port: MessagePort | null = null;
    const finish = (answer: FromShell | null) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      window.removeEventListener('message', onMessage);
      resolve(answer);
    };
    const timer = setTimeout(() => finish(null), SPECS_WAIT_MS);
    function onPort(e: MessageEvent) {
      const data = e.data as Answer;
      if (data?.type !== 'board-specs' || data.version !== 2) return;
      const answer = fromShell(data);
      if (answer) finish(answer);
    }
    function onMessage(e: MessageEvent) {
      if (e.source !== window.parent) return;
      const data = e.data as Answer;
      if (data?.type === 'board-port' && data.version === 2) {
        // The first port only.
        if (port || !e.ports[0]) return;
        port = e.ports[0];
        port.onmessage = onPort;
        port.postMessage({ type: 'board-specs-request', version: 2 });
        return;
      }
      // An older shell's answer, or a current one saying there's nothing for this frame.
      if (data?.type !== 'board-specs' || data.version !== 1) return;
      const answer = fromShell(data);
      if (answer) finish(answer);
    }
    const proof = document.querySelector(`meta[name="${PROOF_META}"]`)?.getAttribute('content');
    if (proof && PROOF.test(proof)) {
      const channel = new MessageChannel();
      port = channel.port1;
      port.onmessage = onPort;
      window.parent.postMessage({ type: 'board-hello', version: 2, proof }, '*', [channel.port2]);
      port.postMessage({ type: 'board-specs-request', version: 2 });
      return;
    }
    window.addEventListener('message', onMessage);
    window.parent.postMessage({ type: 'board-specs-request', version: 1, port: true }, '*');
  });
}
