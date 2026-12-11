// The board runs in Spec Board's sandboxed frame, which may not touch the
// clipboard, and whose own address (/board-frame/…) is not one to share. So a
// copy is asked of the shell, which writes it, and a link is the shell's own
// address with the screen's hash. Opened on its own, the board copies
// itself. The shell copies nothing but a link to the board or a citation
// (`time/50#B3`), so a frame can't fill the clipboard with what it likes.
const framed = () => window.parent !== window;

export async function copyText(text: string): Promise<void> {
  if (!framed()) return navigator.clipboard.writeText(text);
  window.parent.postMessage({ type: 'board-copy', version: 1, text }, '*');
}

export async function copyLink(): Promise<void> {
  if (!framed()) return navigator.clipboard.writeText(window.location.href);
  window.parent.postMessage({ type: 'board-copy-link', version: 1, hash: window.location.hash }, '*');
}
