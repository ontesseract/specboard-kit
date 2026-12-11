// Bundle the viewer and the configured catalog into one sandboxed HTML document.
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { compile, optimize } from '@tailwindcss/node';
import { Scanner } from '@tailwindcss/oxide';
import { build as esbuild } from 'esbuild';
import postcss from 'postcss';

import { assertRecord, recordFields } from './design-system-source.mjs';
import { collectScreenSources } from './sources.mjs';
import { KIT_NAME, KIT_VERSION } from './version.mjs';

const KIT = path.dirname(fileURLToPath(import.meta.url));
const VIEWER = path.join(KIT, 'viewer');
const require_ = createRequire(import.meta.url);
// Forward slashes, so a Windows path is a usable CSS import.
const posix = (p) => p.split(path.sep).join('/');

const CHROME_FONTS = 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;600&display=swap';
const ASSETS = ['.ttf', '.otf', '.woff', '.woff2', '.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg', '.mp3', '.mp4'];
// One copy of these however the repo's own node_modules are laid out: drawings
// and the kit share React's context.
const SINGLETON = /^(react|react-dom)(\/.*)?$/;

const APP_ID = /^[a-z0-9][a-z0-9-]*$/;
const KIT_IMPORT = new RegExp(`^${KIT_NAME.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(/.*)?$`);
// The kit's earlier name. Catalogs written before the rename still import it.
const LEGACY_KIT_IMPORT = /^@specboard\/kit(\/.*)?$/;

export function readConfig(file) {
  const config = JSON.parse(readFileSync(file, 'utf8'));
  const invalid = (field, expected) => { throw new Error(`${file}: "${field}" must be ${expected}`); };
  const isString = (value) => typeof value === 'string' && !!value.trim();
  if (!config || !isString(config.catalog)) invalid('catalog', 'the path of the module exporting BOARD_APPS');
  const dir = path.dirname(path.resolve(file));
  const list = (key, valid, expected) => {
    const value = Object.hasOwn(config, key) ? config[key] : [];
    if (!Array.isArray(value) || !value.every(valid)) invalid(key, expected);
    return value;
  };
  const paths = (key) => list(key, isString, 'an array of paths').map((p) => path.resolve(dir, p));
  const alias = list('alias', (a) => a && isString(a.find) && isString(a.replacement), 'an array of find and replacement pairs').map((a) => ({
    find: new RegExp(a.find),
    replacement: a.replacement.startsWith('.') ? posix(path.resolve(dir, a.replacement)) : a.replacement,
  }));
  if (Object.hasOwn(config, 'notes') && typeof config.notes !== 'boolean') invalid('notes', 'a boolean');
  const noteCatalogs = Object.hasOwn(config, 'noteCatalogs') ? config.noteCatalogs : {};
  if (!noteCatalogs || typeof noteCatalogs !== 'object' || Array.isArray(noteCatalogs)
    || !Object.entries(noteCatalogs).every(([app, entry]) => APP_ID.test(app) && isString(entry))) {
    invalid('noteCatalogs', 'an object mapping app ids to catalog paths');
  }
  return {
    dir,
    configFile: path.resolve(file),
    catalog: path.resolve(dir, config.catalog),
    designSystems: paths('designSystems'),
    styles: paths('styles'),
    alias,
    fonts: list('fonts', (url) => isString(url) && URL.canParse(url) && new URL(url).origin === 'https://fonts.googleapis.com', 'an array of HTTPS Google Fonts URLs'),
    notes: config.notes !== false,
    noteCatalogs: Object.fromEntries(Object.entries(noteCatalogs).map(([app, entry]) => [app, path.resolve(dir, entry)])),
    // Files or directories git doesn't track (generated inputs) whose source
    // may still be uploaded beside the board (sources.mjs).
    sourceInclude: paths('sourceInclude'),
  };
}

export function readSeedRecords(config) {
  return config.designSystems.map((file) => assertRecord(JSON.parse(readFileSync(file, 'utf8')), file, { allowPlugins: true }));
}

// What the viewer needs of a record at runtime: its CSS is already compiled.
const runtimeRecord = ({ css: _css, ...rest }) => rest;

