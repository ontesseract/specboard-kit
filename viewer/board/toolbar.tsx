import { Camera, GitCompare, Hash, Layers, Monitor, Moon, PanelLeftClose, PanelLeftOpen, Smartphone, Sun, Tablet } from 'lucide-react';
import type { ReactNode } from 'react';

import { BOARD_APPS } from '../catalog/catalog';
import { BOARD_SIZES } from '../../sizes';
import { usePanels } from './panels';
import { PhoneDetailsButton } from './phone-nav';
import { ShortcutsButton } from './shortcuts';
import type {
  AppCatalog,
  BoardScreenState,
  BoardSizeId,
  BoardTheme,
  CalloutMode,
  ScreenRecord,
} from '../../types';
import type { BoardRoute } from './route';
import { WorkspaceToolbar } from './workspace-chrome';

const ICON = { size: 14, strokeWidth: 1.75, 'aria-hidden': true } as const;

type SegmentProps<T extends string> = {
  label: string;
  /** The keys that drive this control, named in its tooltip. */
  hint?: string;
  value: T;
  options: { value: T; label: string; icon?: ReactNode; disabled?: boolean }[];
  onChange: (value: T) => void;
  tone?: 'ink' | 'mark' | 'acc';
};

function Segment<T extends string>({
  label,
  hint,
  value,
  options,
  onChange,
  tone = 'ink',
}: SegmentProps<T>) {
  const tooltip = hint ? `${label} · ${hint}` : label;
  return (
    <div
      className="inline-flex gap-0.5 rounded-md border border-sb-line-strong bg-sb-surface-2 p-0.5"
      role="group"
      aria-label={tooltip}
      title={tooltip}
    >
      {options.map((option) => {
        const on = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            // The value, not just its label: a render sweep reads these to
            // learn which states a screen actually offers.
            data-value={option.value}
            aria-pressed={on}
            disabled={option.disabled}
            onClick={() => onChange(option.value)}
            // Blueprint (design/10 B4): the chosen option is a raised neutral
            // pill, never an inverted ink fill; a toggle that is on (tone)
            // marks it with the accent or attention ink, not a solid fill.
            className={
              on
                ? `inline-flex h-6 items-center gap-1.5 rounded px-2 text-xs font-medium disabled:opacity-40 sb-seg-on ${tone === 'mark' ? 'text-sb-attn' : tone === 'acc' ? 'text-sb-accent-ink' : 'text-sb-ink'}`
                : 'inline-flex h-6 items-center gap-1.5 rounded px-2 text-xs font-medium text-sb-ink-2 hover:text-sb-ink disabled:opacity-40'
            }
          >
            {option.icon}
            {option.label}
          </button>
        );
      })}
    </div>
  );
}

const STATE_LABEL: Record<BoardScreenState, string> = {
  default: 'Default',
  loading: 'Loading',
  empty: 'Empty',
  error: 'Error',
};

/** "Phone 390" reads "Phone · 390" in the device menu. */
const sizeLabel = (id: BoardSizeId) => BOARD_SIZES[id].label.replace(/ (\d+)$/, ' · $1');
const sizeIcon = (id: BoardSizeId) => {
  const width = BOARD_SIZES[id].width;
  return width < 600 ? <Smartphone {...ICON} /> : width < 1280 ? <Tablet {...ICON} /> : <Monitor {...ICON} />;
};

/**
 * The split is which thing a control describes.
 *
 * App, size and theme describe the board: they hold while you walk the whole
 * catalog, and changing one is a question about every screen at once. State,
 * mock-or-capture, callouts and changes describe the screen in front of you,
 * so they float on the canvas with it (design/10 B8) and the top bar stays the
 * place where nothing is screen-specific.
 */
type ToolbarProps = {
  app: AppCatalog;
  /**
   * The sizes this screen supports, which is not always the app's whole list:
   * a projector record declares `stage` and nothing else. Offering a size the
   * viewer will only normalize away makes the control lie about what it does.
   */
  sizes: readonly BoardSizeId[];
  size: BoardSizeId;
  theme: BoardTheme;
  onNavigate: (patch: Partial<BoardRoute>) => void;
  /** Where you are: the area, then the screen or document. */
  crumbs?: string[];
  /**
   * A document is open, so size and theme describe nothing, and they hide
   * rather than show as dead controls (design/10, spec-board B33).
   */
  documentsOpen?: boolean;
  /**
   * The document is a note, whose embedded frames follow the theme. Size
   * still describes nothing — a note shows every size at once — but Theme is
   * live, because a dark note with light frames in it is not a dark note.
   */
  themeLive?: boolean;
};

