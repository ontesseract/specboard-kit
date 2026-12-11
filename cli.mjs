#!/usr/bin/env node
import { parseArgs } from 'node:util';

import { KIT_VERSION } from './version.mjs';

const usage = `Usage:
  node ./node_modules/@ontesseract/specboard-kit/cli.mjs build [--config board.config.json] [--out dist]
  node ./node_modules/@ontesseract/specboard-kit/cli.mjs publish [--config board.config.json | --from board.html]
                                                    [--out dist] [--project slug] [--url origin | --staging]
                                                    [--note text] [--force] [--no-sources]

Publish without --from builds and uploads for local use. In CI, build in a
job without secrets, then publish --from dist/board.html in a separate job
with the build artifact and publishing secrets.

Publish uploads each screen's record and source files beside the board
(screens-source.json) and fails if Spec Board doesn't take them. Pass
--no-sources to publish the board without them.

Publish uses SPECBOARD_TOKEN, SPECBOARD_PROJECT and SPECBOARD_URL. Set both
CF_ACCESS_CLIENT_ID and CF_ACCESS_CLIENT_SECRET when the board uses Access.

In GitHub Actions with no SPECBOARD_TOKEN, a job with permissions: id-token: write
publishes --from as a trusted publisher the project's owner registered: it
trades GitHub's OIDC token for a ten-minute upload credential.`;

const buildOptions = { config: { type: 'string' }, out: { type: 'string' }, help: { type: 'boolean', short: 'h' } };
const publishOptions = {
  ...buildOptions, from: { type: 'string' }, project: { type: 'string' }, url: { type: 'string' }, note: { type: 'string' },
  staging: { type: 'boolean' }, force: { type: 'boolean' }, 'no-sources': { type: 'boolean' },
};

try {
  const [command, ...args] = process.argv.slice(2);
  if (command === '--version' || command === '-v') console.log(KIT_VERSION);
  else if (!command || command === '--help' || command === '-h') console.log(usage);
  else {
    if (command !== 'build' && command !== 'publish') throw new Error('Expected build or publish. See --help');
    const { values } = parseArgs({ args, options: command === 'build' ? buildOptions : publishOptions });
    if (values.help) console.log(usage);
    else if (command === 'build') {
      const { buildBoard, readConfig } = await import('./build.mjs');
      const outDir = values.out ?? 'dist';
      const result = await buildBoard({ config: readConfig(values.config ?? 'board.config.json'), outDir });
      console.log(`Built ${result.screens} screens in ${outDir}`);
    } else {
      if (values.staging && values.url !== undefined) throw new Error('Use either --staging or --url');
      if (values.config !== undefined && values.from !== undefined) throw new Error('Use either --config or --from');
      if (process.env.NODE_DEBUG || process.env.NODE_DEBUG_NATIVE) throw new Error('Unset NODE_DEBUG and NODE_DEBUG_NATIVE before publishing');
      const { publish, STAGING_URL } = await import('./publish.mjs');
      await publish({
        url: values.staging ? STAGING_URL : values.url ?? process.env.SPECBOARD_URL,
        project: values.project ?? process.env.SPECBOARD_PROJECT,
        token: process.env.SPECBOARD_TOKEN,
        oidc: { requestUrl: process.env.ACTIONS_ID_TOKEN_REQUEST_URL, requestToken: process.env.ACTIONS_ID_TOKEN_REQUEST_TOKEN },
        accessId: process.env.CF_ACCESS_CLIENT_ID,
        accessSecret: process.env.CF_ACCESS_CLIENT_SECRET,
        configFile: values.config,
        outDir: values.out,
        from: values.from,
        note: values.note,
        force: values.force,
        includeSources: !values['no-sources'],
      });
    }
  }
} catch (error) {
  let message = error.message;
  for (const name of ['SPECBOARD_TOKEN', 'CF_ACCESS_CLIENT_ID', 'CF_ACCESS_CLIENT_SECRET', 'ACTIONS_ID_TOKEN_REQUEST_TOKEN']) {
    const value = process.env[name];
    if (value) message = message.replaceAll(value, '[redacted]');
  }
  console.error(`specboard-kit: ${message}`);
  process.exitCode = 1;
}