function boardPlugin(config, systems, { catalog, virtualApps }) {
  return {
    name: 'board-kit',
    setup(b) {
      b.onResolve({ filter: /^virtual:board-apps$/ }, () => (virtualApps ? { path: 'apps', namespace: 'board-virtual' } : { path: catalog }));
      b.onResolve({ filter: /^virtual:spec-documents$/ }, () => ({ path: 'specs', namespace: 'board-virtual' }));
      b.onResolve({ filter: /^virtual:board-design-systems$/ }, () => ({ path: 'design-systems', namespace: 'board-virtual' }));
      b.onLoad({ filter: /.*/, namespace: 'board-virtual' }, (args) => {
        if (args.path === 'specs') return { contents: 'export const SPEC_DOCUMENTS = {};', loader: 'js' };
        if (args.path === 'design-systems') return { contents: `export const BOARD_DESIGN_SYSTEMS = ${JSON.stringify(Object.fromEntries(systems.map((s) => [s.id, runtimeRecord(s)])))};`, loader: 'js' };
        return { contents: virtualApps, loader: 'js', resolveDir: config.dir };
      });
      // The viewer and every drawing share the same kit and React contexts.
      b.onResolve({ filter: LEGACY_KIT_IMPORT }, (args) =>
        b.resolve(args.path.replace(LEGACY_KIT_IMPORT, `${KIT_NAME}$1`), { resolveDir: KIT, kind: args.kind, pluginData: 'kit' }));
      b.onResolve({ filter: KIT_IMPORT }, (args) =>
        args.pluginData === 'kit' ? undefined : b.resolve(args.path, { resolveDir: KIT, kind: args.kind, pluginData: 'kit' }));
      b.onResolve({ filter: SINGLETON }, (args) =>
        args.pluginData === 'react' ? undefined : b.resolve(args.path, { resolveDir: KIT, kind: args.kind, pluginData: 'react' }));
      for (const a of config.alias) {
        b.onResolve({ filter: a.find }, (args) => {
          // The kit's own imports never go through the app's aliases: an app may alias
          // its own scope (platform maps @ontesseract/* to vendored sources).
          if (args.pluginData === 'aliased' || args.pluginData === 'kit') return undefined;
          return b.resolve(args.path.replace(a.find, a.replacement), { resolveDir: args.resolveDir, kind: args.kind, importer: args.importer, pluginData: 'aliased' });
        });
      }
      b.onResolve({ filter: /\?raw$/ }, async (args) => {
        const r = await b.resolve(args.path.replace(/\?raw$/, ''), { resolveDir: args.resolveDir, kind: args.kind, importer: args.importer });
        return r.errors.length ? r : { path: r.path, namespace: 'board-raw' };
      });
      b.onLoad({ filter: /.*/, namespace: 'board-raw' }, (args) => ({ contents: readFileSync(args.path, 'utf8'), loader: 'text' }));
    },
  };
}

function bundle(config, systems, { entry, platform, catalog = config.catalog, virtualApps, outfile, sourcemap = false }) {
  return esbuild({
    entryPoints: [entry],
    bundle: true,
    format: 'esm',
    platform,
    target: 'es2022',
    jsx: 'automatic',
    minify: platform === 'browser',
    metafile: true,
    // The manifest's map says which file defines each drawing (sources.mjs).
    sourcemap,
    sourcesContent: false,
    write: Boolean(outfile),
    outfile,
    // The repo's own tsconfig (paths, JSX settings) has no say in a kit build.
    tsconfigRaw: '{}',
    define: { 'process.env.NODE_ENV': '"production"', 'import.meta.hot': 'undefined' },
    loader: { ...Object.fromEntries(ASSETS.map((ext) => [ext, 'dataurl'])), '.css': 'empty' },
    logLevel: 'warning',
    plugins: [boardPlugin(config, systems, { catalog, virtualApps })],
  });
}

// Every source file in the bundle, split between the engine (viewer and kit)
// and the drawings.
function bundleInputs(metafile, root) {
  const engine = [];
  const drawings = [];
  const kit = `${posix(KIT)}/`;
  for (const input of Object.keys(metafile.inputs)) {
    if (input.includes(':') && !/^[A-Za-z]:/.test(input)) continue; // a virtual module
    const file = posix(path.resolve(root, input));
    if (!/\.(tsx|ts|jsx|js|mjs)$/.test(file)) continue;
    if (file.startsWith(kit)) engine.push(file);
    else if (!file.includes('/node_modules/')) drawings.push(file);
  }
  return { engine, drawings };
}

function candidates(files) {
  return new Scanner({ sources: [] }).scanFiles(files.map((file) => ({ content: readFileSync(file, 'utf8'), extension: path.extname(file).slice(1) })));
}

async function tailwind(css, base, files) {
  const compiler = await compile(css, { base, onDependency: () => {} });
  return compiler.build(candidates(files));
}

