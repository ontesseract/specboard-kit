// What Spec Board keeps of the screen sources a publish uploads (T-646). The
// kit and the board read these same numbers and checks, so the kit skips what
// the board would refuse rather than failing a publish.

// One part of app/area/screen: what a catalog names its apps, areas and screens.
export const SCREEN_SEGMENT = '[A-Za-z0-9][A-Za-z0-9._-]{0,79}';

// The board hands the whole upload to the project's store in one call, which
// carries at most 32 MiB. Sizes below are counted as that call may copy them,
// two bytes for every UTF-16 code unit (stringSize), so they are a hard bound.
// A large catalog (940 screens) comes to about 17 MB.
export const MAX_RPC_BYTES = 28 * 1024 * 1024;
// The request, in UTF-8 bytes.
export const MAX_REQUEST_BYTES = 24 * 1024 * 1024;
// One file, in UTF-8 bytes.
export const MAX_SOURCE_FILE_BYTES = 256 * 1024;
// All the source, in call bytes (8M code units).
export const MAX_SOURCE_BYTES = 16 * 1024 * 1024;
export const MAX_SOURCE_FILES = 4_000;
export const MAX_SCREENS = 2_000;
export const MAX_SCREEN_FILES = 400;
// Every screen's list of file paths, together, in call bytes with each path's framing.
export const MAX_FILE_REFS_BYTES = 3 * 1024 * 1024;
// What each path in a screen's file list costs besides its characters.
export const REF_OVERHEAD = 8;
// One record, in UTF-8 bytes as JSON.
export const MAX_RECORD_BYTES = 64 * 1024;
// All the records, in call bytes.
export const MAX_RECORDS_BYTES = 5 * 1024 * 1024;
export const MAX_RECORD_DEPTH = 8;
export const MAX_CALLOUTS = 200;
export const MAX_SKIPPED = 1_000;

const CONTROL = /[\u0000-\u001f\u007f]/;

// A path relative to the repo's root, checked part by part: forward slashes,
// no empty, . or .. part, no backslash, colon (a Windows drive) or control
// character, and well-formed Unicode.
export function isRepoFilePath(path) {
  if (typeof path !== 'string' || path.length < 1 || path.length > 300) return false;
  if (!path.isWellFormed() || CONTROL.test(path) || /[\\:]/.test(path)) return false;
  return path.split('/').every((part) => part !== '' && part !== '.' && part !== '..');
}

// owner/name, or host/owner/name. Never a URL: a remote can carry credentials.
// No part is only dots.
const NAME_PART = '(?!\\.+(?:/|$))[A-Za-z0-9._-]{1,100}';
const REPO_NAME = new RegExp(`^${NAME_PART}(?:/${NAME_PART}){1,2}$`);
export const isRepoName = (name) => typeof name === 'string' && name.length <= 200 && REPO_NAME.test(name);
export const COMMIT_SHA = /^[0-9a-f]{40}(?:[0-9a-f]{24})?$/;
// A screen's status, as the board's pills name them.
export const SCREEN_STATUS = /^[a-z][a-z0-9-]{0,39}$/;
// A callout's id, which a comment anchors to.
export const CALLOUT_ID = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,79}$/;

const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);

function deeperThan(value, limit) {
  const stack = [[value, 1]];
  while (stack.length) {
    const [v, depth] = stack.pop();
    if (!v || typeof v !== 'object') continue;
    if (depth > limit) return true;
    for (const child of Object.values(v)) stack.push([child, depth + 1]);
  }
  return false;
}

/** Why a screen record can't be kept, or null. The board reads stored records with it too. */
export function recordProblem(record) {
  if (!isObject(record)) return 'a record is an object';
  if (deeperThan(record, MAX_RECORD_DEPTH)) return `a record nests at most ${MAX_RECORD_DEPTH} levels`;
  const { callouts } = record;
  if (callouts === undefined) return null;
  if (!Array.isArray(callouts) || callouts.length > MAX_CALLOUTS) return `callouts is a list of at most ${MAX_CALLOUTS}`;
  const ids = new Set();
  for (const c of callouts) {
    if (!isObject(c) || typeof c.id !== 'string' || !CALLOUT_ID.test(c.id)) return 'each callout has an id of letters, digits, dots, dashes, underscores or colons';
    if (ids.has(c.id)) return `callout ${c.id} appears twice`;
    ids.add(c.id);
    if ((c.title !== undefined && typeof c.title !== 'string') || (c.does !== undefined && typeof c.does !== 'string')) {
      return `callout ${c.id}: title and does are text`;
    }
  }
  return null;
}

