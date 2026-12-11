import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { assertRecord } from './design-system-source.mjs';
import { prepareScreenSources, uploadScreenSources } from './sources.mjs';
import { isKitVersion } from './version.mjs';

export const DEFAULT_URL = 'https://specboard.ontesseract.com';
export const STAGING_URL = 'https://specboard.staging.ontesseract.com';

const PROJECT = /^[a-z0-9][a-z0-9-]*$/;
const REVISION = (value) => Number.isSafeInteger(value) && value > 0;

function boardOrigin(value) {
  const url = URL.canParse(value) ? new URL(value) : null;
  // A local board can be used to test a publishing workflow.
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url?.hostname);
  if (!url || (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback))
    || url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error('--url and SPECBOARD_URL must name an HTTPS origin (HTTP is allowed on loopback)');
  }
  return url.origin;
}

function credential(name, value) {
  // Reject malformed values before fetch can echo a header value in an error.
  if (typeof value !== 'string' || !/^[!-~]+$/.test(value)) throw new Error(`${name} must be set to a valid credential`);
  return value;
}

function client({ url, project, token, accessId, accessSecret, trusted = false }) {
  if (typeof project !== 'string' || !PROJECT.test(project)) throw new Error('--project or SPECBOARD_PROJECT must be a project slug');
  const origin = boardOrigin(url);
  const base = `${origin}/api/projects/${project}`;
  const access = {};
  if (accessId || accessSecret) {
    access['cf-access-client-id'] = credential('CF_ACCESS_CLIENT_ID', accessId);
    access['cf-access-client-secret'] = credential('CF_ACCESS_CLIENT_SECRET', accessSecret);
  }
  // With trusted publishing the bearer is the short-lived credential the
  // exchange returns, set once it has one.
  if (!trusted && !token) throw new Error('SPECBOARD_TOKEN must be set, or publish from GitHub Actions as a trusted publisher (permissions: id-token: write)');
  let bearer = trusted ? undefined : `Bearer ${credential('SPECBOARD_TOKEN', token)}`;
  async function request(method, route, body, extra = {}) {
    if (!bearer) throw new Error('No publishing credential yet');
    let response;
    try {
      response = await fetch(base + route, { method, headers: { ...access, authorization: bearer, ...extra }, body, redirect: 'manual', signal: AbortSignal.timeout(120_000) });
    } catch {
      throw new Error(`${method} ${route} could not reach Spec Board`);
    }
    const data = await response.json().catch(() => null);
    if (!response.ok) {
      // An API or proxy can reflect request headers. Only show the numeric live revision.
      const live = response.status === 409 && typeof data?.error === 'string'
        ? /^Board base is stale; live revision is (\d+)$/.exec(data.error)?.[1]
        : undefined;
      const detail = live ? `; live revision is ${live}. Build and publish again from that base.`
        : response.status === 401 || response.status === 403 ? `; check ${bearer?.startsWith('Bearer sbpc_') ? "the project's trusted publisher" : 'SPECBOARD_TOKEN'}, CF_ACCESS_CLIENT_ID and CF_ACCESS_CLIENT_SECRET`
        : response.status >= 300 && response.status < 400 ? '; redirected, check SPECBOARD_URL, CF_ACCESS_CLIENT_ID and CF_ACCESS_CLIENT_SECRET'
        : '';
      throw new Error(`${method} ${route} failed (${response.status})${detail}`);
    }
    return data;
  }
  return { origin, base, access, request, useCredential: (value) => { bearer = `Bearer ${credential('the publishing credential', value)}`; } };
}

// The board's own refusal of a GitHub token, which says what to fix (the
// trusted publisher, the job's environment or branch). Shown only when it is
// one of those sentences and carries no token.
const EXCHANGE_REFUSAL = /^(The GitHub token was refused: |No trusted publisher of )[ -~]{1,1200}$/;
function exchangeRefusal(data, secrets) {
  const text = typeof data?.error === 'string' ? data.error : '';
  return EXCHANGE_REFUSAL.test(text) && !secrets.some((s) => s && text.includes(s)) && !/eyJ|sbpc_|sbat_/.test(text) ? `: ${text}` : '';
}

