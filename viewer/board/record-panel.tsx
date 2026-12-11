import { Check, Copy, Link as LinkIcon } from 'lucide-react';
import { useEffect, useState } from 'react';

import { copyLink as copyBoardLink, copyText } from './clipboard';
import { usePanels } from './panels';
import { PhoneCloseButton, usePhonePanel } from './phone-nav';

import type {
  AppCatalog,
  Area,
  BoardScreenState,
  BoardSizeId,
  BoardTheme,
  ScreenRecord,
} from '../../types';
import { BOARD_SIZES } from '../../sizes';
import { findSpecByHandle, findRequirement } from '../catalog/spec-documents';
import { capturePath } from './capture-panel';
import { resolveCalloutTarget } from './callout-targets';
import { InlineMarkdown } from './inline-markdown';
import type { BoardRoute } from './route';

/** Where a region goes, as a control that goes there. */
function GoesLink({
  app,
  target,
  state,
  onNavigate,
}: {
  app: AppCatalog;
  target: string;
  state: BoardScreenState;
  onNavigate: (patch: Partial<BoardRoute>) => void;
}) {
  const resolved = resolveCalloutTarget(app, target, state);
  if (!resolved) {
    return (
      <span className="rounded bg-sb-attn-t px-1.5 py-0.5 font-sb-mono text-[11px] text-sb-attn">
        {target} — nowhere
      </span>
    );
  }
  return (
    <button
      type="button"
      onClick={() => onNavigate(resolved.patch)}
      className="rounded-md border border-sb-line-strong bg-sb-surface px-1.5 py-0.5 text-xs text-sb-ink-2 hover:bg-sb-surface-2"
    >
      {resolved.label} ›
    </button>
  );
}

/**
 * A citation, resolved to the line it names.
 *
 * `example/40#B1` is a handle and an id. Quoting the requirement here is
 * the point of the whole scheme: a reviewer reads what the region promises
 * without leaving the screen, and a citation that no longer resolves shows as
 * missing rather than as a plausible-looking code.
 */
function Citation({ citation }: { citation: string }) {
  // A release ticket with no spec, cited by its id.
  if (/^T-\d{1,6}$/.test(citation)) {
    return (
      <div className="grid grid-cols-[46px_1fr] gap-2 leading-snug">
        <span className="self-start rounded bg-sb-accent-soft px-1 font-sb-mono text-xs font-semibold text-sb-accent-ink">
          {citation}
        </span>
        <span className="text-sb-ink-2">Release ticket {citation}</span>
      </div>
    );
  }
  const [handle, requirementId] = citation.split('#');
  const spec = findSpecByHandle(handle);
  const requirement =
    spec && requirementId ? findRequirement(spec, requirementId) : undefined;

  return (
    <div className="grid grid-cols-[46px_1fr] gap-2 leading-snug">
      <span className="self-start rounded bg-sb-accent-soft px-1 font-sb-mono text-xs font-semibold text-sb-accent-ink">
        {requirementId}
      </span>
      <span className={requirement ? 'text-sb-ink-2' : 'text-sb-attn'}>
        {requirement ? (
          <InlineMarkdown text={requirement.text} />
        ) : (
          `${citation} — no such requirement`
        )}
      </span>
    </div>
  );
}

const STATUS_LABEL: Record<ScreenRecord['status'], string> = {
  implemented: 'implemented — drawn from the app',
  proposed: 'proposed — not built',
  planned: 'planned',
};

/** A file path, wrapping only after a slash, with a copy button on hover. */
function PathText({ path }: { path: string }) {
  const [copied, setCopied] = useState(false);
  // Inside Spec Board's frame the shell copies only links and citations, so a
  // path's copy button shows only on the board opened on its own.
  const canCopy = typeof window !== 'undefined' && window.parent === window;
  const parts = path.split('/');
  return (
    <span className="group/path inline-flex max-w-full items-start gap-1">
      <span className="min-w-0 font-sb-mono text-xs text-sb-ink [overflow-wrap:normal] [word-break:normal]">
        {parts.map((part, index) => (
          <span key={index}>
            {part}
            {index < parts.length - 1 ? (
              <>
                /<wbr />
              </>
            ) : null}
          </span>
        ))}
      </span>
      {canCopy ? (
        <button
          type="button"
          onClick={async () => {
            try {
              await copyText(path);
              setCopied(true);
              window.setTimeout(() => setCopied(false), 1400);
            } catch {
              setCopied(false);
            }
          }}
          className="shrink-0 rounded p-0.5 text-sb-ink-3 opacity-0 hover:bg-sb-surface-2 hover:text-sb-ink focus-visible:opacity-100 group-hover/path:opacity-100"
          title={copied ? 'Copied' : 'Copy the path'}
          aria-label={copied ? 'Copied' : `Copy ${path}`}
        >
          {copied ? <Check size={12} strokeWidth={1.75} aria-hidden="true" /> : <Copy size={12} strokeWidth={1.75} aria-hidden="true" />}
        </button>
      ) : null}
    </span>
  );
}