/** A record's callouts, or none when the record isn't one the board keeps. */
export function recordCallouts(record) {
  if (recordProblem(record)) return [];
  return (record.callouts ?? []).map((c) => ({ id: c.id, title: c.title ?? c.id, ...(c.does !== undefined && { does: c.does }) }));
}

/**
 * At least what a string takes in the store's call: two bytes a UTF-16 code
 * unit. V8 copies a one-byte string in one, but a string whose backing is
 * two-byte (even if every character fits in one) in two.
 */
export const stringSize = (s) => 2 * s.length;

/** An upper bound on a value's size in the store's call: each string, number and key, and a little for each tag. */
export function rpcSize(value) {
  let total = 0;
  const stack = [value];
  while (stack.length) {
    const v = stack.pop();
    total += 8;
    if (typeof v === 'string') total += stringSize(v);
    else if (typeof v === 'number') total += 8;
    else if (Array.isArray(v)) for (const child of v) stack.push(child);
    else if (v && typeof v === 'object') {
      for (const [k, child] of Object.entries(v)) {
        total += 8 + stringSize(k);
        stack.push(child);
      }
    }
  }
  return total;
}

// ---------- the checks on an upload, shared by the kit and the board ----------
// The kit runs these before it publishes a board, and the board runs them on
// what arrives, so a board never takes a digest for sources it then refuses.
// Each answers null, or a problem: the HTTP status the board answers with and
// why. The order is the board's: the cheapest bounds first.

const problem = (status, message) => ({ status, message });
const kb = (n) => `${Math.floor(n / 1024)} KB`;
const mb = (n) => `${n / 1024 / 1024} MB`;

/** A well-formed string's length in UTF-8 bytes, without encoding it. */
export function utf8Length(s) {
  let n = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    // A surrogate pair is four bytes, two for each half.
    n += c < 0x80 ? 1 : c < 0x800 || (c >= 0xd800 && c <= 0xdfff) ? 2 : 3;
  }
  return n;
}

/** What the body's JSON may hold before it is parsed. */
export const JSON_LIMITS = {
  // The upload nests 3 deep around a record of at most MAX_RECORD_DEPTH.
  depth: 16,
  // A large catalog (940 screens) holds about 80,000.
  values: 500_000,
  // The largest source file, escaped: at most six bytes a character.
  string: 6 * MAX_SOURCE_FILE_BYTES + 2,
};

const literalByte = (c) => (c >= 0x30 && c <= 0x39) || (c >= 0x61 && c <= 0x7a) || (c >= 0x41 && c <= 0x5a) || c === 0x2e || c === 0x2b || c === 0x2d;

/**
 * Before the body is parsed: its size in bytes, how deep it nests, how many
 * values it holds and how long its longest string is, in one pass over the
 * bytes. Many small values would fill memory long before a count of parsed
 * values could refuse them. Malformed JSON gets past this and fails to parse.
 */
export function bodyProblem(bytes, limits = JSON_LIMITS) {
  if (bytes.length > MAX_REQUEST_BYTES) return problem(413, `The sources are at most ${mb(MAX_REQUEST_BYTES)} as JSON; these are ${kb(bytes.length)}`);
  let depth = 0;
  let values = 0;
  const n = bytes.length;
  for (let i = 0; i < n; i++) {
    const b = bytes[i];
    if (b === 0x22) {
      const start = i;
      for (i++; i < n && bytes[i] !== 0x22; i++) if (bytes[i] === 0x5c) i++;
      if (i - start > limits.string) return problem(413, `A string in the sources is longer than ${kb(limits.string)}`);
      values++;
    } else if (b === 0x7b || b === 0x5b) {
      values++;
      if (++depth > limits.depth) return problem(400, `The sources nest more than ${limits.depth} levels`);
    } else if (b === 0x7d || b === 0x5d) {
      depth--;
    } else if (b === 0x2d || (b >= 0x30 && b <= 0x39) || b === 0x74 || b === 0x66 || b === 0x6e) {
      // A number or true, false, null: one value however long.
      values++;
      while (i + 1 < n && literalByte(bytes[i + 1])) i++;
    }
    if (values > limits.values) return problem(413, `The sources hold more than ${limits.values.toLocaleString('en-US')} values`);
  }
  return null;
}

const SEGMENT_RE = new RegExp(`^${SCREEN_SEGMENT}$`);
const KEYS = {
  body: ['version', 'kitVersion', 'repo', 'screens', 'files', 'skipped'],
  repo: ['name', 'sha', 'dirty', 'config'],
  screen: ['app', 'area', 'screen', 'title', 'status', 'entry', 'files', 'record'],
  skipped: ['path', 'bytes'],
};
const extraKey = (value, keys) => Object.keys(value).find((k) => !keys.includes(k));
const BAD_PATH = 'a path relative to the repo, with no empty, . or .. part and no control characters';
const absent = (v) => v === undefined || v === null;