/**
 * Trusted publishing from GitHub Actions (T-644): asks GitHub for the job's
 * OIDC token with the board's origin as its audience, and trades it for a
 * ten-minute credential that can only upload this project's board. Needs
 * `permissions: id-token: write` on the job and a trusted publisher on the
 * project. Neither token is ever printed.
 */
// The runner's token service: GitHub-hosted and self-hosted runners on
// github.com are given a URL on this domain. The request token goes nowhere
// else, so a wrong or overridden ACTIONS_ID_TOKEN_REQUEST_URL can't collect it.
const ACTIONS_TOKEN_HOST = /^[a-z0-9-]+(?:\.[a-z0-9-]+)*\.actions\.githubusercontent\.com$/;

/** The request URL when it is HTTPS on GitHub Actions' token host, on the default port, with no user info; otherwise null. */
export function actionsTokenUrl(value) {
  const url = typeof value === 'string' && URL.canParse(value) ? new URL(value) : null;
  if (!url || url.protocol !== 'https:' || url.port !== '' || url.username || url.password || !ACTIONS_TOKEN_HOST.test(url.hostname)) return null;
  return url;
}

// Spec Board answers 429 when too many exchanges came from the runner's
// address (GitHub's runners share them) or for the publisher in the last
// minute, with Retry-After: the seconds until that minute is over. The same
// token is tried again, at most three times in all, after the Retry-After
// plus up to a second of jitter. All of it, the requests and the waits,
// stays within a minute of the first try, by a monotonic clock: a wait that
// would end past that isn't started, and each request gets only the time left.
const EXCHANGE_TRIES = 3;
const EXCHANGE_BUDGET_MS = 60_000;
const sleepFor = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
function retryAfterMs(response) {
  const after = Number(response.headers.get('retry-after'));
  return (Number.isFinite(after) && after > 0 ? Math.min(Math.ceil(after), 60) : 60) * 1000;
}

export async function exchangeGithubToken({ origin, base, access }, { requestUrl, requestToken, sleep = sleepFor, now = () => performance.now() }) {
  const ask = actionsTokenUrl(requestUrl);
  if (!ask) throw new Error('ACTIONS_ID_TOKEN_REQUEST_URL must be an HTTPS URL on *.actions.githubusercontent.com');
  ask.searchParams.set('audience', origin);
  let response;
  try {
    response = await fetch(ask, { headers: { authorization: `bearer ${credential('ACTIONS_ID_TOKEN_REQUEST_TOKEN', requestToken)}`, accept: 'application/json' }, redirect: 'error', signal: AbortSignal.timeout(30_000) });
  } catch {
    throw new Error('Could not ask GitHub for an OIDC token; give the publish job permissions: id-token: write');
  }
  const issued = await response.json().catch(() => null);
  const jwt = typeof issued?.value === 'string' && /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(issued.value) ? issued.value : null;
  if (!response.ok || !jwt) throw new Error(`GitHub did not issue an OIDC token (${response.status}); give the publish job permissions: id-token: write`);
  const deadline = now() + EXCHANGE_BUDGET_MS;
  for (let attempt = 1; ; attempt += 1) {
    try {
      const left = Math.max(1, Math.floor(deadline - now()));
      response = await fetch(`${base}/board/oidc-token`, { method: 'POST', headers: { ...access, authorization: `Bearer ${jwt}` }, redirect: 'manual', signal: AbortSignal.timeout(left) });
    } catch {
      throw new Error('POST /board/oidc-token could not reach Spec Board');
    }
    if (response.status !== 429 || attempt >= EXCHANGE_TRIES) break;
    const wait = retryAfterMs(response) + Math.round(Math.random() * 1000);
    if (now() + wait >= deadline) break;
    await sleep(wait);
    // A wait that ran long (a busy runner) may have used up the minute: then
    // the last 429 stands, rather than a request started with no time left.
    if (deadline - now() < 1_000) break;
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(`POST /board/oidc-token failed (${response.status})${exchangeRefusal(data, [jwt, requestToken])}`);
  if (typeof data?.token !== 'string' || !/^sbpc_[A-Za-z0-9_-]{12}_[A-Za-z0-9_-]{43}$/.test(data.token)) throw new Error('Spec Board did not return a publishing credential');
  if (!(Number.isSafeInteger(data.liveRevision) && data.liveRevision >= 0)) throw new Error('Spec Board did not return the live revision');
  return { token: data.token, liveRevision: data.liveRevision };
}

function buildForPublish({ configFile, outDir, systems }) {
  // The catalog runs in Node when collecting its manifest. Keep publish credentials
  // out of that process and omit debug and preload flags inherited from the shell.
  const env = Object.fromEntries(['PATH', 'SystemRoot', 'TMPDIR', 'TEMP', 'TMP', 'LANG'].map((k) => [k, process.env[k]]).filter(([, value]) => value !== undefined));
  const script = fileURLToPath(new URL('./publish-build.mjs', import.meta.url));
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [script], { env, stdio: ['pipe', 'inherit', 'inherit'] });
    child.on('error', () => reject(new Error('Could not start the board build')));
    child.on('close', (code) => code === 0 ? resolve() : reject(new Error('Board build failed')));
    child.stdin.on('error', () => reject(new Error('Could not send the board config to the build')));
    child.stdin.end(JSON.stringify({ configFile, outDir, systems }));
  });
}

