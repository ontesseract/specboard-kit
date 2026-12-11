import { useEffect } from 'react';

/**
 * Sets the chrome's scheme before anything renders, so a dark system never
 * sees a light board while it waits for the shell's specs (it renders after).
 */
export function applySystemScheme() {
  if (typeof window.matchMedia !== 'function') return;
  document.documentElement.classList.toggle('system-dark', window.matchMedia('(prefers-color-scheme: dark)').matches);
}

/** Chrome follows the system; the drawing's theme stays independent. */
export function useSystemScheme() {
  useEffect(() => {
    // No media queries (a test's DOM): nothing to follow.
    if (typeof window.matchMedia !== 'function') return;
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () =>
      document.documentElement.classList.toggle('system-dark', media.matches);
    apply();
    media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, []);
}