// Before any entry is checked: how many screens, files and skipped files the
// body holds and how much source, so a huge list is refused before it is walked.
function countProblem(body) {
  const { screens, files, skipped } = body;
  if (Array.isArray(screens) && screens.length > MAX_SCREENS) return problem(413, `A publish keeps at most ${MAX_SCREENS} screens; this one has ${screens.length}`);
  if (Array.isArray(skipped) && skipped.length > MAX_SKIPPED) return problem(413, `A publish lists at most ${MAX_SKIPPED} skipped files`);
  if (isObject(files)) {
    let count = 0;
    let total = 0;
    for (const key in files) {
      if (!Object.hasOwn(files, key)) continue;
      if (++count > MAX_SOURCE_FILES) return problem(413, `A publish keeps at most ${MAX_SOURCE_FILES} source files; this one has more`);
      const source = files[key];
      if (typeof source !== 'string') continue;
      // A code unit is at least one UTF-8 byte.
      if (source.length > MAX_SOURCE_FILE_BYTES) return problem(413, `A source file is at most ${kb(MAX_SOURCE_FILE_BYTES)}`);
      total += stringSize(source);
      if (total > MAX_SOURCE_BYTES) return problem(413, `A publish keeps at most ${mb(MAX_SOURCE_BYTES)} of source`);
    }
  }
  if (Array.isArray(screens)) {
    for (const s of screens) if (isObject(s) && Array.isArray(s.files) && s.files.length > MAX_SCREEN_FILES) return problem(413, `A screen names at most ${MAX_SCREEN_FILES} files`);
  }
  return null;
}

// The upload's shape, field by field: the first problem only.
function shapeProblem(body, isKitVersion) {
  const bad = (where, what) => problem(400, `${where}: ${what}`);
  if (body.version !== 1) return bad('version', 'must be 1');
  if (body.kitVersion !== undefined && !isKitVersion(body.kitVersion)) return bad('kitVersion', 'must be a semantic version');
  // Left out is none; null is not an object (as the board's schema had it).
  const repo = body.repo === undefined ? {} : body.repo;
  if (!isObject(repo)) return bad('repo', 'an object');
  if (extraKey(repo, KEYS.repo) !== undefined) return bad('repo', 'has a field the board does not take');
  if (!absent(repo.name) && !isRepoName(repo.name)) return bad('repo.name', 'owner/name or host/owner/name');
  if (!absent(repo.sha) && !(typeof repo.sha === 'string' && COMMIT_SHA.test(repo.sha))) return bad('repo.sha', 'a commit sha');
  if (repo.dirty !== undefined && typeof repo.dirty !== 'boolean') return bad('repo.dirty', 'true or false');
  if (!absent(repo.config) && !isRepoFilePath(repo.config)) return bad('repo.config', BAD_PATH);
  if (!Array.isArray(body.screens)) return bad('screens', 'a list');
  for (const [i, s] of body.screens.entries()) {
    const where = `screens[${i}]`;
    if (!isObject(s)) return bad(where, 'an object');
    if (extraKey(s, KEYS.screen) !== undefined) return bad(where, 'has a field the board does not take');
    for (const k of ['app', 'area', 'screen']) {
      if (typeof s[k] !== 'string' || !SEGMENT_RE.test(s[k])) return bad(`${where}.${k}`, 'letters, digits, dots, dashes and underscores, up to 80');
    }
    if (typeof s.title !== 'string' || s.title.length > 300 || !s.title.isWellFormed()) return bad(`${where}.title`, 'well-formed text of at most 300 characters');
    if (typeof s.status !== 'string' || !SCREEN_STATUS.test(s.status)) return bad(`${where}.status`, 'lowercase letters, digits and dashes');
    if (s.entry !== null && !isRepoFilePath(s.entry)) return bad(`${where}.entry`, BAD_PATH);
    if (!Array.isArray(s.files) || !s.files.every(isRepoFilePath)) return bad(`${where}.files`, `a list of paths, each ${BAD_PATH}`);
    if (!isObject(s.record)) return bad(`${where}.record`, 'an object');
  }
  if (!isObject(body.files)) return bad('files', 'an object of path to source');
  for (const key in body.files) {
    if (!Object.hasOwn(body.files, key)) continue;
    if (!isRepoFilePath(key)) return bad('files', `each path is ${BAD_PATH}`);
    if (typeof body.files[key] !== 'string') return bad(`files: ${key}`, 'source is text');
  }
  if (body.skipped !== undefined) {
    if (!Array.isArray(body.skipped)) return bad('skipped', 'a list');
    for (const [i, s] of body.skipped.entries()) {
      if (!isObject(s) || extraKey(s, KEYS.skipped) !== undefined || !isRepoFilePath(s.path) || !Number.isSafeInteger(s.bytes) || s.bytes < 0) {
        return bad(`skipped[${i}]`, 'a path and its size in bytes');
      }
    }
  }
  return null;
}