// The sha256 of the screen sources the board was built with (build.mjs), or null.
function sourcesFromHtml(html) {
  return /<meta name="specboard-sources" content="([0-9a-f]{64})">/.exec(html.slice(0, 4096))?.[1] ?? null;
}

// The sources beside the board, only if they are the ones it was built with:
// checked before anything is sent, so another build's artifact never goes out.
function builtSources(html, file, log) {
  const named = sourcesFromHtml(html);
  const present = existsSync(file);
  if (!named && !present) return null;
  if (!present) throw new Error(`board.html was built with screen sources, but ${path.basename(file)} is not beside it. Nothing was published. Publish the whole build output, or publish with --no-sources.`);
  const digest = createHash('sha256').update(readFileSync(file)).digest('hex');
  if (digest !== named) {
    throw new Error(`${path.basename(file)} is not the one board.html was built with${named ? '' : ' (board.html names none)'}. Nothing was published. Build again, or publish with --no-sources.`);
  }
  return prepareScreenSources({ file, log });
}

function kitFromHtml(html) {
  // Every kit build puts this marker in its head. A pre-kit file can omit it.
  const match = /<meta name="specboard-kit" content="([^"]*)">/.exec(html.slice(0, 4096));
  if (match && !isKitVersion(match[1])) throw new Error('The specboard-kit meta tag must contain a semantic version');
  return match?.[1];
}

