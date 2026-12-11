// Screen sources (T-646): beside board.html, each drawn screen's record and
// the source files it draws from, so Spec Board can show an agent without the
// repo what a screen is made of and where to change it.
//
// Which files: the module that defines the screen's drawing function, and the
// local files it imports, from the build's own import graph. Not node_modules
// and not the kit. A module that draws only other screens is left out, and so
// is the catalog unless it draws this one, so one screen doesn't carry the app.
// Only files git tracks: a local or ignored file the build happens to import
// (an env file, a generated secret) stays on this machine unless the config
// lists it in sourceInclude. Outside a git checkout, no source is collected.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { closeSync, constants, existsSync, fstatSync, openSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { SourceMap } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  bodyProblem, checkScreenSources, COMMIT_SHA, isRepoFilePath, isRepoName, MAX_FILE_REFS_BYTES, MAX_RECORD_BYTES, MAX_RECORDS_BYTES, MAX_SCREEN_FILES, MAX_SCREENS, MAX_SKIPPED,
  MAX_SOURCE_BYTES, MAX_SOURCE_FILE_BYTES, MAX_SOURCE_FILES, recordProblem, REF_OVERHEAD, SCREEN_SEGMENT, SCREEN_STATUS, stringSize,
} from './source-limits.mjs';
import { isKitVersion, KIT_VERSION } from './version.mjs';

const KIT = path.dirname(fileURLToPath(import.meta.url));
const SOURCE = /\.(tsx|ts|jsx|js|mjs|cjs|mts|cts|css|json)$/;
const SEGMENT = new RegExp(`^${SCREEN_SEGMENT}$`);
const posix = (p) => p.split(path.sep).join('/');
const utf8 = (text) => Buffer.byteLength(text, 'utf8');

function git(dir, args, { trim = true } = {}) {
  const r = spawnSync('git', ['-C', dir, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 256 * 1024 * 1024 });
  if (r.status !== 0) return null;
  return trim ? r.stdout.trim() : r.stdout;
}

// A path's bytes, one character each, so comparing two compares their bytes
// exactly: a name that isn't UTF-8 can't pass for another that is.
const byteKey = (buffer) => buffer.toString('latin1');

// The files git tracks under the repo's root, as root-relative path bytes.
function trackedFiles(root) {
  const r = spawnSync('git', ['-C', root, 'ls-files', '-z', '--cached', '--full-name'], { stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 256 * 1024 * 1024 });
  if (r.status !== 0) return null;
  const out = r.stdout;
  const keys = new Set();
  for (let start = 0, end = out.indexOf(0); start < out.length; start = end + 1, end = out.indexOf(0, start)) {
    if (end === -1) end = out.length;
    if (end > start) keys.add(byteKey(out.subarray(start, end)));
  }
  return keys;
}

// A file's text, read through one open file once it has passed its checks,
// and only if the path still names that same regular file afterwards: a
// checkout changing under the build can't swap in another file.
function readChecked(file) {
  let fd;
  try {
    fd = openSync(file, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
    const opened = fstatSync(fd);
    if (!opened.isFile()) return null;
    const text = readFileSync(fd, 'utf8');
    const now = statSync(file);
    if (realpathSync(file) !== file || now.ino !== opened.ino || now.dev !== opened.dev) return null;
    return text;
  } catch {
    return null;
  } finally {
    if (fd !== undefined) closeSync(fd);
  }
}

// owner/name for GitHub, host/owner/name elsewhere. Only those parts: a remote
// URL can carry a token, and none of it may leave this machine.
export function repoName(remote) {
  if (typeof remote !== 'string') return null;
  const m = /^(?:[a-z+]+:\/\/)?(?:[^@/]+@)?([^/:]+)[:/]+([A-Za-z0-9._-]+)\/([A-Za-z0-9._-]+?)(?:\.git)?\/?$/.exec(remote.trim());
  if (!m) return null;
  const [, host, owner, name] = m;
  if (!/^[A-Za-z0-9.-]+$/.test(host)) return null;
  const full = host.toLowerCase() === 'github.com' ? `${owner}/${name}` : `${host}/${owner}/${name}`;
  // The same check the board makes, so nothing it would refuse is sent.
  return isRepoName(full) ? full : null;
}

const shaOf = (value) => (typeof value === 'string' && COMMIT_SHA.test(value) ? value : null);
const nameOf = (value) => (isRepoName(value) ? value : null);

// Where the sources live. CI's own variables win over the checkout's.
export function repoInfo(dir, env = process.env) {
  const root = git(dir, ['rev-parse', '--show-toplevel']);
  const head = root && git(dir, ['rev-parse', 'HEAD']);
  const sha = shaOf(env.GITHUB_SHA) ?? shaOf(head);
  const name = nameOf(env.GITHUB_REPOSITORY) ?? repoName(root && git(dir, ['remote', 'get-url', 'origin']));
  const status = root && git(dir, ['status', '--porcelain']);
  return { root: root ? path.resolve(root) : null, name, sha, dirty: !!status };
}

function lineStarts(text) {
  const starts = [0];
  for (let i = text.indexOf('\n'); i !== -1; i = text.indexOf('\n', i + 1)) starts.push(i + 1);
  return starts;
}

function position(starts, offset) {
  let lo = 0;
  let hi = starts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (starts[mid] <= offset) lo = mid;
    else hi = mid - 1;
  }
  return { line: lo, column: offset - starts[lo] };
}

