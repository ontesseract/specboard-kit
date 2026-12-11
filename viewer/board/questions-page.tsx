import type { AppCatalog } from '../../types';
import { appQuestions, type BoardQuestion } from '../catalog/spec-documents';
import { InlineMarkdown } from './inline-markdown';

/**
 * Every open question in an app's specs, on one page.
 *
 * Derived, not stored. A question is a `Q` line in the spec that will answer
 * it, carrying the recommendation the drawing followed; this page is an index
 * into those, rebuilt on every merge. There is nothing to save here and no
 * second copy to keep true — answering a question means deleting its line from
 * the spec and writing the Change Log entry, which is a pull request, not a
 * form. Its number is retired with it, so every line here is open.
 *
 * Grouped by spec because that is where the answer is made.
 */
function Group({
  handle,
  title,
  questions,
  onOpen,
}: {
  handle: string;
  title: string;
  questions: BoardQuestion[];
  onOpen: (question: BoardQuestion) => void;
}) {
  return (
    <section className="flex flex-col">
      <h2 className="mb-1 flex items-baseline justify-between border-b border-sb-line pb-1.5 pt-4">
        <span className="text-[15px] font-semibold text-sb-ink">
          <span className="rounded bg-sb-accent-soft px-1 font-sb-mono text-xs font-semibold text-sb-accent-ink">
            {handle}
          </span>{' '}
          {title}
        </span>
        <span className="text-[11px] font-normal tabular-nums text-sb-ink-3">
          {questions.length} open
        </span>
      </h2>
      {questions.map((question) => (
        <button
          key={`${handle}#${question.requirement.id}`}
          type="button"
          onClick={() => onOpen(question)}
          className="grid grid-cols-[44px_1fr] gap-3 border-b border-sb-line px-2 py-2.5 text-left hover:bg-sb-surface-2"
        >
          <span className="pt-0.5 font-sb-mono text-xs font-semibold text-sb-ink-3">
            {question.requirement.id}
          </span>
          <span className="whitespace-pre-line text-[15px] leading-6 text-sb-ink-2">
            <InlineMarkdown text={question.requirement.text} />
          </span>
        </button>
      ))}
    </section>
  );
}

export function QuestionsPage({
  app,
  onOpen,
}: {
  app: AppCatalog;
  onOpen: (question: BoardQuestion) => void;
}) {
  const questions = appQuestions(app);
  const bySpec = new Map<string, BoardQuestion[]>();
  for (const question of questions) {
    const key = question.spec.handle;
    bySpec.set(key, [...(bySpec.get(key) ?? []), question]);
  }

  return (
    <div className="min-h-0 flex-1 overflow-y-auto bg-sb-bg">
      <div className="mx-auto flex max-w-[820px] flex-col gap-1 px-8 py-8">
        <header className="flex flex-col gap-2 pb-2">
          <h1 className="text-[28px] font-bold leading-[34px] tracking-[-0.02em] text-sb-ink">
            Open questions
          </h1>
          <p className="text-[15px] leading-relaxed text-sb-ink-2">
            Every <span className="font-sb-mono text-[12px]">Q</span> line in{' '}
            {app.name}&rsquo;s specs, rebuilt from them on every merge. A
            question is answered in the spec that owns it — its line is
            deleted, the Change Log says why, and the behaviours it was about
            change. Nothing is decided on this page.
          </p>
          <div className="text-[11px] tabular-nums text-sb-ink-3">
            {questions.length} open · {bySpec.size} specs
          </div>
        </header>

        {questions.length === 0 ? (
          <p className="rounded-md border border-dashed border-sb-line px-4 py-6 text-center text-[12px] text-sb-ink-3">
            No spec {app.name} draws against lists an open question.
          </p>
        ) : (
          [...bySpec].map(([handle, group]) => (
            <Group
              key={handle}
              handle={handle}
              title={group[0].spec.specTitle}
              questions={group}
              onOpen={onOpen}
            />
          ))
        )}
      </div>
    </div>
  );
}