/** An inspector row: an 11 px label above a 13 px value (design/10). */
function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex flex-col gap-0.5">
      <span className="text-[11px] font-medium text-sb-ink-3">{label}</span>
      <span className="min-w-0 break-words text-[13px] leading-5 text-sb-ink">{children}</span>
    </div>
  );
}

type Tab = 'details' | 'decisions' | 'callouts' | 'history';

type RecordPanelProps = {
  app: AppCatalog;
  area: Area;
  screen: ScreenRecord;
  size: BoardSizeId;
  theme: BoardTheme;
  state: BoardScreenState;
  route: BoardRoute;
  /** The region the viewer resolved as selected — not the raw address, which
   * canonicalisation rewrites without a `hashchange`. */
  activeCallout?: string;
  onNavigate: (patch: Partial<BoardRoute>) => void;
};

export function RecordPanel({
  app,
  area,
  screen,
  size,
  theme,
  state,
  route,
  activeCallout,
  onNavigate,
}: RecordPanelProps) {
  const [copied, setCopied] = useState(false);
  const proposals = screen.proposals ?? [];
  const callouts = screen.callouts ?? [];
  const activeProposal = proposals.find(
    (proposal) => proposal.id === route.proposal,
  );
  const sizes = screen.sizes ?? app.sizes;
  const { collapsed } = usePanels();

  // Tabs group the record's fields; none is dropped (design/10 B8). Picking a
  // region on the frame or in the legend opens Callouts, where it is.
  const [tab, setTab] = useState<Tab>('details');
  useEffect(() => {
    if (activeCallout) setTab('callouts');
  }, [activeCallout]);
  useEffect(() => {
    setTab((current) => (current === 'callouts' && callouts.length === 0 ? 'details' : current));
  }, [screen.id, callouts.length]);

  // On phones this panel is the Details drawer, behind the toolbar's button.
  const phonePanel = usePhonePanel();

  const copyLink = async () => {
    try {
      await copyBoardLink();
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    } catch {
      setCopied(false);
    }
  };

  const tabs: { id: Tab; label: string; count?: number }[] = [
    { id: 'details', label: 'Details' },
    { id: 'decisions', label: 'Decisions', count: screen.decisions.length },
    { id: 'callouts', label: 'Callouts', count: callouts.length },
    { id: 'history', label: 'History', count: screen.history.length },
  ];

  return (
    <aside
      ref={phonePanel}
      id="bd-panel"
      data-folded={collapsed ? 'true' : undefined}
      className="bd-panel sb-fold flex w-80 shrink-0 flex-col overflow-y-auto border-l border-sb-line bg-sb-surface"
      aria-label="Screen record"
    >
      <PhoneCloseButton label="Close details" />
      <div className="flex items-start justify-between gap-2 px-4 pt-4">
        <div className="min-w-0">
          <h2 className="text-xl font-semibold leading-7 tracking-[-0.01em] text-sb-ink">
            {screen.title}
          </h2>
          <div className="text-xs text-sb-ink-3">
            {app.name} · {area.title}
          </div>
        </div>
        <button
          type="button"
          onClick={copyLink}
          className="inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md border border-sb-line-strong bg-sb-surface px-2.5 text-xs font-medium text-sb-ink-2 hover:bg-sb-surface-2"
          title="Copy a link to exactly this view"
        >
          <LinkIcon size={14} strokeWidth={1.75} aria-hidden="true" />
          {copied ? 'Copied' : 'Link'}
        </button>
      </div>

      <div
        role="tablist"
        aria-label="Record"
        className="mt-3 flex gap-1 border-b border-sb-line px-3"
        // The arrows move between tabs here, not between screens: the board's
        // own arrow keys listen on the window, so the press stops at the tabs.
        onKeyDown={(event) => {
          // Alt+arrows are the browser's Back and Forward; leave modified keys alone.
          if (event.altKey || event.metaKey || event.ctrlKey || event.shiftKey) return;
          const order = tabs.map((entry) => entry.id);
          const at = order.indexOf(tab);
          const next =
            event.key === 'ArrowRight' ? order[(at + 1) % order.length]
            : event.key === 'ArrowLeft' ? order[(at - 1 + order.length) % order.length]
            : event.key === 'Home' ? order[0]
            : event.key === 'End' ? order[order.length - 1]
            : null;
          if (!next) return;
          event.preventDefault();
          event.stopPropagation();
          setTab(next);
          document.getElementById(`bd-tab-${next}`)?.focus();
        }}
      >
        {tabs.map((entry) => {
          const on = entry.id === tab;
          return (
            <button
              key={entry.id}
              id={`bd-tab-${entry.id}`}
              type="button"
              role="tab"
              aria-selected={on}
              tabIndex={on ? 0 : -1}
              aria-controls={`bd-tabpanel-${entry.id}`}
              onClick={() => setTab(entry.id)}
              className={`-mb-px inline-flex h-8 items-center gap-1 border-b-2 px-1.5 text-xs font-medium ${
                on ? 'border-sb-accent text-sb-ink' : 'border-transparent text-sb-ink-2 hover:text-sb-ink'
              }`}
            >
              {entry.label}
              {entry.count !== undefined ? <span className="text-[11px] tabular-nums text-sb-ink-3">{entry.count}</span> : null}
            </button>
          );
        })}
      </div>

      <div id={`bd-tabpanel-${tab}`} role="tabpanel" aria-labelledby={`bd-tab-${tab}`} className="flex flex-col gap-6 px-4 py-4">
        {tab === 'details' ? (
          <>
            <div className="flex flex-col gap-3">
              {screen.route ? (
                <Field label="Route">
                  <PathText path={`${screen.routeRoot ?? app.routeRoot}/${screen.route}`} />
                </Field>
              ) : (
                <Field label="Route">
                  <span className="text-sb-ink-2">None: a page, not a screen the app routes to</span>
                </Field>
              )}
              {screen.component ? (
                <Field label="Component">
                  <PathText path={screen.component} />
                </Field>
              ) : null}
              <Field label="Spec">
                {screen.specs.map((spec, index) => (
                  <span key={spec.id}>
                    {index > 0 ? ' · ' : ''}
                    <span title={spec.path}>
                      <span className="font-sb-mono text-xs">{spec.id}</span> {spec.title}
                    </span>
                  </span>
                ))}
              </Field>
              <Field label="Status">
                <span
                  className={
                    screen.status === 'proposed' ? 'text-sb-attn' : undefined
                  }
                >
                  {STATUS_LABEL[screen.status]}
                </span>
                {screen.baseline ? (
                  <>
                    {' · matches '}
                    <span className="font-sb-mono text-xs">{screen.baseline}</span>
                  </>
                ) : null}
              </Field>
              <Field label="Shows as">{screen.presentation.replace('-', ' ')}</Field>
              <Field label="Sizes">
                {sizes.map((id) => BOARD_SIZES[id].label.split(' ')[0]).join(' · ')}
              </Field>
              <Field label="States">{screen.states.join(' · ')}</Field>
              <Field label="Capture">
                <span className="text-sb-attn">None yet · v2</span>
                <span className="block">
                  <PathText path={capturePath(app, area, screen, BOARD_SIZES[size], theme, state)} />
                </span>
              </Field>
            </div>

            {proposals.length > 0 ? (
              <div className="flex flex-col gap-1.5 border-t border-sb-line pt-4">
                <div className="text-xs font-semibold text-sb-ink-2">Proposals</div>
                <button
                  type="button"
                  onClick={() =>
                    onNavigate({ proposal: undefined, changes: undefined })
                  }
                  className={
                    !activeProposal
                      ? 'rounded-md border-l-2 border-sb-accent bg-sb-accent-soft px-2 py-1.5 text-left text-xs text-sb-accent-ink'
                      : 'rounded-md border border-sb-line px-2 py-1.5 text-left text-xs text-sb-ink-2 hover:bg-sb-surface-2'
                  }
                >
                  Baseline · what is built
                </button>
                {proposals.map((proposal) => {
                  const on = proposal.id === activeProposal?.id;
                  return (
                    <button
                      key={proposal.id}
                      type="button"
                      onClick={() =>
                        onNavigate({ proposal: proposal.id, changes: true })
                      }
                      className={
                        on
                          ? 'rounded-md border-l-2 border-sb-accent bg-sb-accent-soft px-2 py-1.5 text-left text-xs text-sb-accent-ink'
                          : 'rounded-md border border-sb-line px-2 py-1.5 text-left text-xs text-sb-ink-2 hover:bg-sb-surface-2'
                      }
                    >
                      <span className="font-semibold">{proposal.title}</span>
                      <span className="block text-[11px] opacity-80">
                        {proposal.status} · {proposal.opened}
                        {proposal.source ? ` · ${proposal.source}` : ''}
                      </span>
                    </button>
                  );
                })}
                {activeProposal ? (
                  <ol className="mt-1 flex flex-col gap-1.5">
                    {activeProposal.changes.map((change) => (
                      <li
                        key={change.id}
                        className="grid grid-cols-[18px_1fr] gap-2 text-[13px] leading-5 text-sb-ink-2"
                      >
                        <span className="mt-0.5 inline-flex size-[18px] items-center justify-center rounded-full bg-sb-attn-t text-[11px] font-semibold tabular-nums text-sb-attn">
                          {change.id}
                        </span>
                        <span>{change.note}</span>
                      </li>
                    ))}
                  </ol>
                ) : null}
              </div>
            ) : null}

            <p className="border-t border-sb-line pt-4 text-xs leading-5 text-sb-ink-3">
              Paste the link into a session to work on this screen: the module, its
              record and the spec it names are all in the repo.
            </p>
          </>
        ) : null}

        {tab === 'callouts' ? (
          callouts.length > 0 ? (
            <div className="flex flex-col gap-1.5">
              <div className="text-[11px] text-sb-ink-3">
                {callouts.length} · click a region
              </div>
              {callouts.map((callout, index) => {
                const on = callout.id === activeCallout;
                return (
                  <div key={callout.id} className="flex flex-col gap-1">
                    <button
                      type="button"
                      // A capture has no frame to mark, so the legend cannot
                      // select into it either: the toolbar says Off and this
                      // would have written a selection the viewer strips.
                      disabled={route.view === 'capture'}
                      onClick={() =>
                        onNavigate({
                          callout: on ? undefined : callout.id,
                          // Picking one from the legend turns the overlay on, or
                          // the region it names is invisible in the frame.
                          callouts: 'on',
                        })
                      }
                      className={
                        on
                          ? 'grid grid-cols-[18px_1fr] items-center gap-2 rounded-md border-l-2 border-sb-accent bg-sb-accent-soft px-2 py-1.5 text-left text-[13px] text-sb-accent-ink'
                          : 'grid grid-cols-[18px_1fr] items-center gap-2 rounded-md px-2 py-1.5 text-left text-[13px] text-sb-ink-2 hover:bg-sb-surface-2'
                      }
                    >
                      <span className="inline-flex size-[18px] items-center justify-center rounded-full bg-sb-accent text-[11px] font-semibold tabular-nums text-sb-on-accent">
                        {index + 1}
                      </span>
                      <span className="truncate text-sb-ink">{callout.title}</span>
                    </button>
                    {on ? (
                      <div className="flex flex-col gap-2 rounded-md bg-sb-surface-2 px-2.5 py-2 text-[13px] leading-5 text-sb-ink-2">
                        {callout.does ? <p>{callout.does}</p> : null}
                        {callout.spec && callout.spec.length > 0 ? (
                          <div className="flex flex-col gap-1">
                            <div className="text-[11px] font-medium text-sb-ink-3">
                              Promises
                            </div>
                            {callout.spec.map((citation) => (
                              <Citation key={citation} citation={citation} />
                            ))}
                          </div>
                        ) : null}
                        {callout.goes && callout.goes.length > 0 ? (
                          <div className="flex flex-col gap-1">
                            <div className="text-[11px] font-medium text-sb-ink-3">
                              Goes
                            </div>
                            <div className="flex flex-wrap gap-1">
                              {callout.goes.map((target) => (
                                <GoesLink
                                  key={target}
                                  app={app}
                                  state={state}
                                  target={target}
                                  onNavigate={onNavigate}
                                />
                              ))}
                            </div>
                          </div>
                        ) : null}
                        {callout.note ? (
                          <p className="text-sb-ink-3">{callout.note}</p>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>
          ) : (
            <p className="text-[13px] text-sb-ink-3">This screen names no regions yet.</p>
          )
        ) : null}

        {tab === 'decisions' ? (
          screen.decisions.length > 0 ? (
            <div className="flex flex-col gap-3">
              {screen.decisions.map((decision) => (
                <div
                  key={decision.title}
                  className="text-[13px] leading-5 text-sb-ink-2"
                >
                  <span className="font-semibold text-sb-ink">
                    {decision.title}
                  </span>{' '}
                  {decision.note}
                  {decision.spec ? (
                    <span className="ml-1 font-sb-mono text-xs text-sb-ink-3">
                      {decision.spec}
                    </span>
                  ) : null}
                </div>
              ))}
            </div>
          ) : (
            <p className="text-[13px] text-sb-ink-3">No decisions recorded for this screen.</p>
          )
        ) : null}

        {tab === 'history' ? (
          screen.history.length > 0 ? (
            <div className="flex flex-col gap-2">
              {screen.history.map((entry) => (
                <div
                  key={`${entry.date}-${entry.note}`}
                  className="text-[13px] leading-5 text-sb-ink-2"
                >
                  <span className="text-xs tabular-nums text-sb-ink-3">{entry.date}</span> · {entry.note}
                  {entry.pr ? <span className="font-sb-mono text-xs text-sb-ink-3"> · PR #{entry.pr}</span> : ''}
                </div>
              ))}
            </div>
          ) : (
            <p className="text-[13px] text-sb-ink-3">No history yet.</p>
          )
        ) : null}
      </div>
    </aside>
  );
}