// The file that defines a function, from where its text sits in the bundle.
// Text that appears twice in different files is too ambiguous to name one.
function definingFile(fn, bundle, starts, map, mapDir) {
  if (typeof fn !== 'function') return null;
  const text = Function.prototype.toString.call(fn);
  if (!text || text.includes('[native code]')) return null;
  const files = new Set();
  for (let at = bundle.indexOf(text), n = 0; at !== -1 && n < 8; at = bundle.indexOf(text, at + 1), n++) {
    const { line, column } = position(starts, at);
    const entry = map.findEntry(line, column);
    if (entry?.originalSource) files.add(path.resolve(mapDir, entry.originalSource.replace(/^file:\/\//, '')));
  }
  return files.size === 1 ? [...files][0] : null;
}

// The local import graph: absolute file → the local files it imports.
function importGraph(metafile, cwd, real) {
  const graph = new Map();
  const local = (p) => !p.includes(':') || /^[A-Za-z]:/.test(p);
  for (const [input, { imports }] of Object.entries(metafile.inputs)) {
    if (!local(input)) continue;
    graph.set(real(path.resolve(cwd, input)), imports.filter((i) => !i.external && local(i.path)).map((i) => real(path.resolve(cwd, i.path))));
  }
  return graph;
}

// The repo's own files: not a package, and not the kit's engine (which a
// workspace checkout links outside node_modules). The kit's test fixtures are
// a catalog like any repo's.
function ownFile(file) {
  const p = posix(file);
  const kit = `${posix(KIT)}/`;
  return SOURCE.test(p) && !p.includes('/node_modules/') && (!p.startsWith(kit) || p.startsWith(`${kit}test/`)) && existsSync(file);
}

// A record as JSON within the size the board keeps, dropping history first.
function fitRecord(record) {
  const full = JSON.stringify(record);
  if (utf8(full) <= MAX_RECORD_BYTES) return record;
  const { history: _history, decisions: _decisions, proposals: _proposals, ...rest } = record;
  if (utf8(JSON.stringify(rest)) <= MAX_RECORD_BYTES) return { ...rest, trimmed: true };
  const { specs, callouts, sizes, states, status, presentation } = record;
  const small = { specs, callouts, sizes, states, status, presentation, trimmed: true };
  return utf8(JSON.stringify(small)) <= MAX_RECORD_BYTES ? small : { status, trimmed: true };
}

/**
 * The sources file's contents, from the manifest bundle (its text, source map
 * and metafile) and the screens the catalog draws with their functions.
 * include: absolute files or directories to keep even when git doesn't track them.
 */
export function collectScreenSources({ screens, bundleFile, mapFile, metafile, configFile, catalog, include = [], cwd = process.cwd(), env = process.env, log = console.log }) {
  const bundle = readFileSync(bundleFile, 'utf8');
  const map = new SourceMap(JSON.parse(readFileSync(mapFile, 'utf8')));
  const starts = lineStarts(bundle);
  const mapDir = path.dirname(mapFile);
  const graph = importGraph(metafile, cwd, (p) => (existsSync(p) ? realpathSync(p) : p));
  const configDir = path.dirname(path.resolve(configFile));
  const repo = repoInfo(configDir, env);
  // Real paths on both sides: a temp or linked directory (macOS's /var) reads
  // differently in the bundle's map than in the config.
  const real = (p) => (existsSync(p) ? realpathSync(p) : p);
  const root = real(repo.root ?? configDir);
  // A real path's place in the repo, without resolving it again.
  const relative = (canonical) => {
    const rel = posix(path.relative(root, canonical));
    return isRepoFilePath(rel) ? rel : null;
  };
  const tracked = repo.root ? trackedFiles(root) : null;
  if (!tracked) log('Screen sources: not a git checkout, so only the screens’ records are kept, not their source files.');
  // sourceInclude needs a checkout, and each entry must be inside it.
  const inside = (p) => p === root || p.startsWith(`${root}${path.sep}`);
  const included = tracked ? include.map((p) => real(path.resolve(p))).filter((p) => {
    if (inside(p) && p !== root) return true;
    log('Screen sources: a sourceInclude entry outside the repo (or the whole repo) is left out');
    return false;
  }) : [];
  const allowed = (file, rel) => !!tracked && (tracked.has(byteKey(Buffer.from(rel, 'utf8'))) || included.some((p) => file === p || file.startsWith(`${p}${path.sep}`)));
  let untracked = 0;

  const usable = screens.filter((s) => SEGMENT.test(s.app) && SEGMENT.test(s.area) && SEGMENT.test(s.screen)).slice(0, MAX_SCREENS);
  const defs = usable.map((s) => [...new Set(s.draws.map((fn) => definingFile(fn, bundle, starts, map, mapDir)).filter(Boolean).map(real))]);
  // Which screens each module draws, so a screen's graph skips the others'.
  const draws = new Map();
  defs.forEach((files, i) => files.forEach((f) => draws.set(f, [...(draws.get(f) ?? []), i])));
  const catalogFile = real(path.resolve(catalog));

  const files = {};
  const skipped = new Map();
  const refused = new Set();
  let total = 0;
  let recordBytes = 0;
  let refBytes = 0;
  // One canonical path names, authorizes and opens each file: readChecked
  // opens that path without following a link and refuses it if it no longer
  // resolves to itself. A checkout changed while it builds is not supported
  // beyond that (no traversal from an open root directory).
  const keep = (file) => {
    const canonical = real(file);
    const rel = relative(canonical);
    if (!rel || refused.has(rel)) return null;
    if (Object.hasOwn(files, rel)) return rel;
    if (skipped.has(rel)) return null;
    if (!allowed(canonical, rel)) {
      // Not tracked: left out, and not named either.
      refused.add(rel);
      untracked++;
      return null;
    }
    const source = readChecked(canonical);
    if (source === null) {
      refused.add(rel);
      return null;
    }
    const bytes = utf8(source);
    const size = stringSize(source);
    if (!source.isWellFormed() || bytes > MAX_SOURCE_FILE_BYTES || total + size > MAX_SOURCE_BYTES || Object.keys(files).length >= MAX_SOURCE_FILES) {
      skipped.set(rel, bytes);
      return null;
    }
    files[rel] = source;
    total += size;
    return rel;
  };

  const out = [];
  usable.forEach((s, i) => {
    const mine = new Set(defs[i]);
    const seen = new Set();
    const list = [];
    const queue = [...mine];
    while (queue.length && list.length < MAX_SCREEN_FILES) {
      const file = queue.shift();
      if (seen.has(file)) continue;
      seen.add(file);
      const drawsOthers = (draws.get(file) ?? []).some((j) => j !== i);
      if (!mine.has(file) && (drawsOthers || file === catalogFile)) continue;
      if (!ownFile(file)) continue;
      // Every screen's file list counts toward what the board takes in one call.
      const rel = keep(file);
      if (rel && refBytes + REF_OVERHEAD + stringSize(rel) <= MAX_FILE_REFS_BYTES) {
        list.push(rel);
        refBytes += REF_OVERHEAD + stringSize(rel);
      }
      queue.push(...(graph.get(file) ?? []));
    }
    const where = `${s.app}/${s.area}/${s.screen}`;
    let record = fitRecord(s.record);
    const problem = recordProblem(record);
    if (problem) {
      log(`Screen sources: ${where}'s record is left out: ${problem}`);
      record = { trimmed: true };
    }
    const bytes = stringSize(JSON.stringify(record));
    if (recordBytes + bytes > MAX_RECORDS_BYTES) record = { trimmed: true };
    recordBytes += stringSize(JSON.stringify(record));
    const entry = defs[i][0] ? relative(defs[i][0]) : null;
    const status = String(s.status).toLowerCase();
    out.push({
      app: s.app, area: s.area, screen: s.screen, title: String(s.title).slice(0, 300).toWellFormed(), status: SCREEN_STATUS.test(status) ? status : 'unknown',
      entry: entry && list.includes(entry) ? entry : null, files: list, record,
    });
  });
  if (untracked) log(`Screen sources: ${untracked} imported file${untracked === 1 ? '' : 's'} git doesn't track left out (list generated ones in sourceInclude)`);

  return {
    version: 1,
    kitVersion: KIT_VERSION,
    repo: { name: repo.name, sha: repo.sha, dirty: repo.dirty, config: relative(real(path.resolve(configFile))) },
    screens: out,
    files,
    skipped: [...skipped].slice(0, MAX_SKIPPED).map(([p, bytes]) => ({ path: p, bytes })),
  };
}

const SCREEN_FIELDS = ['app', 'area', 'screen', 'title', 'status', 'entry', 'files', 'record'];
const plain = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

// What the build writes: a list of screens, each with every field, a map of files, and a list of skipped ones.
function artifactProblem(built) {
  if (!plain(built)) return 'not an object';
  if (built.version !== 1) return 'version is not 1';
  if (built.repo !== undefined && !plain(built.repo)) return 'repo is not an object';
  if (!Array.isArray(built.screens)) return 'screens is not a list';
  if (!plain(built.files)) return 'files is not an object';
  if (built.skipped !== undefined && !Array.isArray(built.skipped)) return 'skipped is not a list';
  const missing = built.screens.findIndex((s) => !plain(s) || SCREEN_FIELDS.some((k) => !Object.hasOwn(s, k)));
  if (missing !== -1) return `screen ${missing + 1} lacks a field`;
  return null;
}

/**
 * The request body for the sources beside a board, and its sha256, which
 * publish sends with the board (x-board-sources) so the board takes these
 * sources and no others. Before anything is published, the body passes the
 * board's own checks (source-limits.mjs), on the bytes that will be sent:
 * sources the board would refuse throw here, and nothing is published.
 */
export function prepareScreenSources({ file, log = console.log, env = process.env }) {
  const built = JSON.parse(readFileSync(file, 'utf8'));
  // The artifact's shape first: a broken one would otherwise go out as an
  // empty publication and take every screen's source off the board.
  const broken = artifactProblem(built);
  if (broken) throw new Error(`${path.basename(file)} is not a screen sources file the kit built (${broken}). Nothing was published. Build again, or publish without them (--no-sources).`);
  // What goes out is rebuilt here from the fields the board takes, each
  // checked as the board would: an artifact from another job could carry
  // anything, a remote URL with a token in it included. A value that fails is
  // left out and never repeated in the log.
  const repo = built?.repo && typeof built.repo === 'object' ? built.repo : {};
  // Built in one job, published in another: the publishing job knows the commit too.
  const name = nameOf(env.GITHUB_REPOSITORY) ?? nameOf(repo.name);
  if (name === null && repo.name != null) log('Screen sources: the repo name in screens-source.json is not owner/name, so it is left out');
  const body = {
    version: 1,
    ...(isKitVersion(built?.kitVersion) && { kitVersion: built.kitVersion }),
    repo: { name, sha: shaOf(env.GITHUB_SHA) ?? shaOf(repo.sha), dirty: repo.dirty === true, config: isRepoFilePath(repo.config) ? repo.config : null },
    screens: (Array.isArray(built?.screens) ? built.screens : []).map((s) => Object.fromEntries(SCREEN_FIELDS.map((k) => [k, s?.[k]]))),
    files: built?.files && typeof built.files === 'object' ? built.files : {},
    skipped: Array.isArray(built?.skipped) ? built.skipped.map((s) => ({ path: s?.path, bytes: s?.bytes })) : [],
  };
  const text = JSON.stringify(body);
  const bytes = Buffer.from(text, 'utf8');
  // The board's checks, in its order, on what it will receive.
  const scanned = bodyProblem(bytes);
  const checked = scanned ? { problem: scanned } : checkScreenSources(JSON.parse(text), isKitVersion);
  const found = checked.problem;
  if (found) {
    throw new Error(`The screen sources in ${path.basename(file)} are more than Spec Board takes (${found.status}): ${found.message}. Nothing was published. Build again, or publish without them (--no-sources).`);
  }
  // What the board must say it took: these screens and files.
  return { text, sha256: createHash('sha256').update(bytes).digest('hex'), screens: checked.upload.screens.length, files: checked.upload.files.length };
}

/**
 * Uploads prepared sources beside the board just published at boardRev.
 * Throws when they aren't taken: the board is already published, so the
 * message says so and what to do.
 */
export async function uploadScreenSources({ request, prepared, boardRev, log = console.log }) {
  try {
    const result = await request('PUT', '/board/sources', prepared.text, { 'content-type': 'application/json', 'x-board-rev': String(boardRev) });
    // Taken means the board says so: this revision, and what it holds.
    if (result?.boardRevision !== boardRev || result.screens !== prepared.screens || result.files !== prepared.files) {
      throw new Error('Spec Board did not confirm it took them for this revision');
    }
    log(`Screen sources: ${result.screens} screens, ${result.files} files`);
    return result;
  } catch (error) {
    const status = /failed \((\d{3})\)/.exec(error.message)?.[1];
    const why = status === '409' ? 'the board moved on since this publish, or these are not the sources it was published with' : error.message;
    throw new Error(`Board revision ${boardRev} is published, but its screen sources were not uploaded: ${why}. Publish again to add them, or publish with --no-sources to leave them out.`);
  }
}
