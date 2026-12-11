import { createHash } from 'node:crypto';
import v8 from 'node:v8';
import { execFile, execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { assertRecord } from '../design-system-source.mjs';
import { publish as publishBoard } from '../publish.mjs';

const run = promisify(execFile);
const cli = fileURLToPath(new URL('../cli.mjs', import.meta.url));
const dirs = [];
const fixture = (files) => {
  const dir = mkdtempSync(path.join(tmpdir(), 'specboard-kit-'));
  dirs.push(dir);
  for (const [name, content] of Object.entries(files)) writeFileSync(path.join(dir, name), content);
  return dir;
};

afterEach(() => {
  vi.unstubAllGlobals();
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('design system CSS', () => {
  const system = {
    id: 'example', name: 'Example', contract: 'custom', sizes: ['phone'],
    tokens: { light: { background: '#fff' }, dark: { background: '#000' } },
  };

  it.each([
    ['@plugin "@tailwindcss/typography";', '@plugin'],
    ['@layer utilities { @pl/**/ugin "@tailwindcss/typography"; }', "isn't allowed"],
    ['@config "./tailwind.config.js";', '@config'],
  ])('rejects %s in a board record', (css, directive) => {
    expect(() => assertRecord({ ...system, css })).toThrow(directive);
  });

  it('rejects a stored board plugin before the local publish build', async () => {
    const methods = [];
    vi.stubGlobal('fetch', async (url, { method }) => {
      methods.push(method);
      return Response.json(url.endsWith('/design-systems')
        ? [{ ...system, css: '@plugin "@tailwindcss/typography";' }]
        : []);
    });
    await expect(publishBoard({
      project: 'demo', token: 'test-board-credential',
      configFile: path.join(fixture({}), 'absent.json'),
    })).rejects.toThrow(/Spec Board.*@plugin/);
    expect(methods).toEqual(['GET', 'GET']);
  });

  it('compiles installed plugins from local design system seeds', async () => {
    const { buildBoard, readConfig } = await import('../build.mjs');
    const catalog = readFileSync(new URL('./fixture/catalog.tsx', import.meta.url), 'utf8')
      .replace("name: 'Example',", "name: 'Example', designSystem: 'example',")
      .replace('gap-4 p-6', 'gap-4 p-6 kit-local-plugin');
    const dir = fixture({
      'theme.json': JSON.stringify({ ...system, css: '@plugin "kit-test-plugin";' }),
      'board.config.json': JSON.stringify({ catalog: './catalog.tsx', designSystems: ['./theme.json'], notes: false }),
      'catalog.tsx': catalog,
    });
    const pluginDir = path.join(dir, 'node_modules', 'kit-test-plugin');
    mkdirSync(pluginDir, { recursive: true });
    writeFileSync(path.join(pluginDir, 'index.js'),
      "module.exports = ({ addUtilities }) => addUtilities({ '.kit-local-plugin': { color: '#123456' } });");
    const outDir = path.join(dir, 'out');
    await buildBoard({ config: readConfig(path.join(dir, 'board.config.json')), outDir });
    expect(readFileSync(path.join(outDir, 'board.html'), 'utf8')).toMatch(/\.kit-local-plugin\s*\{\s*color:\s*#123456/);
  });
});

describe('board config', () => {
  it('resolves paths from the config directory and validates field types', async () => {
    const { readConfig } = await import('../build.mjs');
    const dir = fixture({ 'board.json': JSON.stringify({
      catalog: './catalog.tsx',
      designSystems: ['./theme.json'],
      styles: ['./app.css'],
      alias: [{ find: '^@app/(.*)$', replacement: './src/$1' }],
      notes: false,
    }) });
    const file = path.join(dir, 'board.json');
    expect(readConfig(file)).toMatchObject({
      dir, catalog: path.join(dir, 'catalog.tsx'), designSystems: [path.join(dir, 'theme.json')],
      styles: [path.join(dir, 'app.css')], notes: false,
    });
    const [alias] = readConfig(file).alias;
    expect('@app/drawing'.replace(alias.find, alias.replacement)).toBe(path.join(dir, 'src/drawing'));
    writeFileSync(file, '{"catalog":"draw.tsx","notes":"false"}');
    expect(() => readConfig(file)).toThrow(/notes.*boolean/i);
  });
});

describe('specboard-kit', () => {
  it('shows help without credentials and rejects invalid flags before reading config', async () => {
    const env = { PATH: process.env.PATH };
    await expect(run(process.execPath, [cli, '--help'], { env })).resolves.toMatchObject({ stdout: expect.stringContaining('publish') });
    await expect(run(process.execPath, [cli, 'build', '--out'], { env })).rejects.toMatchObject({ stderr: expect.stringMatching(/--out.*value/) });
    await expect(run(process.execPath, [cli, 'build', '--force'], { env })).rejects.toMatchObject({ stderr: expect.stringMatching(/--force/) });
    await expect(run(process.execPath, [cli, 'publish', '--project', 'demo'], { env })).rejects.toMatchObject({ stderr: expect.stringMatching(/SPECBOARD_TOKEN/) });
    await expect(run(process.execPath, [cli, 'publish', '--from='], { env })).rejects.toMatchObject({ stderr: expect.stringMatching(/--from needs a path/) });
  });

  it('reads the base before building and publishes the kit version, without echoing credentials', async () => {
    const { default: pkg } = await import('../package.json', { with: { type: 'json' } });
    const dir = fixture({
      'board.config.json': '{"catalog":"./catalog.mjs","notes":false}',
      'catalog.mjs': `if (process.env.SPECBOARD_TOKEN || process.env.CF_ACCESS_CLIENT_SECRET) throw new Error('Build received a publish credential');
export const BOARD_APPS = [];
export const BOARD_APP_AREAS = {};
export const BOARD_APP_COLORS = {};`,
    });
    const seen = [];
    let conflict = false;
    // A board that takes sources says so with their digest; an older one doesn't.
    // What the board echoes of the sources' digest (match, none: an older
    // board, other: a different one) and how it answers their upload.
    let echo = 'match';
    let sourcesReply = 'ok';
    const server = createServer(async (req, res) => {
      let body = '';
      for await (const chunk of req) body += chunk;
      seen.push({ method: req.method, url: req.url, headers: req.headers, body });
      res.setHeader('content-type', 'application/json');
      if (req.method === 'GET') res.end(req.url.endsWith('/board') ? '[{"rev":7}]' : '[]');
      else if (req.url.endsWith('/manifest')) res.end('{"screens":0}');
      else if (conflict) {
        res.statusCode = 409;
        res.end(JSON.stringify({ error: 'Board base is stale; live revision is 8', liveRevision: 8, reflected: req.headers }));
      } else if (req.url.endsWith('/board/sources')) {
        if (sourcesReply === 'refuse') res.statusCode = 409;
        if (sourcesReply === 'empty') res.statusCode = 204;
        res.end(sourcesReply === 'refuse' ? '{"error":"These are not the sources board revision 8 was published with."}' : sourcesReply === 'empty' ? '' : '{"boardRevision":8,"screens":0,"files":0}');
      } else {
        const digest = req.headers['x-board-sources'];
        res.end(JSON.stringify({ rev: 8, unchanged: false, receipt: `8.${'c'.repeat(64)}.${'d'.repeat(64)}`, ...(digest && echo !== 'none' && { sources: echo === 'match' ? digest : 'f'.repeat(64) }) }));
      }
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    try {
      const env = {
        PATH: process.env.PATH, SPECBOARD_TOKEN: 'test-board-credential',
        CF_ACCESS_CLIENT_ID: 'test-access-id', CF_ACCESS_CLIENT_SECRET: 'test-access-secret',
        SPECBOARD_URL: `http://127.0.0.1:${server.address().port}`,
      };
      const publish = (...args) => run(process.execPath, [cli, 'publish', '--project', 'demo', '--out', 'out', ...args], { cwd: dir, env });
      const output = await publish('--note', 'Updated screens');
      expect(output.stdout).toContain('revision 8');
      expect(seen.map(({ method, url }) => [method, url])).toEqual([
        ['GET', '/api/projects/demo/board'],
        ['GET', '/api/projects/demo/design-systems'],
        ['PUT', '/api/projects/demo/board'],
        ['PUT', '/api/projects/demo/board/manifest'],
        ['PUT', '/api/projects/demo/board/sources'],
      ]);
      // The board names its sources' digest, and the sources the revision it returned.
      expect(JSON.parse(seen[4].body)).toMatchObject({ version: 1, screens: [], files: {} });
      expect(seen[2].headers['x-board-sources']).toBe(createHash('sha256').update(seen[4].body).digest('hex'));
      expect(seen[4].headers['x-board-rev']).toBe('8');
      expect(seen[2].headers).toMatchObject({
        authorization: `Bearer ${env.SPECBOARD_TOKEN}`, 'cf-access-client-id': env.CF_ACCESS_CLIENT_ID,
        'cf-access-client-secret': env.CF_ACCESS_CLIENT_SECRET, 'x-board-base': '7', 'x-board-kit': pkg.version,
        'x-board-note': 'Updated%20screens',
      });
      expect(seen[2].body).toContain(`<meta name="specboard-kit" content="${pkg.version}">`);
      expect(seen[3].headers['x-board-receipt']).toBe(`8.${'c'.repeat(64)}.${'d'.repeat(64)}`);
      conflict = true;
      const failure = await publish('--from', 'out/board.html').catch((e) => e);
      expect(failure.stderr).toMatch(/409.*live revision is 8/);
      expect(seen.at(-1).url).toBe('/api/projects/demo/board');
      expect(failure.stdout + failure.stderr + output.stdout + output.stderr).not.toMatch(/test-board-credential|test-access-id|test-access-secret/);
      seen.length = 0;
      conflict = false;
      rmSync(path.join(dir, 'board.config.json'));
      rmSync(path.join(dir, 'catalog.mjs'));
      const notesDir = path.join(dir, 'out', 'notes', 'example');
      mkdirSync(notesDir, { recursive: true });
      writeFileSync(path.join(notesDir, 'notes.html'), '<p>Example notes</p>');
      writeFileSync(path.join(dir, 'out', 'notes.json'), JSON.stringify([{ app: 'example', name: 'Example', area: 'workspace' }]));
      await publish('--from', 'out/board.html', '--force');
      expect(seen.map(({ method, url }) => [method, url])).toEqual([
        ['PUT', '/api/projects/demo/board'],
        ['PUT', '/api/projects/demo/board/manifest'],
        ['PUT', '/api/projects/demo/board/sources'],
        ['PUT', '/api/projects/demo/pages/notes-example'],
      ]);
      expect(seen[1].body).toContain('"screens":[]');
      expect(seen[3].body).toBe('<p>Example notes</p>');
      expect(seen[0].headers['x-board-base']).toBeUndefined();
      expect(seen[0].headers['x-board-kit']).toBe(pkg.version);

      // Sources the board took the digest of but then refused: the publish
      // fails, saying the board is published, after the notes went up too.
      seen.length = 0;
      sourcesReply = 'refuse';
      const refused = await publish('--from', 'out/board.html', '--force').catch((e) => e);
      expect(refused.code).toBe(1);
      expect(refused.stderr).toMatch(/Board revision 8 is published, but its screen sources were not uploaded/);
      expect(refused.stderr).toMatch(/--no-sources/);
      expect(seen.map(({ url }) => url)).toContain('/api/projects/demo/pages/notes-example');
      // --no-sources: no digest with the board and no upload.
      seen.length = 0;
      await publish('--from', 'out/board.html', '--force', '--no-sources');
      expect(seen.map(({ url }) => url)).not.toContain('/api/projects/demo/board/sources');
      expect(seen[0].headers['x-board-sources']).toBeUndefined();
      // An empty answer is not a confirmation.
      sourcesReply = 'empty';
      const empty = await publish('--from', 'out/board.html', '--force').catch((e) => e);
      expect(empty.code).toBe(1);
      expect(empty.stderr).toMatch(/Board revision 8 is published, but its screen sources were not uploaded/);
      sourcesReply = 'ok';
      // A board that echoes another digest: fails, without sending these.
      seen.length = 0;
      echo = 'other';
      const other = await publish('--from', 'out/board.html', '--force').catch((e) => e);
      expect(other.code).toBe(1);
      expect(other.stderr).toMatch(/recorded a different digest/);
      expect(seen.map(({ url }) => url)).not.toContain('/api/projects/demo/board/sources');
      // Only a board that says nothing of them (it predates sources) publishes without them.
      seen.length = 0;
      echo = 'none';
      const older = await publish('--from', 'out/board.html', '--force');
      expect(older.stdout).toMatch(/does not take them yet/);
      expect(seen.map(({ url }) => url)).not.toContain('/api/projects/demo/board/sources');
      echo = 'match';
      // The build names its sources' digest in board.html.
      const boardFile = path.join(dir, 'out', 'board.html');
      const sourcesFile = path.join(dir, 'out', 'screens-source.json');
      const named = /<meta name="specboard-sources" content="([0-9a-f]{64})">/.exec(readFileSync(boardFile, 'utf8'))?.[1];
      expect(named).toBe(createHash('sha256').update(readFileSync(sourcesFile)).digest('hex'));
      // Another build's sources, valid or not, stop the publish before anything goes up.
      seen.length = 0;
      writeFileSync(sourcesFile, JSON.stringify({ version: 1, repo: {}, files: {}, skipped: [], screens: [] }));
      const swapped = await publish('--from', 'out/board.html', '--force').catch((e) => e);
      expect(swapped.code).toBe(1);
      expect(swapped.stderr).toMatch(/not the one board\.html was built with.*Nothing was published/);
      expect(seen).toEqual([]);
      // As is a board built with sources published without them beside it.
      rmSync(sourcesFile);
      const gone = await publish('--from', 'out/board.html', '--force').catch((e) => e);
      expect(gone.stderr).toMatch(/is not beside it.*Nothing was published/);
      expect(seen).toEqual([]);
      // Sources the board would refuse stop it too (named in board.html, as a build would).
      const sameBuild = (artifact) => {
        const text = JSON.stringify(artifact);
        writeFileSync(sourcesFile, text);
        const html = readFileSync(boardFile, 'utf8').replace(/content="[0-9a-f]{64}"/, `content="${createHash('sha256').update(text).digest('hex')}"`);
        writeFileSync(boardFile, html);
      };
      sameBuild({
        version: 1, repo: {}, files: {}, skipped: [],
        screens: [{ app: 'a', area: 'b', screen: 'c', title: 'T', status: 'Not A Status', entry: null, files: [], record: {} }],
      });
      const early = await publish('--from', 'out/board.html', '--force').catch((e) => e);
      expect(early.code).toBe(1);
      expect(early.stderr).toMatch(/Nothing was published/);
      expect(seen).toEqual([]);
      // A malformed artifact too: never sent as an empty publication.
      for (const broken of [{ version: 1, screens: {}, files: {} }, { version: 1, screens: [], files: [] }, { version: 1, screens: [{ app: 'a' }], files: {} }, { version: 1, repo: null, screens: [], files: {} }]) {
        sameBuild(broken);
        const failed = await publish('--from', 'out/board.html', '--force').catch((e) => e);
        expect(failed.code, JSON.stringify(broken)).toBe(1);
        expect(failed.stderr).toMatch(/not a screen sources file the kit built.*Nothing was published/);
      }
      expect(seen).toEqual([]);
      // --no-sources publishes the board alone, whatever sits beside it.
      await publish('--from', 'out/board.html', '--force', '--no-sources');
      expect(seen.map(({ url }) => url)).toEqual(['/api/projects/demo/board', '/api/projects/demo/board/manifest', '/api/projects/demo/pages/notes-example']);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  }, 15_000);
});

describe('screen sources', () => {
  const shared = 'export const Title = ({ children }) => <h1>{children}</h1>;\n';
  const catalog = `import { drawHome } from './screens/home';
import { drawOther } from './screens/other';
const screen = (id, draw, callouts = []) => ({ id, title: id, status: 'implemented', presentation: 'bare', states: ['default'], specs: [], callouts, decisions: [], history: [], draw });
export const BOARD_APPS = [{
  id: 'shop', name: 'Shop', sizes: ['phone'], themes: ['light'], defaultTheme: 'light', routeRoot: 'src',
  tokens: { light: {}, dark: {} },
  areas: [{ id: 'main', title: 'Main', group: 'tabs', screens: [
    screen('home', drawHome, [{ id: 'cart', title: 'Cart button' }]),
    screen('other', drawOther),
    screen('inline', () => <p>Inline</p>),
  ] }],
}];
export const BOARD_APP_AREAS = {};
export const BOARD_APP_COLORS = {};
`;
  const files = (config = '{"catalog":"./catalog.tsx","notes":false}') => ({
    'board.config.json': config,
    'catalog.tsx': catalog,
    'parts.tsx': shared,
    'big.ts': `export const BIG = ${JSON.stringify('x'.repeat(300 * 1024))};\n`,
    // Imported by a screen but not in git: a local file that must stay here.
    'local.ts': "export const LOCAL = 'not for upload';\n",
    'gen/tokens.ts': "export const TOKEN = 'generated';\n",
    'screens/home.tsx': "import { Title } from '../parts';\nimport { BIG } from '../big';\nimport { LOCAL } from '../local';\nimport { TOKEN } from '../gen/tokens';\nexport function drawHome() { return <Title>Home {BIG.length} {LOCAL} {TOKEN}</Title>; }\n",
    'screens/other.tsx': "import { Title } from '../parts';\nexport function drawOther() { return <Title>Other</Title>; }\n",
  });
  const git = (dir, ...args) => execFileSync('git', ['-C', dir, ...args], { stdio: 'ignore' });

  async function build(tree, { tracked } = {}) {
    const dir = fixture({});
    for (const [name, content] of Object.entries(tree)) {
      mkdirSync(path.dirname(path.join(dir, name)), { recursive: true });
      writeFileSync(path.join(dir, name), content);
    }
    if (tracked) {
      git(dir, 'init', '-q');
      git(dir, 'add', '--', ...tracked);
    }
    const { buildBoard, readConfig } = await import('../build.mjs');
    const outDir = path.join(dir, 'out');
    await buildBoard({ config: readConfig(path.join(dir, 'board.config.json')), outDir });
    return JSON.parse(readFileSync(path.join(outDir, 'screens-source.json'), 'utf8'));
  }
  const allTracked = ['board.config.json', 'catalog.tsx', 'parts.tsx', 'big.ts', 'screens/home.tsx', 'screens/other.tsx'];

  it("keeps each screen's tracked module and local imports, not another screen's or an untracked file", async () => {
    const sources = await build(files(), { tracked: allTracked });
    const byId = Object.fromEntries(sources.screens.map((s) => [s.screen, s]));
    const names = (s) => s.files.map((f) => path.basename(f)).sort();
    expect(byId.home.entry).toBe('screens/home.tsx');
    expect(names(byId.home)).toEqual(['home.tsx', 'parts.tsx']);
    expect(names(byId.other)).toEqual(['other.tsx', 'parts.tsx']);
    // Drawn in the catalog itself: the catalog, but not the other screens' modules.
    expect(byId.inline.entry).toBe('catalog.tsx');
    expect(names(byId.inline)).toEqual(['catalog.tsx']);
    expect(byId.home.record).toMatchObject({ callouts: [{ id: 'cart', title: 'Cart button' }], appName: 'Shop', sizes: ['phone'] });
    expect(byId.home.record.draw).toBeUndefined();
    // A file over 256 KB is listed, not kept.
    expect(sources.skipped).toEqual([{ path: 'big.ts', bytes: expect.any(Number) }]);
    // Untracked files are neither kept nor named.
    expect(Object.keys(sources.files).sort()).toEqual(['catalog.tsx', 'parts.tsx', 'screens/home.tsx', 'screens/other.tsx']);
    expect(JSON.stringify(sources)).not.toContain('not for upload');
    expect(JSON.stringify(sources)).not.toContain('local.ts');
  }, 30_000);

  it('keeps an untracked generated file the config lists in sourceInclude', async () => {
    const sources = await build(files('{"catalog":"./catalog.tsx","notes":false,"sourceInclude":["./gen"]}'), { tracked: allTracked });
    expect(Object.keys(sources.files)).toContain('gen/tokens.ts');
    expect(Object.keys(sources.files)).not.toContain('local.ts');
  }, 30_000);

  it('takes sourceInclude only inside the checkout, and not at all without one', async () => {
    // The whole repo, or a folder above it, would admit every untracked file.
    const wide = await build(files('{"catalog":"./catalog.tsx","notes":false,"sourceInclude":["./","../"]}'), { tracked: allTracked });
    expect(Object.keys(wide.files)).not.toContain('local.ts');
    expect(Object.keys(wide.files)).not.toContain('gen/tokens.ts');
    const none = await build(files('{"catalog":"./catalog.tsx","notes":false,"sourceInclude":["./gen"]}'));
    expect(none.files).toEqual({});
  }, 30_000);

  it('keeps only records outside a git checkout', async () => {
    const sources = await build(files());
    expect(sources.files).toEqual({});
    expect(sources.screens.find((s) => s.screen === 'home')).toMatchObject({ entry: null, files: [], record: { callouts: [{ id: 'cart' }] } });
  }, 30_000);

  it('names a repo by owner and name only, never with a credential', async () => {
    const { repoName } = await import('../sources.mjs');
    expect(repoName('https://x-access-token:SECRET-TOKEN@github.com/acme/shop.git')).toBe('acme/shop');
    expect(repoName('git@github.com:acme/shop.git')).toBe('acme/shop');
    expect(repoName('ssh://git@gitlab.example.com/acme/shop')).toBe('gitlab.example.com/acme/shop');
    expect(repoName('https://github.com/../shop')).toBeNull();
    expect(repoName('not a url')).toBeNull();
  });

  it('budgets the store call at least as large as V8 copies it', async () => {
    const { rpcSize } = await import('../source-limits.mjs');
    for (const value of [
      { files: [{ path: 'a.ts', source: 'x'.repeat(10_000), sha256: 'f'.repeat(64), bytes: 10_000 }], screens: [{ files: ['a.ts', 'b.ts'] }] },
      { source: `${'é'.repeat(5_000)}`, wide: `${'a'.repeat(5_000)}漢`, emoji: '😀'.repeat(100), n: [1, 2.5, -3], ok: true, none: null },
      // Latin-1 text cut from a two-byte string keeps two-byte backing.
      { twoByte: `${'é'.repeat(5_000)}漢`.slice(0, 5_000), ascii: `${'a'.repeat(5_000)}漢`.slice(0, 5_000) },
    ]) {
      expect(rpcSize(value)).toBeGreaterThanOrEqual(v8.serialize(value).byteLength);
    }
  });

  it('checks paths part by part and records by shape', async () => {
    const { isRepoFilePath, isRepoName, recordProblem, recordCallouts } = await import('../source-limits.mjs');
    for (const bad of ['', '/abs', 'a//b', 'a/./b', 'a/../b', '..', 'a\nb', 'a\\b', 'c:/x', 'a/\uD800', 'x\u0000']) expect(isRepoFilePath(bad), JSON.stringify(bad)).toBe(false);
    expect(isRepoFilePath('src/screens/home.tsx')).toBe(true);
    for (const bad of ['../shop', 'acme/..', '.../x', 'acme', 'https://x@github.com/a/b']) expect(isRepoName(bad), bad).toBe(false);
    expect(isRepoName('gitlab.example.com/acme/shop')).toBe(true);
    expect(recordProblem({ callouts: 'x' })).toMatch(/callouts/);
    expect(recordProblem({ callouts: [null] })).toMatch(/id/);
    expect(recordProblem({ callouts: [{ id: 'a' }, { id: 'a' }] })).toMatch(/twice/);
    expect(recordProblem({ a: { b: { c: { d: { e: { f: { g: { h: { i: 1 } } } } } } } } })).toMatch(/nests/);
    expect(recordCallouts({ callouts: 'x' })).toEqual([]);
    expect(recordCallouts({ callouts: [{ id: 'cart' }] })).toEqual([{ id: 'cart', title: 'cart' }]);
  });

  it("uploads only the fields the board takes, with the publishing job's commit, and fails when the board refuses them", async () => {
    const { prepareScreenSources, uploadScreenSources: send } = await import('../sources.mjs');
    // Prepared (and hashed) before the board goes up, sent after with its revision.
    const uploadScreenSources = ({ file, boardRev, log, env, request }) => {
      const prepared = prepareScreenSources({ file, log, env });
      return send({ request, prepared, boardRev, log });
    };
    const dir = fixture({
      'screens-source.json': JSON.stringify({
        version: 1, extra: 'no', kitVersion: 'not a version', repo: { name: 'https://x-access-token:SECRET-TOKEN@github.com/acme/shop', sha: null, token: 'no' },
        screens: [{ app: 'a', area: 'b', screen: 'c', title: 'T', status: 'proposed', entry: null, files: [], record: {}, secret: 'no' }], files: {},
      }),
    });
    const file = path.join(dir, 'screens-source.json');
    const sent = [];
    const logs = [];
    const sha = 'a'.repeat(40);
    await uploadScreenSources({
      file, boardRev: 3, log: (line) => logs.push(line), env: { GITHUB_SHA: sha },
      request: async (method, route, body, headers) => {
        sent.push({ method, route, body: JSON.parse(body) });
        expect(headers['x-board-rev']).toBe('3');
        return { boardRevision: 3, screens: 1, files: 0 };
      },
    });
    expect(sent).toEqual([{
      method: 'PUT', route: '/board/sources',
      body: {
        version: 1, repo: { name: null, sha, dirty: false, config: null },
        screens: [{ app: 'a', area: 'b', screen: 'c', title: 'T', status: 'proposed', entry: null, files: [], record: {} }], files: {}, skipped: [],
      },
    }]);
    expect(logs.join('\n')).toMatch(/not owner\/name/);
    expect(logs.join('\n')).not.toContain('SECRET-TOKEN');
    const refuse = (status) => async () => {
      throw new Error(`PUT /board/sources failed (${status})`);
    };
    await expect(uploadScreenSources({ file, boardRev: 3, log: () => {}, env: {}, request: refuse(409) })).rejects.toThrow(/Board revision 3 is published, but its screen sources were not uploaded: the board moved on/);
    await expect(uploadScreenSources({ file, boardRev: 3, log: () => {}, env: {}, request: refuse(401) })).rejects.toThrow(/published.*401/);
    // The board must confirm exactly what was sent: this revision, one screen and no files.
    const says = (reply) => async () => reply;
    await expect(uploadScreenSources({ file, boardRev: 3, log: () => {}, env: {}, request: says({ boardRevision: 3, screens: 0, files: 0 }) })).rejects.toThrow(/did not confirm/);
    await expect(uploadScreenSources({ file, boardRev: 3, log: () => {}, env: {}, request: says({ boardRevision: 3, screens: 1, files: 1 }) })).rejects.toThrow(/did not confirm/);
    await expect(uploadScreenSources({ file, boardRev: 3, log: () => {}, env: {}, request: says({ boardRevision: 2, screens: 1, files: 0 }) })).rejects.toThrow(/did not confirm/);
  });

  it("runs the board's own checks before publishing, on the bytes it will send", async () => {
    const { prepareScreenSources } = await import('../sources.mjs');
    const { bodyProblem, checkScreenSources, MAX_SOURCE_FILE_BYTES, MAX_SOURCE_FILES } = await import('../source-limits.mjs');
    const { isKitVersion } = await import('../version.mjs');
    const prepare = (built) => {
      const dir = fixture({ 'screens-source.json': JSON.stringify(built) });
      return () => prepareScreenSources({ file: path.join(dir, 'screens-source.json'), log: () => {}, env: {} });
    };
    const screen = { app: 'a', area: 'b', screen: 'c', title: 'T', status: 'proposed', entry: null, files: [], record: {} };
    const ok = prepare({ version: 1, screens: [screen], files: {} })();
    expect(ok.sha256).toBe(createHash('sha256').update(ok.text).digest('hex'));
    // Each refusal the board would make is made here first.
    expect(prepare({ version: 1, screens: [{ ...screen, record: { callouts: 'x' } }], files: {} })).toThrow(/callouts.*Nothing was published/);
    expect(prepare({ version: 1, screens: [screen, screen], files: {} })).toThrow(/appears twice/);
    expect(prepare({ version: 1, screens: [screen], files: Object.fromEntries(Array.from({ length: MAX_SOURCE_FILES + 1 }, (_, i) => [`f${i}.ts`, ''])) })).toThrow(/source files/);
    expect(prepare({ version: 1, screens: [screen], files: { 'a.ts': '\u0001'.repeat(MAX_SOURCE_FILE_BYTES + 1) } })).toThrow(/longer than/);
    // The count comes before the shape, as on the board: one short answer.
    const many = { version: 1, screens: [], files: Object.fromEntries(Array.from({ length: MAX_SOURCE_FILES + 1 }, (_, i) => [`../${i}`, ''])) };
    expect(checkScreenSources(many, isKitVersion).problem).toMatchObject({ status: 413 });
    expect(bodyProblem(Buffer.from('[[[[[[[[[[[[[[[[[1]]]]]]]]]]]]]]]]]'))).toMatchObject({ status: 400 });
    // repo left out is none; repo null is refused, as on the board.
    expect(checkScreenSources({ version: 1, screens: [], files: {} }, isKitVersion).upload).toMatchObject({ repo: null });
    expect(checkScreenSources({ version: 1, repo: null, screens: [], files: {} }, isKitVersion).problem).toMatchObject({ status: 400, message: expect.stringMatching(/repo/) });
  });
});

describe('trusted publishing from GitHub Actions', () => {
  const origin = 'https://board.example.test';
  const requestUrl = 'https://pipelines.actions.githubusercontent.com/abc/token?api-version=2.0';
  const requestToken = 'test-actions-request-token';
  const jwt = 'eyJhbGciOiJSUzI1NiJ9.eyJzdWIiOiJ0ZXN0In0.c2lnbmF0dXJl';
  const credential = `sbpc_${'a'.repeat(12)}_${'b'.repeat(43)}`;
  const built = () => {
    const dir = fixture({ 'board.html': '<p>Board</p>', 'manifest.json': '{"version":1,"screens":[]}' });
    return path.join(dir, 'board.html');
  };
  const RECEIPT = `5.${'a'.repeat(64)}.${'b'.repeat(64)}`;
  // A fake GitHub token endpoint and board: what each call sent, and what each answers.
  const fakeFetch = (answers = {}) => {
    const calls = [];
    vi.stubGlobal('fetch', async (input, init = {}) => {
      const url = String(input);
      calls.push({ url, method: init.method ?? 'GET', headers: init.headers ?? {} });
      if (url.startsWith('https://pipelines.actions.githubusercontent.com/')) return answers.github ?? Response.json({ value: jwt });
      if (url.endsWith('/board/oidc-token')) {
        const queued = answers.exchanges?.shift();
        return queued ?? answers.exchange ?? Response.json({ token: credential, expiresAt: '2026-12-09T00:10:00Z', liveRevision: 4 });
      }
      if (url.endsWith('/board/manifest')) return Response.json({ screens: 0 });
      if (url.endsWith('/board/sources')) return Response.json({ boardRevision: 5, screens: 0, files: 0 });
      // A board that takes sources echoes their digest (T-646).
      const digest = init.headers?.['x-board-sources'];
      return Response.json({ rev: 5, unchanged: false, receipt: RECEIPT, ...(digest && { sources: digest }) });
    });
    return calls;
  };

  it('asks GitHub for a token for the board, trades it, and publishes with the short-lived credential', async () => {
    const calls = fakeFetch();
    const logs = [];
    await publishBoard({ url: origin, project: 'demo', oidc: { requestUrl, requestToken }, from: built(), note: 'Built', log: (line) => logs.push(line) });
    expect(calls.map(({ method, url }) => [method, url])).toEqual([
      ['GET', `https://pipelines.actions.githubusercontent.com/abc/token?api-version=2.0&audience=${encodeURIComponent(origin)}`],
      ['POST', `${origin}/api/projects/demo/board/oidc-token`],
      ['PUT', `${origin}/api/projects/demo/board`],
      ['PUT', `${origin}/api/projects/demo/board/manifest`],
    ]);
    expect(calls[0].headers.authorization).toBe(`bearer ${requestToken}`);
    expect(calls[1].headers.authorization).toBe(`Bearer ${jwt}`);
    // The live revision comes from the exchange: the credential can't read the revision list.
    expect(calls[2].headers).toMatchObject({ authorization: `Bearer ${credential}`, 'x-board-base': '4' });
    // The manifest carries the board upload's receipt.
    expect(calls[3].headers).toMatchObject({ authorization: `Bearer ${credential}`, 'x-board-receipt': RECEIPT });
    expect(logs.join('\n')).not.toMatch(new RegExp(`${requestToken}|${jwt}|sbpc_`));
  });

  // T-646 with T-644: the screen sources built with the board go up after it,
  // with the same short-lived credential, for the revision it returned.
  it('sends the sources digest with the board and uploads the sources with the credential', async () => {
    const artifact = JSON.stringify({ version: 1, repo: {}, files: {}, skipped: [], screens: [] });
    const named = createHash('sha256').update(artifact).digest('hex');
    const dir = fixture({
      'board.html': `<meta name="specboard-sources" content="${named}"><p>Board</p>`,
      'manifest.json': '{"version":1,"screens":[]}',
      'screens-source.json': artifact,
    });
    const calls = fakeFetch();
    await publishBoard({ url: origin, project: 'demo', oidc: { requestUrl, requestToken }, from: path.join(dir, 'board.html'), log: () => {} });
    expect(calls.map(({ method, url }) => [method, url]).slice(2)).toEqual([
      ['PUT', `${origin}/api/projects/demo/board`],
      ['PUT', `${origin}/api/projects/demo/board/manifest`],
      ['PUT', `${origin}/api/projects/demo/board/sources`],
    ]);
    expect(calls[2].headers['x-board-sources']).toMatch(/^[0-9a-f]{64}$/);
    expect(calls[4].headers).toMatchObject({ authorization: `Bearer ${credential}`, 'x-board-rev': '5' });
  });

  it('tries the exchange again after a 429, waiting the Retry-After with jitter, up to three tries, all within a minute', async () => {
    const busy = (after) => new Response(JSON.stringify({ error: 'Too many token exchanges from this address just now' }), { status: 429, headers: { 'retry-after': String(after) } });
    // A clock the waits move, and each request takes two seconds of.
    let clock = 0;
    const waits = [];
    const sleep = async (ms) => {
      waits.push(ms);
      clock += ms;
    };
    const now = () => clock;
    const exchanges = (calls) => calls.filter(({ url }) => url.endsWith('/board/oidc-token')).length;
    const slowly = (answers) => {
      const calls = fakeFetch(answers);
      const inner = globalThis.fetch;
      vi.stubGlobal('fetch', async (url, init) => {
        if (String(url).endsWith('/board/oidc-token')) clock += 2_000;
        return inner(url, init);
      });
      return calls;
    };
    let calls = slowly({ exchanges: [busy(20), busy(25)] });
    await publishBoard({ url: origin, project: 'demo', oidc: { requestUrl, requestToken, sleep, now }, from: built() });
    expect(exchanges(calls)).toBe(3);
    expect(waits).toHaveLength(2);
    expect(waits[0]).toBeGreaterThanOrEqual(20_000);
    expect(waits[0]).toBeLessThanOrEqual(21_000);
    expect(waits[1]).toBeGreaterThanOrEqual(25_000);
    expect(waits[1]).toBeLessThanOrEqual(26_000);
    expect(clock).toBeLessThan(60_000);
    // A whole minute to wait (the address limit gives no end): it would pass the minute, so no wait; the 429 fails the job.
    clock = 0;
    waits.length = 0;
    calls = slowly({ exchanges: [busy(60), busy(60)] });
    await expect(publishBoard({ url: origin, project: 'demo', oidc: { requestUrl, requestToken, sleep, now }, from: built() })).rejects.toThrow(/429/);
    expect(exchanges(calls)).toBe(1);
    expect(waits).toEqual([]);
    // 30 s, then 29 s: the second wait, with the requests' time, would pass the minute.
    clock = 0;
    waits.length = 0;
    calls = slowly({ exchanges: [busy(30), busy(29), busy(1)] });
    await expect(publishBoard({ url: origin, project: 'demo', oidc: { requestUrl, requestToken, sleep, now }, from: built() })).rejects.toThrow(/429/);
    expect(exchanges(calls)).toBe(2);
    expect(waits).toHaveLength(1);
    expect(clock).toBeLessThan(60_000);
    // A wait that runs long (a busy runner wakes 40 s late): past the minute, no request is started; the 429 stands.
    clock = 0;
    waits.length = 0;
    const late = async (ms) => {
      waits.push(ms);
      clock += ms + 40_000;
    };
    calls = slowly({ exchanges: [busy(20), busy(1)] });
    await expect(publishBoard({ url: origin, project: 'demo', oidc: { requestUrl, requestToken, sleep: late, now }, from: built() })).rejects.toThrow(/429/);
    expect(exchanges(calls)).toBe(1);
    expect(waits).toHaveLength(1);
  });

  it('prefers SPECBOARD_TOKEN when it is set', async () => {
    const calls = [];
    vi.stubGlobal('fetch', async (input, init = {}) => {
      const url = String(input);
      calls.push({ url, method: init.method ?? 'GET', headers: init.headers });
      return Response.json(url.endsWith('/board') && init.method === 'GET' ? [] : url.endsWith('/manifest') ? { screens: 0 } : { rev: 1 });
    });
    await publishBoard({ url: origin, project: 'demo', token: 'test-board-credential', oidc: { requestUrl, requestToken }, from: built(), log: () => {} });
    expect(calls.some(({ url }) => url.includes('actions.githubusercontent.com') || url.endsWith('/oidc-token'))).toBe(false);
    expect(calls.at(-1).headers.authorization).toBe('Bearer test-board-credential');
  });

  it('publishes only a built board', async () => {
    const calls = fakeFetch();
    await expect(publishBoard({ url: origin, project: 'demo', oidc: { requestUrl, requestToken } })).rejects.toThrow(/--from/);
    expect(calls).toEqual([]);
  });

  it('says to grant id-token: write when GitHub issues no token', async () => {
    fakeFetch({ github: new Response('{}', { status: 403 }) });
    await expect(publishBoard({ url: origin, project: 'demo', oidc: { requestUrl, requestToken }, from: built() })).rejects.toThrow(/id-token: write/);
  });

  it("shows the board's refusal, but never a token in it", async () => {
    const refusal = 'No trusted publisher of demo matches this run: acme/app (repository_id 1, repository_owner_id 2), refs/heads/dev, environment none, job workflow acme/app/.github/workflows/s.yml@refs/heads/dev.';
    fakeFetch({ exchange: Response.json({ error: refusal }, { status: 403 }) });
    const shown = await publishBoard({ url: origin, project: 'demo', oidc: { requestUrl, requestToken }, from: built() }).catch((e) => e.message);
    expect(shown).toContain('refs/heads/dev');
    fakeFetch({ exchange: Response.json({ error: `The GitHub token was refused: ${jwt}` }, { status: 401 }) });
    const echoed = await publishBoard({ url: origin, project: 'demo', oidc: { requestUrl, requestToken }, from: built() }).catch((e) => e.message);
    expect(echoed).toBe('POST /board/oidc-token failed (401)');
  });

  it.each([
    'http://pipelines.actions.githubusercontent.com/token',
    'https://actions.example.test/token',
    'https://actions.githubusercontent.com.example.test/token',
    'https://evilactions.githubusercontent.com/token',
    'https://pipelines.actions.githubusercontent.com:8443/token',
    'https://user:pass@pipelines.actions.githubusercontent.com/token',
    'not a url',
  ])('refuses the request URL %s before sending the request token', async (requestUrl) => {
    const calls = fakeFetch();
    await expect(publishBoard({ url: origin, project: 'demo', oidc: { requestUrl, requestToken }, from: built() })).rejects.toThrow(/actions\.githubusercontent\.com/);
    expect(calls).toEqual([]);
  });

  it('publishes no notes pages as a trusted publisher', async () => {
    const calls = fakeFetch();
    const file = built();
    const dir = path.dirname(file);
    mkdirSync(path.join(dir, 'notes', 'example'), { recursive: true });
    writeFileSync(path.join(dir, 'notes', 'example', 'notes.html'), '<p>Notes</p>');
    writeFileSync(path.join(dir, 'notes.json'), JSON.stringify([{ app: 'example', name: 'Example', area: 'workspace' }]));
    const logs = [];
    await publishBoard({ url: origin, project: 'demo', oidc: { requestUrl, requestToken }, from: file, log: (line) => logs.push(line) });
    expect(calls.some(({ url }) => url.includes('/pages/'))).toBe(false);
    expect(logs.join('\n')).toMatch(/Notes pages are not published by a trusted publisher/);
  });
});