// A record's CSS is compiled on the publisher's machine, so it can't name files.
const PACKAGE_DIR = (name) => posix(path.dirname(require_.resolve(`${name}/theme.css`)));

export function designSystemSource(system) {
  const tw = PACKAGE_DIR('tailwindcss');
  return [
    '@layer theme, base, components, utilities;',
    `@import "${tw}/theme.css" layer(theme);`,
    `@import "${tw}/utilities.css" layer(utilities);`,
    `@import "${posix(KIT)}/variants.css";`,
    ...(system.contract === 'shadcn' ? [`@import "${posix(KIT)}/shadcn-theme.css";`] : []),
    system.css ?? '',
  ].join('\n');
}

// Prefixes every selector with the frame's attribute, so a design system's
// classes reach only its own frames. `:root` and `:host` (where Tailwind puts
// the theme's variables) become the frame itself. @keyframes stay global: two
// systems can't define the same animation name differently.
export function scopeCss(css, id) {
  const scope = `[data-design-system="${id}"]`;
  const root = postcss.parse(css);
  root.walkRules((rule) => {
    if (rule.parent?.type === 'atrule' && /keyframes$/i.test(rule.parent.name)) return;
    if (rule.parent?.type === 'rule') return; // inside a rule that's already scoped
    rule.selectors = rule.selectors.map((s) => {
      const selector = s.trim();
      if (/^(:root|:host|html|body)$/.test(selector)) return scope;
      // The root's siblings would become the frame's: the board around it.
      if (/^(:root|:host|html|body)\s*[+~]/.test(selector)) return `${scope} ${selector}`;
      if (/^(:root|:host|html|body)[ >]/.test(selector)) return `${scope}${selector.replace(/^(:root|:host|html|body)/, '')}`;
      return `${scope} ${selector}`;
    });
  });
  return root.toString();
}

const fontFaces = (system) =>
  (system.fonts?.faces ?? []).map((f) => `@font-face{font-family:${JSON.stringify(f.family)};src:url(${JSON.stringify(f.src)});font-weight:${f.weight ?? 'normal'};font-style:${f.style ?? 'normal'};font-display:swap}`).join('');

async function compileSystem(system, drawings, dir) {
  const compiled = await tailwind(designSystemSource(system), posix(dir), drawings);
  const flat = optimize(compiled, { minify: false });
  const scoped = fontFaces(system) + scopeCss(typeof flat === 'string' ? flat : flat.code, system.id);
  const out = optimize(scoped, { minify: true });
  return typeof out === 'string' ? out : out.code;
}

