// The build injects the configured catalog and design systems. The shell
// supplies spec documents after opening the board.
declare module 'virtual:board-apps' {
  export const BOARD_APPS: import('../types').AppCatalog[];
  export const BOARD_APP_AREAS: Record<string, string>;
  export const BOARD_APP_COLORS: Record<string, Record<import('../types').BoardTheme, Record<string, string>>>;
}

declare module 'virtual:spec-documents' {
  export const SPEC_DOCUMENTS: Record<string, import('./catalog/spec-documents').SpecDocument>;
}

declare module 'virtual:board-design-systems' {
  export const BOARD_DESIGN_SYSTEMS: Record<string, import('../design-system').DesignSystem>;
}