export function Toolbar({
  app,
  sizes,
  size,
  theme,
  onNavigate,
  crumbs = [],
  documentsOpen = false,
  themeLive = false,
}: ToolbarProps) {
  const showTheme = !documentsOpen || themeLive;
  const { collapsed, toggle } = usePanels();
  return (
    <WorkspaceToolbar
      start={
        <>
          {/* Inside the app's Screens page the shell's bar already names it. */}
          {window.self === window.top && <span className="shrink-0 text-[13px] font-semibold text-sb-ink">Screens</span>}
          {/* A dropdown rather than a segmented control: seven apps in a row left
              the rest of the toolbar nowhere to sit, and the list only grows. */}
          <label className="inline-flex shrink-0 items-center" title="Apps · [ ]">
            <span className="sr-only">App</span>
            <select
              className="board-select h-7 cursor-pointer rounded-md border border-sb-line-strong bg-sb-surface pl-2.5 pr-7 text-xs font-medium text-sb-ink"
              value={app.id}
              onChange={(event) =>
                // Nothing about one app's view describes another's, `view`
                // included: landing on Admin's capture placeholder is not what
                // the switch means.
                onNavigate({
                  app: event.target.value as typeof app.id,
                  area: undefined,
                  screen: undefined,
                  size: undefined,
                  theme: undefined,
                  state: undefined,
                  proposal: undefined,
                  changes: undefined,
                  view: undefined,
                })
              }
            >
              {BOARD_APPS.map((candidate) => (
                <option key={candidate.id} value={candidate.id}>
                  {candidate.name}
                </option>
              ))}
            </select>
          </label>
          {crumbs.length > 0 ? (
            <nav aria-label="Where you are" className="bd-crumbs flex min-w-0 items-center gap-1.5 text-xs text-sb-ink-3">
              {crumbs.map((crumb, index) => (
                <span key={`${index}:${crumb}`} className={`flex min-w-0 items-center gap-1.5 ${index === crumbs.length - 1 ? 'text-sb-ink-2' : ''}`}>
                  <span aria-hidden="true">/</span>
                  <span className="truncate">{crumb}</span>
                </span>
              ))}
            </nav>
          ) : null}
        </>
      }
      middle={
        <>
          {/* Size as a menu, "Phone · 390": five segments took ~300 px of the
              bar (design/10's open question, answered for the menu). */}
          {!documentsOpen ? (
            <label className="relative inline-flex items-center" title="Size · , .">
              <span className="pointer-events-none absolute left-2 text-sb-ink-2">{sizeIcon(size)}</span>
              <span className="sr-only">Size</span>
              <select
                className="board-select h-7 cursor-pointer rounded-md border border-sb-line-strong bg-sb-surface pl-7 pr-7 text-xs font-medium text-sb-ink"
                value={size}
                onChange={(event) => onNavigate({ size: event.target.value as BoardSizeId })}
              >
                {sizes.map((id) => (
                  <option key={id} value={id} data-value={id}>
                    {sizeLabel(id)}
                  </option>
                ))}
              </select>
            </label>
          ) : null}
          {showTheme ? (
            <Segment
              label="Theme"
              hint="t"
              value={theme}
              options={app.themes.map((value) => ({
                value,
                label: value === 'light' ? 'Light' : 'Dark',
                icon: value === 'light' ? <Sun {...ICON} /> : <Moon {...ICON} />,
              }))}
              onChange={(value) => onNavigate({ theme: value })}
            />
          ) : null}
        </>
      }
      end={
        <>
          <ShortcutsButton />
          <button
            type="button"
            onClick={toggle}
            aria-pressed={collapsed}
            className="bd-fold inline-flex size-7 items-center justify-center rounded-md text-sb-ink-2 hover:bg-sb-surface-2 hover:text-sb-ink"
            title={collapsed ? 'Unfold the panels · \\' : 'Fold the panels · \\'}
            aria-label={collapsed ? 'Unfold the panels' : 'Fold the panels'}
          >
            {collapsed ? <PanelLeftOpen size={16} strokeWidth={1.75} aria-hidden="true" /> : <PanelLeftClose size={16} strokeWidth={1.75} aria-hidden="true" />}
          </button>
          <PhoneDetailsButton />
        </>
      }
    />
  );
}

