import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';

import { App } from './app';
import { appForAreas } from './catalog/catalog';
import { enterShell } from './board/document-areas';
import { handOffDocument } from './board/shell-handoff';
import { initializeSpecDocuments } from './catalog/spec-documents';
import { requestSpecs } from './shell-specs';
import { applySystemScheme } from './board/use-system-scheme';
// The shell keeps its own address in step, so a screen can be linked to.
import { reportHash } from './board/use-hash-route';

// Dark before the first paint on a dark system (the board renders later).
applySystemScheme();

const root = document.getElementById('root');
if (root) {
  void requestSpecs().then((shell) => {
    if (shell) initializeSpecDocuments(shell.documents);
    // Opened with no screen named and a focus on: start on the app that draws it.
    const app = shell && !window.location.hash.replace(/^#\/?/, '') ? appForAreas(shell.focus) : null;
    if (app) {
      window.history.replaceState(null, '', `#/${app}`);
      reportHash();
    }
    // A spec, a note or the like goes to the shell's page for it; registered
    // before the board's own listener, so the board never draws it.
    const handOff = (from?: string) => handOffDocument((message) => window.parent.postMessage({ type: 'board-open', version: 1, ...message }, '*'), reportHash, from);
    if (shell) {
      enterShell();
      handOff();
      window.addEventListener('hashchange', (e) => {
        if (!handOff(new URL(e.oldURL).hash)) reportHash();
      });
    } else window.addEventListener('hashchange', reportHash);
    createRoot(root).render(
      <StrictMode>
        <App />
      </StrictMode>,
    );
  });
}