function assemble({ title, chrome, systems, sheets, js, fonts, sourcesDigest }) {
  const links = [...new Set([CHROME_FONTS, ...fonts, ...systems.flatMap((s) => s.fonts?.stylesheets ?? [])])];
  const css = [chrome, ...sheets.map((s) => s.css)];
  if (css.some((c) => /<\/style/i.test(c))) throw new Error('A stylesheet contains "</style"');
  if (/<\/script/i.test(js)) throw new Error('The bundle contains "</script"');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>${title.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</title>
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="color-scheme" content="light dark" />
<meta name="specboard-kit" content="${KIT_VERSION}">
${sourcesDigest ? `<meta name="specboard-sources" content="${sourcesDigest}">\n` : ''}<link rel="preconnect" href="https://fonts.googleapis.com" />
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
${links.map((href) => `<link rel="stylesheet" href="${href.replace(/&/g, '&amp;').replace(/"/g, '&quot;')}" />`).join('\n')}
<style>${chrome}</style>
${sheets.map((s) => `<style data-design-system="${s.id}">${s.css}</style>`).join('\n')}
</head>
<body>
<div id="root"></div>
<script type="module">${js}</script>
</body>
</html>
`;
}

/**
 * Runs the manifest module in node: which screens exist and which apps draw
 * them, and each screen's record and source files (sources.mjs).
 */
async function appIndex(config, systems, outDir) {
  const dir = mkdtempSync(path.join(outDir, '.manifest-'));
  const outfile = path.join(dir, 'manifest.mjs');
  try {
    const { metafile } = await bundle(config, systems, { entry: path.join(VIEWER, 'manifest.ts'), platform: 'node', outfile, sourcemap: 'external' });
    const m = await import(pathToFileURL(outfile).href);
    const sources = config.configFile
      ? collectScreenSources({ screens: m.buildScreenRecords(), bundleFile: outfile, mapFile: `${outfile}.map`, metafile, configFile: config.configFile, catalog: config.catalog, include: config.sourceInclude ?? [] })
      : null;
    return { manifest: m.buildManifest(), notes: m.buildNotesIndex(), apps: m.buildAppIndex(), sources };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/**
 * Builds the board, its screen manifest and its notes pages into `outDir`,
 * the files `screens-publish` sends: board.html, manifest.json, notes.json
 * and notes/<app>/notes.html.
 */
export async function buildBoard({ config, outDir, designSystems: records = readSeedRecords(config) }) {
  const designSystems = records.map(recordFields);
  const seen = new Set();
  for (const s of designSystems) {
    // Publish validates any API records before passing them to this builder.
    assertRecord(s, s.id, { allowPlugins: true });
    if (seen.has(s.id)) throw new Error(`Two design systems are named ${s.id}`);
    seen.add(s.id);
  }
  mkdirSync(outDir, { recursive: true });
  const { manifest, notes, apps, sources } = await appIndex(config, designSystems, outDir);
  const missing = apps.filter((a) => a.designSystem && !seen.has(a.designSystem));
  if (missing.length) throw new Error(`No record for design system: ${[...new Set(missing.map((a) => a.designSystem))].join(', ')} (used by ${missing.map((a) => a.id).join(', ')})`);
  const used = designSystems.filter((s) => apps.some((a) => a.designSystem === s.id));
  const legacy = apps.some((a) => !a.designSystem);

  const styles = readFileSync(path.join(VIEWER, 'styles.css'), 'utf8').replace(
    '@import "../shadcn-theme.css";',
    (theme) => [theme, ...(config.styles ?? []).map((file) => `@import ${JSON.stringify(posix(file))};`)].join('\n'),
  );
  // Each screen's record and source files, which publish sends beside the
  // board (T-646). The board names their sha256, so publish sends these and
  // no other build's.
  const sourcesText = sources ? JSON.stringify(sources) : null;
  const sourcesDigest = sourcesText === null ? null : createHash('sha256').update(sourcesText, 'utf8').digest('hex');
  const page = async (entry, title, catalog, virtualApps, digest = null) => {
    const result = await bundle(config, used, { entry, platform: 'browser', catalog, virtualApps });
    const js = result.outputFiles[0].text;
    const { engine, drawings } = bundleInputs(result.metafile, process.cwd());
    // Apps without a design system use the same sheet as the board's controls.
    const chrome = optimize(await tailwind(styles, posix(VIEWER), legacy ? [...engine, ...drawings] : engine), { minify: true });
    const sheets = await Promise.all(used.map(async (s) => ({ id: s.id, css: await compileSystem(s, drawings, config.dir) })));
    return assemble({ title, chrome: typeof chrome === 'string' ? chrome : chrome.code, systems: used, sheets, js, fonts: config.fonts, sourcesDigest: digest });
  };

  writeFileSync(path.join(outDir, 'board.html'), await page(path.join(VIEWER, 'main.tsx'), 'Screens', undefined, undefined, sourcesDigest));
  writeFileSync(path.join(outDir, 'manifest.json'), JSON.stringify(manifest));
  if (sourcesText !== null) writeFileSync(path.join(outDir, 'screens-source.json'), sourcesText);
  else rmSync(path.join(outDir, 'screens-source.json'), { force: true });
  const pages = config.notes ? notes : [];
  for (const n of pages) {
    if (!APP_ID.test(n.app)) throw new Error('A notes page needs a slug as its app id');
    const dir = path.join(outDir, 'notes', n.app);
    mkdirSync(dir, { recursive: true });
    // The notes page draws BOARD_APPS[0]: the app whose notes these are.
    const catalog = config.noteCatalogs && Object.hasOwn(config.noteCatalogs, n.app) ? config.noteCatalogs[n.app] : config.catalog;
    const virtualApps = `export * from ${JSON.stringify(posix(catalog))};\nimport { BOARD_APPS as all } from ${JSON.stringify(posix(catalog))};\nexport const BOARD_APPS = [...all.filter((a) => a.id === ${JSON.stringify(n.app)}), ...all.filter((a) => a.id !== ${JSON.stringify(n.app)})];`;
    writeFileSync(path.join(dir, 'notes.html'), await page(path.join(VIEWER, 'notes-main.tsx'), `${n.name} notes`, catalog, virtualApps));
  }
  writeFileSync(path.join(outDir, 'notes.json'), JSON.stringify(pages));
  return { screens: manifest.screens.length, notes: pages.length, designSystems: used.map((s) => s.id), legacy, bytes: readFileSync(path.join(outDir, 'board.html')).length, sourceFiles: sources ? Object.keys(sources.files).length : 0 };
}