export async function publish({
  url = DEFAULT_URL, project, token, accessId, accessSecret, oidc, configFile = 'board.config.json',
  outDir = 'dist', from, manifestFile, includeNotes = true, includeSources = true, note = '', force = false, log = console.log,
}) {
  if (from === '') throw new Error('--from needs a path to board.html');
  // No SPECBOARD_TOKEN in a GitHub Actions job that may ask for an OIDC token: trusted publishing.
  const trusted = !token && !!oidc?.requestUrl && !!oidc?.requestToken;
  if (trusted && from == null) throw new Error('Trusted publishing uploads a built board: build in an earlier job, then publish --from dist/board.html');
  const api = client({ url, project, token, accessId, accessSecret, trusted });
  const { origin, request } = api;
  if (note.length > 2_000) throw new Error('--note must be at most 2,000 characters');
  let base;
  if (trusted) {
    // The credential can't read the revision list, so the exchange says the live revision.
    const { token: credential, liveRevision } = await exchangeGithubToken(api, oidc);
    api.useCredential(credential);
    log('Publishing as a trusted publisher (GitHub Actions OIDC)');
    if (!force) base = liveRevision;
  } else if (!force) {
    const revisions = await request('GET', '/board');
    if (!Array.isArray(revisions) || (revisions.length > 0 && !REVISION(revisions[0]?.rev))) {
      throw new Error('Spec Board returned an invalid revision list');
    }
    base = revisions[0]?.rev ?? 0;
  }
  if (from == null) {
    const systems = await request('GET', '/design-systems');
    if (!Array.isArray(systems)) throw new Error('Spec Board returned an invalid design system list');
    systems.forEach((system, index) => assertRecord(system, `Spec Board design system ${index + 1}`));
    await buildForPublish({ configFile, outDir, systems });
  }

  const file = from ?? path.join(outDir, 'board.html');
  const manifest = manifestFile ?? path.join(path.dirname(file), 'manifest.json');
  const notesIndex = path.join(path.dirname(manifest), 'notes.json');
  const html = readFileSync(file, 'utf8');
  const kit = kitFromHtml(html);
  const noteHeader = note ? { 'x-board-note': encodeURIComponent(note) } : {};
  // Each screen's record and source files (T-646): their digest goes with the
  // board, which then takes those sources and no others.
  const sourcesFile = path.join(path.dirname(manifest), 'screens-source.json');
  // They pass the board's checks before the board is published, or nothing is.
  const sources = includeSources ? builtSources(html, sourcesFile, log) : null;
  const data = await request('PUT', '/board', html, {
    'content-type': 'text/html; charset=utf-8',
    ...noteHeader,
    ...(base !== undefined && { 'x-board-base': String(base) }),
    ...(kit && { 'x-board-kit': kit }),
    ...(sources && { 'x-board-sources': sources.sha256 }),
  });
  if (!REVISION(data?.rev)) throw new Error('Spec Board did not confirm the published revision');

  if (existsSync(manifest) || manifestFile) {
    // With the board upload's receipt: Spec Board takes it only for that board,
    // and refuses it if another revision has gone live since.
    const receipt = typeof data.receipt === 'string' && /^[1-9]\d{0,15}\.[0-9a-f]{64}\.[0-9a-f]{64}$/.test(data.receipt) ? data.receipt : null;
    const result = await request('PUT', '/board/manifest', readFileSync(manifest, 'utf8'), { 'content-type': 'application/json', ...(receipt && { 'x-board-receipt': receipt }) });
    if (Number.isSafeInteger(result?.screens)) log(`Screen manifest: ${result.screens} screens`);
  }
  // A board that took their digest echoes it and takes the sources. Only a
  // board that predates them says nothing of it; any other answer fails. A
  // trusted publisher uploads them with its credential, like the board.
  let sourcesError;
  if (sources && data.sources === undefined) log('Screen sources not uploaded: this Spec Board does not take them yet');
  else if (sources && data.sources !== sources.sha256) {
    sourcesError = new Error(`Board revision ${data.rev} is published, but Spec Board recorded a different digest for its screen sources, so they were not uploaded. Publish again, or publish with --no-sources to leave them out.`);
  } else if (sources) {
    try {
      await uploadScreenSources({ request, prepared: sources, boardRev: data.rev, log });
    } catch (error) {
      sourcesError = error;
    }
  }
  // A trusted publisher uploads the board, its manifest and its sources only.
  // Notes pages are project pages the shell shares project data with, so CI
  // HTML never becomes one (T-644); publish them with a project token.
  if (includeNotes && trusted && existsSync(notesIndex)) log('Notes pages are not published by a trusted publisher; publish them with SPECBOARD_TOKEN');
  else if (includeNotes && existsSync(notesIndex)) {
    for (const n of JSON.parse(readFileSync(notesIndex, 'utf8'))) {
      if (typeof n.app !== 'string' || !PROJECT.test(n.app)) throw new Error('A notes page needs a slug as its app id');
      const page = path.join(path.dirname(manifest), 'notes', n.app, 'notes.html');
      if (!existsSync(page)) continue;
      const result = await request('PUT', `/pages/notes-${n.app}`, readFileSync(page, 'utf8'), {
        'content-type': 'text/html; charset=utf-8',
        'x-page-title': encodeURIComponent(`${n.name} notes`),
        'x-page-area': encodeURIComponent(n.area),
        ...(note && { 'x-page-note': encodeURIComponent(note) }),
      });
      if (REVISION(result?.rev)) log(`Notes for ${n.app}: revision ${result.rev}`);
    }
  }
  log(`${data.unchanged === true ? 'Unchanged at' : 'Published'} revision ${data.rev}: ${origin}/p/${project}/screens`);
  // Asked for and not taken: the publish fails, after everything else went up.
  if (sourcesError) throw sourcesError;
  return data;
}
