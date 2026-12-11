import { copyLink, copyText } from './clipboard';
import { useState } from 'react';
import { usePanels } from './panels';
import { PhoneCloseButton, usePhonePanel } from './phone-nav';

import {
  SECTION_LABEL,
  findRequirement,
  screensCiting,
  type BoardSpec,
} from '../catalog/spec-documents';
import type { AppCatalog } from '../../types';
import type { BoardRoute } from './route';

/**
 * The record panel's counterpart for a spec.
 *
 * The screen panel answers "what is this screen"; this answers "who has to
 * keep this promise". Today that is record-level — a screen cites a document —
 * which is honest about what the catalog knows: a drawing claims a whole spec,
 * not a line of one. When a region of a drawing can claim a single
 * requirement, this is the panel that says which regions claim the line on
 * show, and which lines nothing claims.
 */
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

export function SpecPanel({
  app,
  spec,
  requirementId,
  onNavigate,
}: {
  app: AppCatalog;
  spec: BoardSpec;
  requirementId?: string;
  onNavigate: (patch: Partial<BoardRoute>) => void;
}) {
  const [copied, setCopied] = useState(false);
  const { collapsed } = usePanels();
  const screens = screensCiting(app, spec.handle);
  const requirement = requirementId
    ? findRequirement(spec, requirementId)
    : undefined;

  const copy = async (text: string | 'link') => {
    try {
      await (text === 'link' ? copyLink() : copyText(text));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    } catch {
      setCopied(false);
    }
  };

  // On phones this panel is the Details drawer; picking a requirement opens it.
  const phonePanel = usePhonePanel(requirementId, spec.path);

  return (
    <aside
      ref={phonePanel}
      id="bd-panel"
      data-folded={collapsed ? 'true' : undefined}
      className="bd-panel sb-fold flex w-80 shrink-0 flex-col gap-6 overflow-y-auto border-l border-sb-line bg-sb-surface px-4 py-4"
      aria-label="Spec"
    >
      <PhoneCloseButton label="Close details" />
      <div className="flex items-start justify-between gap-2">
        <div>
          <h2 className="text-xl font-semibold leading-7 tracking-[-0.01em] text-sb-ink">
            {spec.specTitle}
          </h2>
          <div className="text-xs text-sb-ink-3">
            {app.name} · <span className="font-sb-mono">{spec.handle}</span>
          </div>
        </div>
        <button
          type="button"
          onClick={() => copy('link')}
          className="inline-flex h-7 shrink-0 items-center rounded-md border border-sb-line-strong bg-sb-surface px-2.5 text-xs font-medium text-sb-ink-2 hover:bg-sb-surface-2"
          title="Copy a link to exactly this view"
        >
          {copied ? 'Copied' : 'Link'}
        </button>
      </div>

      <div className="flex flex-col gap-3">
        <Field label="File">
          <span className="font-sb-mono text-xs">{spec.path}</span>
        </Field>
        {spec.status ? <Field label="Status">{spec.status}</Field> : null}
        {spec.validationPath ? (
          <Field label="Validation">
            <span className="font-sb-mono text-xs">
              {spec.validationPath.replace(/^\.\//, '')}
            </span>
          </Field>
        ) : null}
        <Field label="Sections">
          {spec.sections
            .map(
              (section) =>
                `${section.prefix}${section.requirements.length}`,
            )
            .join(' · ')}
        </Field>
      </div>

      {requirement ? (
        <div className="flex flex-col gap-1.5 border-t border-sb-line pt-4">
          <div className="flex items-center justify-between">
            <div className="rounded bg-sb-accent-soft px-1 font-sb-mono text-xs font-semibold text-sb-accent-ink">
              {spec.handle}#{requirement.id}
            </div>
            <button
              type="button"
              onClick={() => copy(`${spec.handle}#${requirement.id}`)}
              className="inline-flex h-7 items-center rounded-md border border-sb-line-strong bg-sb-surface px-2.5 text-xs font-medium text-sb-ink-2 hover:bg-sb-surface-2"
              title="Copy the citation"
            >
              Cite
            </button>
          </div>
          <div className="text-[11px] font-medium text-sb-ink-3">
            {
              SECTION_LABEL[
                spec.sections.find((section) =>
                  section.requirements.includes(requirement),
                )!.prefix
              ]
            }
          </div>
          <p className="text-[13px] leading-5 text-sb-ink-2">
            {requirement.text}
          </p>
        </div>
      ) : null}

      <div className="flex flex-col gap-1.5 border-t border-sb-line pt-4">
        <div className="text-xs font-semibold text-sb-ink-2">
          Drawn against it{' '}
          <span className="text-[11px] font-normal tabular-nums text-sb-ink-3">
            {screens.length}
          </span>
        </div>
        {screens.length === 0 ? (
          <div className="text-[13px] leading-5 text-sb-ink-3">
            No screen in {app.name} names this spec. Either nothing here has
            been drawn yet, or the screens that answer for it belong to another
            app.
          </div>
        ) : (
          screens.map((screen) => (
            <button
              key={`${screen.area}/${screen.screen}`}
              type="button"
              onClick={() =>
                onNavigate({
                  area: screen.area,
                  screen: screen.screen,
                  req: undefined,
                })
              }
              className="rounded-md border border-sb-line px-2 py-1.5 text-left text-[13px] text-sb-ink-2 hover:bg-sb-surface-2"
            >
              <span className="text-sb-ink">{screen.title}</span>
              <span className="block text-[11px] text-sb-ink-3">
                {screen.areaTitle}
              </span>
            </button>
          ))
        )}
      </div>

      <div className="mt-auto border-t border-sb-line pt-4 text-xs leading-5 text-sb-ink-3">
        A citation is <span className="font-sb-mono">{spec.handle}#B1</span>.
        Paste one into a session and the agent reads this line, the screens
        drawn against it, and the file it lives in.
      </div>
    </aside>
  );
}
