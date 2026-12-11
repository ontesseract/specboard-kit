import type { ReactNode } from 'react';

/**
 * The inline markdown a requirement actually uses, and nothing else.
 *
 * A spec's contract lines are prose with code spans, emphasis and the
 * occasional link — `text-base`, **the** rule, [a doc](path). Shipping a
 * markdown library to the board to render that would add a dependency, a
 * sanitiser and a stylesheet for a job four rules do, and the board's own
 * screens are all drawn by hand from the same instinct.
 *
 * Block structure is deliberately not handled: a requirement is one paragraph
 * by the time it reaches here, because the parser rejoins its continuation
 * lines. Anything richer than this is read in the file, which the page links.
 */
const TOKEN =
  /(`[^`]+`)|(\*\*[^*]+\*\*)|(\[[^\]]+\]\([^)]+\))|(~~[^~]+~~)|(_[^_]+_)/g;

/**
 * Emphasis nests: a spec writes `**… _published_ …**`, and rendering the
 * inner underscores literally is worse than not marking them at all. Code
 * spans do not — backticks are verbatim by definition — so only the marks
 * that carry prose recurse.
 */
function inner(text: string): ReactNode {
  // A fresh, non-global copy: `TOKEN` carries `g`, and `test` on a global
  // regex advances `lastIndex`, so asking it twice answers differently.
  return new RegExp(TOKEN.source).test(text) ? (
    <InlineMarkdown text={text} />
  ) : (
    text
  );
}

export function InlineMarkdown({ text }: { text: string }): ReactNode {
  const nodes: ReactNode[] = [];
  let cursor = 0;
  let key = 0;

  for (const match of text.matchAll(TOKEN)) {
    const index = match.index ?? 0;
    if (index > cursor) nodes.push(text.slice(cursor, index));
    const [token] = match;

    if (token.startsWith('`')) {
      nodes.push(
        <code
          key={(key += 1)}
          className="rounded bg-sb-surface-2 px-1 py-px font-sb-mono text-[0.9em] text-sb-ink"
        >
          {token.slice(1, -1)}
        </code>,
      );
    } else if (token.startsWith('**')) {
      nodes.push(
        <strong key={(key += 1)} className="font-semibold text-sb-ink">
          {inner(token.slice(2, -2))}
        </strong>,
      );
    } else if (token.startsWith('[')) {
      const label = token.slice(1, token.indexOf(']'));
      // A spec's links are repo-relative paths, which resolve to nothing from
      // the board. The target is shown on hover rather than made clickable,
      // because a link that goes nowhere is worse than text.
      const target = token.slice(token.indexOf('](') + 2, -1);
      nodes.push(
        <span
          key={(key += 1)}
          title={target}
          className="underline decoration-sb-line underline-offset-2"
        >
          {inner(label)}
        </span>,
      );
    } else if (token.startsWith('~~')) {
      nodes.push(
        <s key={(key += 1)} className="text-sb-ink-3">
          {inner(token.slice(2, -2))}
        </s>,
      );
    } else {
      nodes.push(
        <em key={(key += 1)} className="italic">
          {inner(token.slice(1, -1))}
        </em>,
      );
    }

    cursor = index + token.length;
  }

  if (cursor < text.length) nodes.push(text.slice(cursor));
  return <>{nodes}</>;
}
