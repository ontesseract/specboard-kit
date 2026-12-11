import { Fragment, useEffect } from 'react';

import {
  SECTION_LABEL,
  claimsFor,
  coverageFor,
  coverageNote,
  isChecked,
  isCovered,
  isDrawnAgainst,
  type BoardSpec,
  type RequirementClaim,
  type RequirementPrefix,
} from '../catalog/spec-documents';
import {
  BenchSpecCoverage,
  StoriesCiting,
  benchStoriesFor,
  hasBenchStories,
} from './no-bench';
import { InlineMarkdown } from './inline-markdown';
import type { BoardRoute } from './route';

/**
 * Which sections a drawing can answer for.
 *
 * A behaviour is something a screen shows, so "nobody has drawn this" is a
 * finding. An invariant or a constraint holds across screens or in code, an
 * exclusion is a promise *not* to build something, and a question is not
 * settled yet; flagging any of those would be noise on every spec.
 */
const DRAWABLE: RequirementPrefix[] = ['B'];

function Claims({
  claims,
  onOpen,
}: {
  claims: RequirementClaim[];
  onOpen: (claim: RequirementClaim) => void;
}) {
  return (
    <>
      {claims.map((claim) => (
        <button
          key={`${claim.app}/${claim.screen}#${claim.callout}`}
          type="button"
          onClick={() => onOpen(claim)}
          title={`${claim.appName} · ${claim.screenTitle} · ${claim.calloutTitle}`}
          className="inline-flex h-5 items-center gap-1 rounded-full bg-sb-drawn-t px-2 text-[11px] font-medium text-sb-drawn hover:underline"
        >
          <span className="font-bold">{claim.number}</span>
          {claim.screenTitle}
        </button>
      ))}
    </>
  );
}

/**
 * A spec, rendered at a reading measure rather than inside a device frame.
 *
 * The board's other pages answer "what does this look like"; this one answers
 * "what did we promise". It has no size and no theme — a document has neither
 * — so the toolbar's size and theme controls are disabled while it is open.
 *
 * Ids sit in the gutter, where a citation can be read off the page and pasted
 * into a session or a comment. A gap in the numbering is a deletion: the
 * number went with the line and is never reused.
 */
const PREFIX_ORDER: RequirementPrefix[] = ['B', 'I', 'C', 'X', 'Q'];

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
      <span className="min-w-0 break-words text-[13px] tabular-nums text-sb-ink">{children}</span>
    </div>
  );
}

