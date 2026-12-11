import { createContext, useContext } from 'react';

import type {
  AppCatalog,
  Area,
  BoardTheme,
  Proposal,
  ScreenRecord,
} from '../types';

/**
 * A screen a note embeds, resolved against the catalog by the viewer.
 *
 * The note names an address; the viewer answers with the record, the app it
 * belongs to, and the hash that opens it on the stage. Resolution lives in the
 * viewer rather than here so the primitives import nothing from the catalog
 * registry — a note is a catalog module, and the registry imports every one.
 */
export type ResolvedNoteScreen = {
  app: AppCatalog;
  colors: Record<BoardTheme, Record<string, string>>;
  area: Area;
  record: ScreenRecord;
  proposal?: Proposal;
  /**
   * The theme asked for when the target app carries it, its default otherwise
   * — the fallback the stage makes, so the frame shows what the link opens.
   */
  theme: BoardTheme;
  /** The board address that opens this view. */
  href: string;
};

export type ResolvedNoteCitation = {
  /** The spec page with the requirement selected. */
  href: string;
  /** The requirement's text, for the chip's tooltip. */
  text: string;
};

export type NoteContextValue = {
  /** The app the note belongs to, which an address may leave implicit. */
  app: AppCatalog;
  /** The toolbar's theme, which every embedded frame follows unless told otherwise. */
  theme: BoardTheme;
  resolveScreen: (
    at: string,
    options?: {
      proposal?: string;
      size?: string;
      state?: string;
      theme?: BoardTheme;
      changes?: boolean;
      callouts?: boolean;
    },
  ) => ResolvedNoteScreen | undefined;
  resolveCitation: (citation: string) => ResolvedNoteCitation | undefined;
};

export const NoteReactContext = createContext<NoteContextValue | null>(null);

export function useNote(): NoteContextValue {
  const value = useContext(NoteReactContext);
  if (!value) {
    throw new Error(
      'useNote() outside a note page: the note primitives (@ontesseract/specboard-kit note/) render only inside the viewer.',
    );
  }
  return value;
}
