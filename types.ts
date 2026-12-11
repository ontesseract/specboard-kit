import type { ReactNode } from 'react';

/** An app's id within its project's catalog (`example`, `storefront`). */
export type BoardAppId = string;

export type BoardTheme = 'light' | 'dark';

export type BoardSizeId =
  | 'phone'
  | 'phone-se'
  | 'tablet'
  | 'tablet-landscape'
  | 'desktop'
  | 'stage'
  | 'wall'
  | 'column';

/** Which navigation chrome the app shows at a width. The Expo apps switch at 768. */
export type BoardShell = 'tabs' | 'sidebar';

export type BoardSize = {
  id: BoardSizeId;
  label: string;
  /** Points. On web one point is one CSS pixel. */
  width: number;
  height: number;
  shell: BoardShell;
  /**
   * Pixels per rem inside the frame. Uniwind polyfills rem at 14 on a device,
   * so `text-base` is 14pt and `p-4` is 14pt there; the web build is 16.
   */
  remBasis: number;
  /** Safe-area insets in points. */
  safeTop: number;
  safeBottom: number;
  /** The frame's corner radius, so a phone reads as a phone. */
  radius: number;
  device: 'phone' | 'tablet' | 'desktop';
  /**
   * The size whose scale this one borrows, when being smaller is the point.
   *
   * Every frame is otherwise scaled to fill the stage, which makes a small
   * phone and a large one exactly the same size on screen — so the one size in
   * the set that exists to answer "does this still fit?" answered it by
   * looking identical. A size naming a reference here is drawn at the scale
   * that reference would take, so its own smaller points show as smaller.
   */
  scaleAs?: BoardSizeId;
};

export type BoardScreenState = 'default' | 'loading' | 'empty' | 'error';

/**
 * Whether the numbered overlay is drawn.
 *
 * Not a mode any more: the frame always behaves — a tab bar opens its area, a
 * back control returns, a region that goes somewhere goes there — because
 * that is what a mock is for. `on` adds the badges and outlines over the top,
 * for reading which region is which and what each one claims.
 */
export type CalloutMode = 'off' | 'on';

export type DrawingContext = {
  app: BoardAppId;
  theme: BoardTheme;
  size: BoardSize;
  state: BoardScreenState;
  /** True while the changes overlay is on. */
  changes: boolean;
  /**
   * How the callouts behave.
   *
   * `off` is the board as it was: nothing in the frame responds. `on` numbers
   * every region and lets one be picked. `walk` drops the badges and follows a
   * region's `goes` instead, for handing someone a phone-sized frame and
   * saying "try it".
   */
  callouts: CalloutMode;
  /** The record's callout ids in order, so a region can find its own number. */
  calloutOrder: string[];
  /** Each region's title by id, which is the name a control needs. */
  calloutLabels?: Record<string, string>;
  /**
   * The regions a press does something to, when that is fewer than all.
   *
   * In Walk a region is a control only if it goes somewhere: the wheel says
   * what it is and cites its requirements, and offering it as a focusable
   * button that does nothing is worse than leaving it plain.
   */
  calloutInteractive?: string[];
  /**
   * Follow a navigation target, when the board is being walked.
   *
   * Set only in Walk mode. A shell's tab bar and back control call it with
   * `tab:<area>`, `screen:<id>` or `back`, so a frame can be handed to
   * someone and tried without any screen holding behaviour of its own — the
   * viewer resolves the target against the catalog and moves the address.
   */
  navigate?: (target: string) => void;
  /** The region currently picked, if any. */
  activeCallout?: string;
  /** Picking a region, or following it in `walk`. */
  onCallout?: (id: string) => void;
  /** The app's token values for this theme, for anything drawn outside CSS (SVG fills). */
  colors: Record<string, string>;
};

export type ScreenDrawing = (ctx: DrawingContext) => ReactNode;

