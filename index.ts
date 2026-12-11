// The board kit: what a drawing imports. Bare `@ontesseract/specboard-kit` for the
// primitives; `@ontesseract/specboard-kit/types` for the catalog's types, where the type
// `Callout` (a region's record) isn't shadowed by the component of that name.
export { DeviceFrame, DeviceFrame as Frame } from './frame/device-frame';
export { Callout } from './frame/callout';
export { Change } from './frame/change';
export { Go } from './frame/go';
export { cn, T, V } from './frame/rn';
export { DrawingReactContext, GroundContext, useDrawing, useIsGround } from './frame/drawing-context';

export { Aside, Cite, Figure, Prose, Screen, Screens, Section } from './note/note';
export { Arrow, Box, Diagram, Label, Lane } from './note/diagram';
export { NoteReactContext, useNote } from './note/note-context';
export type { NoteContextValue, ResolvedNoteCitation, ResolvedNoteScreen } from './note/note-context';

export { BOARD_SIZES, BOARD_SIZE_IDS, isBoardSizeId, scaleReference, shellForWidth } from './sizes';

export { applyDesignSystem, designSystemColors, designSystemFrameTokens } from './design-system';
export type { DesignSystem, DesignSystemFontFace, DesignSystemFonts, DesignSystemShell } from './design-system';

export type {
  AppCatalog,
  AppTokens,
  Area,
  AreaGroup,
  BoardAppId,
  BoardScreenState,
  BoardShell,
  BoardSize,
  BoardSizeId,
  BoardTheme,
  Callout as CalloutRecord,
  CalloutMode,
  DrawingContext,
  NotePage,
  Proposal,
  ProposalChange,
  ProposalStatus,
  ReferencePage,
  ScreenDecision,
  ScreenDrawing,
  ScreenHistory,
  ScreenRecord,
  ScreenStatus,
  SpecReference,
} from './types';