// What a sha256 takes in the store's call: 64 hex characters.
const HASH = '0'.repeat(64);

/**
 * Every check the board makes on a parsed upload, in its order, and the
 * store's call it would make short of the hashes (upload.files carry no
 * sha256 yet; each is counted). isKitVersion comes from version.mjs, passed
 * in so this module imports nothing. Returns { problem } or { upload }.
 */
export function checkScreenSources(body, isKitVersion) {
  if (!isObject(body)) return { problem: problem(400, 'The sources are a JSON object') };
  if (extraKey(body, KEYS.body) !== undefined) return { problem: problem(400, 'The sources have a field the board does not take') };
  const early = countProblem(body) ?? shapeProblem(body, isKitVersion);
  if (early) return { problem: early };
  let total = 0;
  const files = [];
  for (const path of Object.keys(body.files)) {
    const source = body.files[path];
    if (!source.isWellFormed()) return { problem: problem(400, `${path}: source must be well-formed Unicode`) };
    const bytes = utf8Length(source);
    if (bytes > MAX_SOURCE_FILE_BYTES) return { problem: problem(413, `${path}: a source file is at most ${kb(MAX_SOURCE_FILE_BYTES)}; this one is ${kb(bytes)}`) };
    total += stringSize(source);
    files.push({ path, bytes, source });
  }
  if (total > MAX_SOURCE_BYTES) return { problem: problem(413, `A publish keeps at most ${mb(MAX_SOURCE_BYTES)} of source; this one has ${kb(total)}`) };
  const known = new Set(Object.keys(body.files));
  const seen = new Set();
  let recordBytes = 0;
  let refBytes = 0;
  const screens = [];
  for (const s of body.screens) {
    const path = `${s.app}/${s.area}/${s.screen}`;
    if (seen.has(path)) return { problem: problem(400, `${path} appears twice`) };
    seen.add(path);
    const list = [...new Set(s.files)];
    const missing = list.find((f) => !known.has(f));
    if (missing) return { problem: problem(400, `${path} names ${missing}, which the upload doesn't hold`) };
    if (s.entry !== null && !list.includes(s.entry)) return { problem: problem(400, `${path}: its entry must be one of its files`) };
    refBytes += list.reduce((n, f) => n + REF_OVERHEAD + stringSize(f), 0);
    const why = recordProblem(s.record);
    if (why) return { problem: problem(400, `${path}: ${why}`) };
    const record = JSON.stringify(s.record);
    if (!record.isWellFormed()) return { problem: problem(400, `${path}: its record must be well-formed Unicode`) };
    if (utf8Length(record) > MAX_RECORD_BYTES) return { problem: problem(413, `${path}: a record is at most ${kb(MAX_RECORD_BYTES)}`) };
    recordBytes += stringSize(record);
    screens.push({ path, title: s.title, status: s.status, entry: s.entry, files: list, record });
  }
  if (recordBytes > MAX_RECORDS_BYTES) return { problem: problem(413, `A publish's records are at most ${mb(MAX_RECORDS_BYTES)} together`) };
  if (refBytes > MAX_FILE_REFS_BYTES) return { problem: problem(413, `A publish's screens name at most ${mb(MAX_FILE_REFS_BYTES)} of file paths together`) };
  const repo = body.repo === undefined ? {} : body.repo;
  const upload = {
    boardRev: 0, repo: repo.name ?? null, sha: repo.sha ?? null, dirty: repo.dirty ?? false, config: repo.config ?? null,
    kitVersion: body.kitVersion ?? null, screens, files, skipped: body.skipped ?? [], digest: HASH,
  };
  // The store's call carries at most 32 MiB: refuse here, with room to spare.
  if (rpcSize({ ...upload, files: files.map((f) => ({ ...f, sha256: HASH })) }) > MAX_RPC_BYTES) {
    return { problem: problem(413, `These sources are more than the board takes in one publish (${mb(MAX_RPC_BYTES)} in all)`) };
  }
  return { upload };
}