/**
 * A region of a drawing, and what it is for.
 *
 * This is the Claude-artifact habit — numbered parts of a mock with notes
 * beside them — made a thing the catalog holds, so that one concept serves
 * three jobs instead of three concepts serving one each: it cites the
 * requirements the region satisfies, it says where the region goes, and it is
 * the anchor a comment will hang from.
 *
 * A screen with no callouts works exactly as it did. They are added to the
 * regions worth arguing about, not to everything.
 */
export type Callout = {
  /** Stable within the screen: `tab-bar`. Its number is its place in the list. */
  id: string;
  title: string;
  /** One sentence: what the control does. */
  does?: string;
  /**
   * The requirements this region satisfies, as citations: `example/40#B1`.
   *
   * Checked at test time against the specs themselves, so a requirement
   * renamed or retired out from under a drawing fails rather than leaving a
   * citation that resolves to nothing.
   */
  spec?: string[];
  /**
   * Where the region goes, as board addresses: `example/learn/learn`, or
   * `sheet:options` for a sheet this screen hosts.
   */
  goes?: string[];
  /** Rationale that is not in a spec, and is not a decision either. */
  note?: string;
};

export type ProposalStatus = 'proposed' | 'picked' | 'building' | 'built';

export type ProposalChange = {
  id: number;
  note: string;
};

export type Proposal = {
  id: string;
  title: string;
  /** ISO date the proposal was opened. */
  opened: string;
  /** Where it was argued: an artifact name, a PR, a spec heading. */
  source?: string;
  status: ProposalStatus;
  changes: ProposalChange[];
  draw: ScreenDrawing;
};

export type SpecReference = {
  /** A short handle: `example/16`. */
  id: string;
  title: string;
  /** Repo-relative path. */
  path: string;
};

export type ScreenDecision = {
  title: string;
  note: string;
  spec?: string;
};

export type ScreenHistory = {
  date: string;
  note: string;
  pr?: number;
};

export type ScreenStatus =
  /** A drawing that matches what the app ships at `baseline`. */
  | 'implemented'
  /**
   * A drawing of what we intend to build.
   *
   * It carries no baseline because it describes future work.
   */
  | 'proposed'
  /** In the catalog with a record, no drawing yet. */
  | 'planned';

export type ScreenRecord = {
  /** Unique within the app: `home`, `workout-detail`. */
  id: string;
  title: string;
  /**
   * Route file, relative to the app's `routeRoot`.
   *
   * Absent for a page that is not a screen the app routes to — a sheet of the
   * app's own primitives, or a screen proposed before the app has a route for
   * it.
   */
  route?: string;
  /**
   * An optional directory override for a screen housed outside the app's usual route root.
   */
  routeRoot?: string;
  /**
   * The component that draws it in the app, relative to that app's components
   * folder or to the screen's `routeRoot` when it names one.
   */
  component?: string;
  specs: SpecReference[];
  status: ScreenStatus;
  /** The commit the drawing was checked against. */
  baseline?: string;
  states: BoardScreenState[];
  /** Sizes the screen is meant for. Defaults to the app's sizes. */
  sizes?: BoardSizeId[];
  decisions: ScreenDecision[];
  history: ScreenHistory[];
  draw?: ScreenDrawing;
  proposals?: Proposal[];
  /**
   * The regions of this screen worth naming.
   *
   * Their order is their numbering, so the badges in the frame and the legend
   * in the panel cannot disagree. Every id here must be placed by a `<Callout>`
   * in the drawing, and every `<Callout>` in the drawing must be declared here.
   */
  callouts?: Callout[];
  /**
   * How the screen is presented.
   *
   * `tab-root` and `tab-pushed` sit inside the tab navigator; `stack` is a
   * pushed screen with a native header and a back affordance; `stack-root` is
   * a screen with a header and no back, for a route commonly reached by a cold
   * deep link where there is nothing to go back to; `tab-modal` is a
   * full-screen modal *inside* the tab navigator, so the desktop sidebar
   * stays and only the phone's bar goes; `sheet` is presented over another
   * screen; `bare` is full-screen with no chrome, for a route outside the tab
   * navigator entirely.
   */
  presentation:
    | 'tab-root'
    | 'tab-pushed'
    | 'stack'
    | 'stack-root'
    | 'tab-modal'
    | 'sheet'
    | 'bare';
};

