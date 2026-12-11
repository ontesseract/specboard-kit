// Reading a design system's token set from where it was written, and
// checking a record before a build compiles it. Plain JavaScript with no
// dependencies, so the CLI and the kit's build share it.
//
// A source is CSS (shadcn's `:root { --background: … } .dark { … }`) or JSON:
// `{ light, dark }`, `{ tokens: { light, dark } }`, or a shadcn registry item's
// `{ cssVars: { light, dark } }`.

const NAME = /^[a-z][a-z0-9-]{0,63}$/;
const VALUE = /^[^;{}<]{1,500}$/;
const SIZES = ['phone', 'phone-se', 'tablet', 'tablet-landscape', 'desktop', 'stage', 'wall', 'column'];
// Board records use an allowlist of CSS at-rules. Tailwind directives that load
// files or JavaScript (@import, @reference, @config, @plugin) are excluded.
// A publisher's local seed can use an installed plugin package.
const AT_RULES = new Set(['theme', 'utility', 'custom-variant', 'variant', 'apply', 'slot', 'layer', 'media', 'supports', 'container', 'keyframes', 'font-face', 'property', 'starting-style']);
const LOCAL_AT_RULES = new Set([...AT_RULES, 'plugin']);
const PACKAGE = /^(@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/;
const MAX_SOURCE_BYTES = 2 * 1024 * 1024;
const MAX_REDIRECTS = 5;
const GOOGLE_FONTS = /^https:\/\/fonts\.googleapis\.com\/css2?\?[^"'<>\\\s]+$/;

function clean(values, where) {
  const out = {};
  for (const [rawName, rawValue] of Object.entries(values ?? {})) {
    const name = rawName.replace(/^--/, '');
    const value = String(rawValue).trim();
    if (!NAME.test(name)) throw new Error(`${where}: a token is named "${rawName}"`);
    if (!VALUE.test(value)) throw new Error(`${where}: the value of ${name} isn't a CSS value`);
    out[name] = value;
  }
  return out;
}

function declarations(block) {
  const out = {};
  for (const m of block.matchAll(/--([a-z][a-z0-9-]*)\s*:\s*([^;]+);?/gi)) out[m[1]] = m[2].trim();
  return out;
}

// :root and .dark blocks, at the top level or inside @layer or @media. @theme
// and other at-rules hold no token values.
function parseCss(text) {
  const css = text.replace(/\/\*[\s\S]*?\*\//g, '');
  const tokens = { light: {}, dark: {} };
  for (const m of css.matchAll(/(?:^|(?<=[{}]))\s*([^{}@]+)\{([^{}]*)\}/g)) {
    const selector = m[1].trim();
    const inDarkMedia = /@media[^{]*prefers-color-scheme:\s*dark[^{]*\{\s*$/.test(css.slice(0, m.index));
    if (inDarkMedia || /\.dark\b|\[data-theme=['"]?dark/.test(selector)) Object.assign(tokens.dark, declarations(m[2]));
    else if (/:root|:host/.test(selector)) Object.assign(tokens.light, declarations(m[2]));
  }
  return tokens;
}

/** The token set in a source's text, `{ light, dark }`. */
export function parseTokenSource(text, where = 'the source') {
  const trimmed = text.trim();
  let tokens;
  if (trimmed.startsWith('{') && !/^\{\s*--/.test(trimmed)) {
    const json = JSON.parse(trimmed);
    tokens = json.tokens ?? json.cssVars ?? json;
  } else tokens = parseCss(trimmed);
  const out = { light: clean(tokens.light, `${where} (light)`), dark: clean(tokens.dark, `${where} (dark)`) };
  if (!Object.keys(out.light).length) throw new Error(`${where}: no light tokens (a :root block, or a "light" object)`);
  if (!Object.keys(out.dark).length) throw new Error(`${where}: no dark tokens (a .dark block, or a "dark" object)`);
  return out;
}

/** The text at an https address. Every redirect stays on https, and a source over 2 MB is refused. */
export async function fetchTokenSource(address, fetcher = fetch) {
  let url = new URL(address);
  for (let hop = 0; hop <= MAX_REDIRECTS; hop += 1) {
    if (url.protocol !== 'https:') throw new Error(`${address}: a source is read over https only (it led to ${url.href})`);
    const res = await fetcher(url, { redirect: 'manual', signal: AbortSignal.timeout(30_000) });
    const next = res.status >= 300 && res.status < 400 ? res.headers.get('location') : null;
    if (next) {
      await res.body?.cancel();
      url = new URL(next, url);
      continue;
    }
    if (!res.ok) throw new Error(`${address}: ${res.status}`);
    const tooBig = new Error(`${address}: over ${MAX_SOURCE_BYTES / 1024 / 1024} MB, too big for a token source`);
    if (Number(res.headers.get('content-length')) > MAX_SOURCE_BYTES) {
      await res.body?.cancel();
      throw tooBig;
    }
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let text = '';
    let bytes = 0;
    for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) {
      bytes += chunk.value.length;
      if (bytes > MAX_SOURCE_BYTES) {
        await reader.cancel();
        throw tooBig;
      }
      text += decoder.decode(chunk.value, { stream: true });
    }
    return text + decoder.decode();
  }
  throw new Error(`${address}: more than ${MAX_REDIRECTS} redirects`);
}

// Where the string opening at `start` closes.
function stringEnd(css, start) {
  for (let i = start + 1; i < css.length; i += 1) {
    if (css[i] === '\\') i += 1;
    else if (css[i] === css[start]) return i;
  }
  return css.length;
}

// Every at-rule as Tailwind's parser reads the CSS: a comment vanishes even in
// the middle of a name (`@imp/**/ort`), and a string or an escape isn't syntax.
function atRules(css) {
  let text = '';
  for (let i = 0; i < css.length; i += 1) {
    if (css[i] === '\\') {
      text += css.slice(i, i + 2);
      i += 1;
    } else if (css[i] === '"' || css[i] === "'") {
      const end = stringEnd(css, i);
      text += css.slice(i, end + 1);
      i = end;
    } else if (css.startsWith('/*', i)) {
      const end = css.indexOf('*/', i + 2);
      i = end < 0 ? css.length : end + 1;
    } else text += css[i];
  }
  const found = [];
  const rule = /@([^\s"'(;{}]*)([^;{}]*)/y;
  for (let i = 0; i < text.length; i += 1) {
    if (text[i] === '\\') i += 1;
    else if (text[i] === '"' || text[i] === "'") i = stringEnd(text, i);
    else if (text[i] === '@') {
      rule.lastIndex = i;
      const [, name, prelude] = rule.exec(text);
      found.push({ name, prelude });
      i += name.length;
    }
  }
  return found;
}

/** Validate board CSS. Only trusted local callers may allow installed plugins. */
export function assertRecordCss(css, where = 'css', { allowPlugins = false } = {}) {
  if (!css) return;
  const allowed = allowPlugins ? LOCAL_AT_RULES : AT_RULES;
  if (/<\/style/i.test(css)) throw new Error(`${where}: it can't contain "</style"`);
  // Our reading and Tailwind's must agree on what is a string or a comment; if
  // they don't, an at-rule can hide inside what we took for one. So a string or
  // comment that never closes is refused, and so is an at-rule name anywhere in
  // the raw text, strings and comments included, that isn't allowed, or one
  // spelled with an escape or a comment.
  for (let i = 0; i < css.length; i += 1) {
    if (css[i] === '\\') i += 1;
    else if (css[i] === '"' || css[i] === "'") {
      // As CSS reads it: an escaped newline continues the string, a bare one ends it.
      let j = i + 1;
      for (; j < css.length && css[j] !== css[i]; j += 1) {
        if (css[j] === '\\') j += 1;
        else if (/[\n\r\f]/.test(css[j])) j = css.length;
      }
      if (j >= css.length) throw new Error(`${where}: a string isn't closed on its line`);
      i = j;
    } else if (css.startsWith('/*', i)) {
      const end = css.indexOf('*/', i + 2);
      if (end < 0) throw new Error(`${where}: a comment isn't closed`);
      i = end + 1;
    }
  }
  if (/(?<!\\)@(?:\\|\/\*)/.test(css)) throw new Error(`${where}: an at-rule's name can't be escaped or broken by a comment`);
  // An @ right after a quote, as in a scoped package ("@tailwindcss/typography"),
  // can't start an at-rule in either reading, and an @ inside a word (help@example.com) can't start an at-rule either.
  const raw = [...css.matchAll(/(?<![\\"'\w.+-])@([A-Za-z_-][\w-]*)/g)].map((m) => m[1].toLowerCase());
  const bad = raw.find((name) => !allowed.has(name));
  if (bad) throw new Error(`${where}: @${bad} isn't allowed (even inside a string or a comment); a design system's CSS takes only ${[...allowed].map((r) => `@${r}`).join(', ')}`);
  const rules = atRules(css);
  for (const { name, prelude } of rules) {
    if (!allowed.has(name)) throw new Error(`${where}: @${name} isn't allowed; a design system's CSS can't read files, so it takes only ${[...allowed].map((r) => `@${r}`).join(', ')}`);
    if (name !== 'plugin') continue;
    const pkg = /^\s*(['"])([^'"]*)\1\s*$/.exec(prelude)?.[2];
    if (!pkg || !PACKAGE.test(pkg)) throw new Error(`${where}: @plugin takes an installed package, not a path ("${pkg ?? prelude.trim()}")`);
  }
  if (raw.filter((n) => n === 'plugin').length !== rules.filter((r) => r.name === 'plugin').length) throw new Error(`${where}: @plugin can't appear inside a string or a comment`);
}

/** The shape every build and CLI command holds a record to. Throws what's wrong. */
export function assertRecord(record, where = 'record', options) {
  if (!record || typeof record !== 'object') throw new Error(`${where}: not a design system record`);
  if (!/^[a-z0-9][a-z0-9-]{0,63}$/.test(record.id ?? '')) throw new Error(`${where}: id is lowercase letters, digits and dashes`);
  if (typeof record.name !== 'string' || !record.name) throw new Error(`${where}: it needs a name`);
  if (record.contract !== 'shadcn' && record.contract !== 'custom') throw new Error(`${where}: contract is "shadcn" or "custom"`);
  if (!record.tokens?.light || !record.tokens?.dark) throw new Error(`${where}: tokens are { light, dark }`);
  for (const theme of ['light', 'dark']) {
    clean(record.tokens[theme], `${where} (${theme})`);
    for (const name of Object.keys(record.tokens[theme])) if (name.startsWith('--')) throw new Error(`${where}: token ${name} is named without the --`);
  }
  assertRecordCss(record.css, `${where} css`, options);
  if (!Array.isArray(record.sizes) || !record.sizes.length || record.sizes.some((s) => !SIZES.includes(s))) throw new Error(`${where}: sizes are some of ${SIZES.join(', ')}`);
  for (const href of record.fonts?.stylesheets ?? []) if (!GOOGLE_FONTS.test(href)) throw new Error(`${where}: fonts.stylesheets are Google Fonts addresses, the one host the sandbox admits`);
  for (const face of record.fonts?.faces ?? []) {
    if (!/^data:/.test(face.src ?? '')) throw new Error(`${where}: fonts.faces carry a data: URI`);
    if (typeof face.family !== 'string' || !face.family) throw new Error(`${where}: a font face needs a family`);
    for (const v of [face.weight, face.style]) if (v !== undefined && !/^[a-z0-9 ]{1,20}$/i.test(v)) throw new Error(`${where}: a font face's weight or style isn't a CSS value`);
  }
  return record;
}

/** Only the fields a record has: what the board adds (who, when) stays out of a bundle. */
export function recordFields({ id, name, contract, tokens, css, fonts, sizes, shell, source }) {
  return { id, name, contract, tokens, sizes, ...(css ? { css } : {}), ...(fonts ? { fonts } : {}), ...(shell ? { shell } : {}), ...(source ? { source } : {}) };
}