type ScreenControlsProps = {
  screen: ScreenRecord;
  state: BoardScreenState;
  view: 'mock' | 'capture';
  changes: boolean;
  /** The proposal the viewer resolved — a stale or mistyped parameter names none. */
  hasProposal: boolean;
  callouts: CalloutMode;
  /** A capture is on the stage, which has no regions to mark or walk. */
  capturesOpen?: boolean;
  onNavigate: (patch: Partial<BoardRoute>) => void;
};

function Labelled({ label, icon, children }: { label: string; icon: ReactNode; children: ReactNode }) {
  return (
    <div className="flex items-center gap-1.5">
      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-sb-ink-3">
        {icon}
        {label}
      </span>
      {children}
    </div>
  );
}

/**
 * The controls that describe the screen on the stage: a labelled pill that
 * floats at the bottom of the canvas (design/10 B8). Documents don't show it
 * at all; a screen without regions or proposals shows those controls off.
 */
export function ScreenControls({
  screen,
  state,
  view,
  changes,
  hasProposal,
  callouts,
  capturesOpen = false,
  onNavigate,
}: ScreenControlsProps) {
  const hasCallouts = (screen.callouts?.length ?? 0) > 0;
  return (
    <div
      className="bd-canvas-bar sb-float absolute inset-x-0 bottom-4 z-20 mx-auto flex w-max max-w-[calc(100%-24px)] flex-wrap items-center justify-center gap-x-3 gap-y-2 rounded-xl bg-sb-surface px-3 py-2"
      role="toolbar"
      aria-label="This screen"
    >
      <Labelled label="State" icon={<Layers size={12} strokeWidth={1.75} aria-hidden="true" />}>
        <Segment
          label="State"
          hint="s"
          value={state}
          options={screen.states.map((value) => ({ value, label: STATE_LABEL[value] }))}
          onChange={(value) => onNavigate({ state: value })}
        />
      </Labelled>
      <Labelled label="Source" icon={<Camera size={12} strokeWidth={1.75} aria-hidden="true" />}>
        <Segment
          label="Source"
          hint="c"
          value={view}
          options={[
            { value: 'mock', label: 'Mock' },
            { value: 'capture', label: 'Capture' },
          ]}
          onChange={(value) => onNavigate({ view: value })}
        />
      </Labelled>
      <Labelled label="Callouts" icon={<Hash size={12} strokeWidth={1.75} aria-hidden="true" />}>
        <Segment
          label="Callouts"
          hint={capturesOpen ? 'a capture is a photograph, not a frame' : hasCallouts ? 'number the regions and outline them' : 'this screen names no regions yet'}
          value={callouts}
          tone="acc"
          // A toggle, not a mode: the frame always behaves, and this only
          // decides whether the regions are numbered over the top of it.
          options={[
            { value: 'off', label: 'Off', disabled: capturesOpen || !hasCallouts },
            { value: 'on', label: 'On', disabled: capturesOpen || !hasCallouts },
          ]}
          // Picking a region belongs to the mode it was picked in; turning the
          // overlay off leaves nothing to have selected.
          onChange={(value) => onNavigate({ callouts: value, callout: undefined })}
        />
      </Labelled>
      <button
        type="button"
        disabled={!hasProposal}
        aria-pressed={changes}
        title={hasProposal ? 'Changes · outline what this proposal changed' : 'Changes · pick a proposal in the record panel first'}
        onClick={() => onNavigate({ changes: !changes })}
        className={`inline-flex h-7 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium disabled:opacity-40 ${
          changes ? 'border-sb-line-strong text-sb-attn sb-seg-on' : 'border-sb-line-strong bg-sb-surface text-sb-ink-2 hover:bg-sb-surface-2'
        }`}
      >
        <GitCompare size={14} strokeWidth={1.75} aria-hidden="true" />
        Changes
      </button>
    </div>
  );
}