/**
 * Three groups hold pages rather than routes, and they sit above the route
 * areas because that is the order the work happens in: `proposed` for screens
 * drawn before the app has a route for them — a redesign, a feature argued
 * out as a set of screens — `patterns` for an interaction being designed here
 * to be carried into other apps, and `reference` for the app's own primitives
 * shown on their own. Prose, diagrams and screens at every size beside each
 * other are a note (`NotePage`), which is a document rather than an area.
 */
export type AreaGroup =
  | 'proposed'
  | 'patterns'
  | 'reference'
  | 'entry'
  | 'tabs'
  | 'stack'
  | 'sheets'
  | 'workspace';

export type Area = {
  id: string;
  title: string;
  group: AreaGroup;
  screens: ScreenRecord[];
};

export type AppTokens = Record<BoardTheme, Record<string, string>>;

/**
 * A page that is neither a contract nor a screen: a table read straight from
 * the app's own data, kept beside the specs so a promise about that data can
 * be checked against the data itself rather than against somebody's copy.
 */
export type ReferencePage = {
  /** The address segment: `#/<app>/references/<id>`. */
  id: string;
  title: string;
  /** A short count shown beside the title in the rail and the list. */
  note?: string;
  /** Amber, when the page has found something that needs a look. */
  marked?: boolean;
  Page: () => ReactNode;
};

/**
 * A note: the scratchpad, as a page.
 *
 * Prose, diagrams and screens mixed on one page the way a design argument is
 * made in the catalog. It is
 * rendered outside the device frame at a reading measure, and embeds any
 * record at any size, so a phone, an iPad and a desktop can sit beside the
 * paragraph that explains them. Use the kit's note primitives to embed live drawings.
 */
export type NotePage = {
  /** The address segment: `#/<app>/scratchpad/<id>`. */
  id: string;
  title: string;
  /** ISO date the note was opened. */
  opened: string;
  /** A short word beside the title in the rail and the list: `for review`. */
  note?: string;
  /** Amber, while the note waits on a decision. */
  marked?: boolean;
  /**
   * The specs the note argues against, so a citation in it names a spec the
   * app already carries and the page can be listed beside them.
   */
  specs?: SpecReference[];
  Page: () => ReactNode;
};

export type AppCatalog = {
  id: BoardAppId;
  name: string;
  /** Every size the app is designed for, in toolbar order. */
  sizes: BoardSizeId[];
  themes: BoardTheme[];
  defaultTheme: BoardTheme;
  /** CSS custom properties (`--a-*`) per theme, from the tenant config. */
  tokens: AppTokens;
  /**
   * The design system this app is drawn in, by id. Its record supplies
   * the tokens, sizes and shell, and its own stylesheet styles the frame.
   */
  designSystem?: string;
  areas: Area[];
  /** Notes, listed first under Pages: the scratchpad. */
  notes?: NotePage[];
  /** Reference pages, listed under Pages beside the specs. */
  references?: ReferencePage[];
  /**
   * The record a menu control goes to, as `area/screen`.
   *
   * A shell that collapses its navigation to a hamburger has somewhere to
   * send it. Set this explicitly if the menu belongs on a different screen
   * from the first tab or area in the catalog.
   */
  home?: string;
  /** Where the app's routes live, for the record panel. */
  routeRoot: string;
  /**
   * Whether every route this app ships is expected to have a record.
   *
   * True only for an app the catalog claims to have finished, which is what
   * the coverage test holds to account. An app drawn as a proposal has no
   * shipped route tree to be complete against.
   */
  routeCoverage?: boolean;
  /**
   * Whether to draw the device's own chrome — the status bar and the home
   * indicator. False for an app that runs in a browser, where the chrome
   * around it belongs to the browser and not to the app.
   */
  deviceChrome?: boolean;
  /**
   * A rem basis for every size, overriding each size's own.
   *
   * A native app gets uniwind's 14 on a device and 16 on the web; a web app
   * gets 16 at every width, because a narrow browser is still a browser.
   */
  remBasis?: number;
};