export function SpecPage({
  spec,
  activeRequirement,
  onSelectRequirement,
  onNavigate,
}: {
  spec: BoardSpec;
  activeRequirement?: string;
  onSelectRequirement: (requirementId: string | undefined) => void;
  onNavigate: (patch: Partial<BoardRoute>) => void;
}) {
  // Only worth flagging undrawn lines on a spec somebody is drawing against.
  const drawn = isDrawnAgainst(spec.handle);
  const coverage = coverageFor(spec);
  // Test coverage from cited scenarios, on the specs its stories cite.
  const bench = hasBenchStories(spec.path);
  const sections = [...spec.sections].sort(
    (a, b) => PREFIX_ORDER.indexOf(a.prefix) - PREFIX_ORDER.indexOf(b.prefix),
  );

  // `req` is a query parameter, not a fragment, so the browser does no anchor
  // scrolling of its own: a citation of a line below the fold opened at the
  // title with the cited line off-screen.
  useEffect(() => {
    if (!activeRequirement) return;
    document
      .getElementById(`req-${activeRequirement}`)
      ?.scrollIntoView?.({ block: 'center' });
  }, [spec.path, activeRequirement]);

  return (
    <div className="min-h-0 flex-1 overflow-y-auto bg-sb-bg">
      <div className="mx-auto flex max-w-[820px] flex-col gap-6 px-8 py-8">
        <header className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2 text-[11px] text-sb-ink-3">
            <span className="rounded bg-sb-accent-soft px-1 font-sb-mono text-xs font-semibold text-sb-accent-ink">
              {spec.handle}
            </span>
            <span className="font-sb-mono">{spec.path}</span>
          </div>
          <h1 className="text-[28px] font-bold leading-[34px] tracking-[-0.02em] text-sb-ink">
            {spec.title}
          </h1>
          <div className="flex flex-wrap gap-x-8 gap-y-3">
            {spec.status ? <Field label="Status">{spec.status}</Field> : null}
            {spec.authored ? (
              <Field label="Authored">{spec.authored}</Field>
            ) : null}
            <Field label="Requirements">{spec.requirementCount}</Field>
            {/* Counted, not claimed: what the drawings and the validation
                document between them account for. */}
            {coverage.drawable > 0 && drawn ? (
              <Field label="Drawn">
                {coverage.drawn} of {coverage.drawable} behaviours
              </Field>
            ) : null}
            {coverage.checkable ? (
              <Field
                label={
                  coverage.checked === coverage.covered ? 'Checked' : 'Covered'
                }
              >
                {coverage.covered} of {coverage.checkable}
                {/* Counted per line rather than taken from the spec's own
                    validation document, because the citation and the status
                    that decides whether it is proven can come from two
                    different files. */}
                {coverage.checked === coverage.covered
                  ? null
                  : coverage.checked
                    ? ` · ${coverage.checked} proved`
                    : ' · scenarios written, none proved'}
              </Field>
            ) : null}
          </div>
          {spec.purpose ? (
            <p className="text-[15px] leading-relaxed text-sb-ink-2">
              <InlineMarkdown text={spec.purpose} />
            </p>
          ) : null}
        </header>

        {sections.map((section) => (
          <section key={section.prefix} className="flex flex-col">
            <h2 className="mb-1 border-b border-sb-line pb-1.5 text-xl font-semibold leading-7 tracking-[-0.01em] text-sb-ink">
              {SECTION_LABEL[section.prefix]}
              <span className="ml-2 text-[11px] font-normal tabular-nums text-sb-ink-3">
                {section.requirements.length}
              </span>
            </h2>
            {section.requirements.map((requirement, index) => {
              const on = requirement.id === activeRequirement;
              const previous = section.requirements[index - 1];
              const opensGroup =
                requirement.group !== undefined &&
                requirement.group !== previous?.group;
              const claims = claimsFor(`${spec.handle}#${requirement.id}`);
              const undrawn =
                drawn &&
                claims.length === 0 &&
                DRAWABLE.includes(section.prefix);
              const covered = isCovered(spec, requirement.id);
              const checked = isChecked(spec, requirement.id);
              const cited =
                bench && benchStoriesFor(spec.path, requirement.id).length > 0;
              return (
                <Fragment key={requirement.id}>
                  {opensGroup ? (
                    <h3 className="mt-4 mb-0.5 text-xs font-semibold text-sb-ink-2">
                      {requirement.group}
                    </h3>
                  ) : null}
                  {/*
                    The line is one button and its claims are others beside
                    it, never inside it: a button in a button is invalid HTML
                    and the browsers that tolerate it fire both.
                  */}
                  <div
                    id={`req-${requirement.id}`}
                    aria-current={on ? 'true' : undefined}
                    data-requirement={requirement.id}
                    className={
                      on
                        ? 'grid grid-cols-[44px_1fr] gap-x-3 rounded-md border-b border-l-[3px] border-sb-line border-l-sb-accent bg-sb-accent-soft px-2 py-2.5'
                        : 'grid grid-cols-[44px_1fr] gap-x-3 border-b border-l-[3px] border-sb-line border-l-transparent px-2 py-2.5 hover:bg-sb-surface-2'
                    }
                  >
                    <button
                      type="button"
                      onClick={() =>
                        onSelectRequirement(on ? undefined : requirement.id)
                      }
                      className="col-span-2 grid grid-cols-[44px_1fr] gap-x-3 text-left"
                    >
                      <span className="pt-0.5 font-sb-mono text-xs font-semibold text-sb-ink-3">
                        {requirement.id}
                      </span>
                      <span className="whitespace-pre-line text-[15px] leading-6 text-sb-ink-2">
                        <InlineMarkdown text={requirement.text} />
                      </span>
                    </button>
                    {claims.length > 0 || undrawn || covered || cited ? (
                      <div className="col-start-2 mt-1.5 flex flex-wrap items-center gap-1">
                        <Claims
                          claims={claims}
                          onOpen={(claim) =>
                            onNavigate({
                              app: claim.app,
                              area: claim.area,
                              screen: claim.screen,
                              callout: claim.callout,
                              callouts: 'on',
                              req: undefined,
                            })
                          }
                        />
                        {undrawn ? (
                          <span
                            className="inline-flex h-5 items-center gap-1.5 rounded-full bg-sb-attn-t px-2 text-[11px] font-medium text-sb-attn before:size-1.5 before:rounded-full before:bg-current"
                            title="No region of any drawing claims this line"
                          >
                            Not drawn
                          </span>
                        ) : null}
                        {covered ? (
                          <span
                            className={`inline-flex h-5 items-center gap-1.5 rounded-full px-2 text-[11px] font-medium before:size-1.5 before:rounded-full before:bg-current ${checked ? 'bg-sb-checked-t text-sb-checked' : 'bg-sb-covered-t text-sb-covered'}`}
                            title={coverageNote(spec, requirement.id)}
                          >
                            {checked ? 'Checked' : 'Covered'}
                          </span>
                        ) : null}
                        {cited ? (
                          <StoriesCiting
                            specPath={spec.path}
                            id={requirement.id}
                          />
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                </Fragment>
              );
            })}
          </section>
        ))}

        {bench ? <BenchSpecCoverage specPath={spec.path} /> : null}

        {spec.changeLog.length > 0 ? (
          <section className="flex flex-col gap-1.5">
            <h2 className="mb-1 border-b border-sb-line pb-1.5 text-[15px] font-bold text-sb-ink">
              Change Log
            </h2>
            {/* Two entries can read the same — a spec merged from two
                sources repeats a date and a sentence — so the key is the
                position, not the text. */}
            {spec.changeLog.map((entry, index) => (
              <p
                key={`${index}-${entry}`}
                className="text-[13px] leading-6 text-sb-ink-2"
              >
                <InlineMarkdown text={entry} />
              </p>
            ))}
          </section>
        ) : null}
      </div>
    </div>
  );
}
