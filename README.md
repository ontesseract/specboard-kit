# Spec Board Kit

Draw your project's screens in TSX and publish a versioned Screens board from
your own repository. The kit bundles the viewer, drawings and styles into
`board.html` and writes a manifest that connects screen callouts to spec requirements.

## Install and build

Use Node.js 22.12 or later. Add the kit to your project and commit the resulting lockfile.

```sh
npm install --save-dev --save-exact @ontesseract/specboard-kit
node ./node_modules/@ontesseract/specboard-kit/cli.mjs build
```

Use the same build command after a pnpm install.

Put a `board.config.json` in the repository root, or pass `--config path/to/config.json`.
Paths in the config are relative to the config file. By default the output is
`dist/board.html` with `manifest.json`, a notes index and `screens-source.json`
beside it. Use `--out` to choose an output directory.

`screens-source.json` holds each drawn screen's record and its source files:
the module that defines the drawing and the local files it imports (not
`node_modules`), with the repo, commit and config path. Publish uploads it
beside the board, so agents on the project can read a screen's source and
record over MCP and discuss it without the repo.

Only files git tracks are included. A file the build imports that git
ignores or doesn't track yet stays on your machine and isn't named. To
include generated files, list them or their folders in `sourceInclude` in the
config, relative to it. Each must be inside the repo. Outside a git checkout,
only the records are kept, and `sourceInclude` is ignored. Files over 256 KB,
and anything past 8 million characters or 4,000 files in all, are listed as
skipped instead. At most 2,000 screens are kept.

Publish sends the sources' sha256 with the board, then the sources. The board
revision takes only those sources, so no one else can put different ones
beside it. Before anything goes up, publish runs the board's own checks on the
sources (`source-limits.mjs`) and stops if they fail. If the board then refuses
them, does not confirm them for that revision, or records a different digest,
publish exits with an error that says the board itself is published. A
malformed `screens-source.json`, or one from another build (board.html names
the sha256 of the sources it was built with), stops the publish before
anything goes up.
Pass `--no-sources` (or `includeSources: false`) to publish without them. Only
a Spec Board too old to take sources (it says nothing of their digest)
publishes the board alone.

```json
{
  "catalog": "./screens/catalog.tsx",
  "designSystems": [],
  "alias": [{ "find": "^@app/(.*)$", "replacement": "./src/$1" }],
  "styles": [],
  "fonts": [],
  "notes": true
}
```

| Field | Meaning |
| --- | --- |
| `catalog` | Required. TS or TSX module exporting `BOARD_APPS`, `BOARD_APP_AREAS` and `BOARD_APP_COLORS`. |
| `designSystems` | Seed design system JSON files. When publishing with a local build, the project's saved record takes precedence over a file with the same ID. |
| `alias` | Optional regular expression substitutions for imports. Replacements starting with a dot are relative to the config file. |
| `styles` | Optional repository CSS files to compile into the shared stylesheet. Use a design system for CSS scoped to its own frames. |
| `fonts` | Optional Google Fonts stylesheet URLs. Inlined font faces can also be defined in design systems. |
| `sourceInclude` | Optional files or folders git doesn't track, such as generated code, whose source may be uploaded with the screens. |
| `notes` | Defaults to `true`. Set to `false` to omit standalone notes and reference pages. |
| `noteCatalogs` | Optional map of app IDs to smaller catalog modules for their notes pages. Include the app and every other app its notes embed. Use this to keep individual notes pages under the 5 MB upload limit. |

## Draw a screen

Save this example as `screens/catalog.tsx`. A callout ID in the drawing matches
an ID in the screen record. The callout can cite a requirement using the
record's spec handle and the requirement ID.

```tsx
import { Callout, T, V } from '@ontesseract/specboard-kit';
import type { AppCatalog } from '@ontesseract/specboard-kit/types';

export const BOARD_APPS: AppCatalog[] = [{
  id: 'example',
  name: 'Example',
  sizes: ['phone'],
  themes: ['light', 'dark'],
  defaultTheme: 'light',
  tokens: {
    light: { '--a-background': '#fff', '--a-foreground': '#18202a' },
    dark: { '--a-background': '#18202a', '--a-foreground': '#fff' },
  },
  routeRoot: 'src',
  areas: [{
    id: 'workspace',
    title: 'Workspace',
    group: 'workspace',
    screens: [{
      id: 'welcome',
      title: 'Welcome',
      status: 'proposed',
      presentation: 'bare',
      states: ['default'],
      specs: [{ id: 'welcome/10', title: 'Welcome', path: 'specs/welcome.md' }],
      callouts: [{ id: 'heading', title: 'Welcome heading', spec: ['welcome/10#B1'] }],
      decisions: [],
      history: [],
      draw: () => <V className="gap-4 p-6"><Callout id="heading"><T>Welcome</T></Callout></V>,
    }],
  }],
}];

export const BOARD_APP_AREAS = {};
export const BOARD_APP_COLORS = {};
```

Use `V` and `T` for layout and text, and `cn` to combine Tailwind classes.
The viewer wraps drawings in `Frame`, which supplies the drawing context,
device size and theme. Use `Callout` to mark a region, `Go` to link to
another screen and `Change` to mark a region for the changes overlay.
`Prose`, `Section`, `Screen`, `Screens` and `Cite` build notes that embed
drawings and link back to specs. Import catalog and drawing types from
`@ontesseract/specboard-kit/types`. The primitives are TypeScript and TSX source compiled by
the kit's builder.

For a shared design system, set `designSystem` on an app and supply a record with
its `id`, `name`, `contract`, `sizes` and `tokens.light` and `tokens.dark`.
Write token names without `--`, for example `background` and `foreground`.
The `shadcn` contract provides semantic Tailwind utilities such as
`bg-background`. The `custom` contract lets the record define its own utilities.
Each system's stylesheet is scoped to frames using that record.

## Publish from CI

Build in a job without secrets, then publish the built artifact in a separate
job. The build runs catalog code and installs your project's dependencies, so it
never gets a publishing credential. Publish only from pushes to the default
branch so reviewed merges update the live board.

### Trusted publishing (no stored token)

GitHub Actions can publish without any Spec Board token stored in GitHub. The
publish job asks GitHub for its short-lived OIDC token, and Spec Board trades it
for a credential that lasts ten minutes and can only upload this project's
board, its manifest and its screen sources. Spec Board never reads your
repository: the sources are the files the build put beside the board.

1. Create a GitHub environment named `specboard-publish`. Under **Selected
   branches and tags**, allow only the protected default branch as a Branch rule.
2. An owner of the Spec Board project registers the publisher: on the project's
   **Settings** (Rules) page, under **Trusted publishers**, press **Add**. Give the
   repository (`owner/name`), the branch (`main`), the environment
   (`specboard-publish`) and the workflow file that defines the publish job
   (`screens.yml`). An agent acting for an owner can call the MCP tool
   `trusted_publisher_add` instead. Spec Board pins the repository's and its
   owner's numeric GitHub ids when you add it, so a repository deleted and
   created again under the same name can't publish. For a private repository,
   give those ids too: `gh api repos/OWNER/NAME --jq '.id, .owner.id'`.
3. Set `SPECBOARD_PROJECT` as a repository variable. Store no secret.

Give only the publish job `id-token: write`. Only a push to the branch
publishes. A publisher can also allow manual runs (`workflow_dispatch`) and
scheduled runs (`schedule`) on that branch: tick them when adding it, or pass
`events` to `trusted_publisher_add`. Pull request runs, `workflow_run`, other
events and tags are always refused, whatever the workflow says. With no
`SPECBOARD_TOKEN` set and GitHub's OIDC variables present, the CLI publishes as
the trusted publisher. It needs `--from`, and sends GitHub's request token only
to GitHub's token service (`https://….actions.githubusercontent.com`). Each
revision's note records the repository, branch, commit, workflow run and actor
that published it.

A trusted publisher uploads the board, manifest and screen sources (only for
the revision it published itself) but no notes pages: the CLI
skips them and says so. Notes pages are project pages that read the project's
specs, so HTML built in CI never becomes one; publish them with a project token
(below). For the same reason, a board revision published from CI gets no spec
text from Spec Board inside the frame. Opening a cited spec from it still works.

Registering a publisher trusts what that repository's runs claim, as a stored
token does: the manifest's claims count as coverage on spec pages and the
readiness wall, labeled **From CI** on the spec page and the wall. The board
upload returns a receipt, and the CLI sends the manifest with it
(`x-board-receipt`); if another revision went live in between, Spec Board
refuses the manifest (409) and you publish again. A kit too old to send it is
refused with 428: use @ontesseract/specboard-kit 0.1.0 or later. When Spec Board answers
the token exchange with 429 (too many from the runner's address or for the
publisher), the CLI waits the Retry-After, with up to a second of jitter, and
tries up to three times, all within a minute of the first try.

This workflow assumes your repository uses `package-lock.json`. Save it as
`.github/workflows/screens.yml`. Match the publisher's exact kit version to
the version in your lockfile.

```yaml
name: Publish Screens

on: push

permissions:
  contents: read

concurrency:
  group: screens-publish-${{ github.ref }}
  cancel-in-progress: false

jobs:
  build:
    if: github.ref_type == 'branch' && github.ref_name == github.event.repository.default_branch
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@11d5960a326750d5838078e36cf38b85af677262 # v4
        with:
          persist-credentials: false
      - uses: actions/setup-node@49933ea5288caeca8642d1e84afbd3f7d6820020 # v4
        with:
          node-version: '24'
      - run: npm ci
      - run: node ./node_modules/@ontesseract/specboard-kit/cli.mjs build
      - uses: actions/upload-artifact@ea165f8d65b6e75b540449e92b4886f43607fa02 # v4.6.2
        with:
          name: screens-board
          path: dist/
          if-no-files-found: error

  publish:
    needs: build
    environment: specboard-publish
    runs-on: ubuntu-latest
    permissions:
      id-token: write
    steps:
      - uses: actions/setup-node@49933ea5288caeca8642d1e84afbd3f7d6820020 # v4
        with:
          node-version: '24'
      - name: Install the pinned publisher
        run: |
          mkdir "$RUNNER_TEMP/screens-publisher"
          cd "$RUNNER_TEMP/screens-publisher"
          npm install --no-save --ignore-scripts @ontesseract/specboard-kit@0.1.0
      - uses: actions/download-artifact@d3f86a106a0bac45b974a628896c90dbdf5c8093 # v4.3.0
        with:
          name: screens-board
          path: ${{ runner.temp }}/screens-publisher/dist
      - run: node ./node_modules/@ontesseract/specboard-kit/cli.mjs publish --from dist/board.html --note "Built from $GITHUB_SHA"
        working-directory: ${{ runner.temp }}/screens-publisher
        env:
          SPECBOARD_PROJECT: ${{ vars.SPECBOARD_PROJECT }}
```

If the exchange is refused, the error says why. A run that matches no
publisher shows the repository ids, branch, event, environment and workflow it
presented, so an owner can compare them with the registered publisher. HTTP 429
means too many exchanges in the last minute; try again shortly.

### With a stored token

The alternative to trusted publishing keeps a long-lived token in GitHub.
Create a GitHub environment named `specboard-publish`. Under **Selected branches
and tags**, allow only the protected default branch as a Branch rule. Store the
project agent token as a `SPECBOARD_TOKEN` secret exclusively in that environment.
If you use Cloudflare Access, store `CF_ACCESS_CLIENT_ID` and
`CF_ACCESS_CLIENT_SECRET` there too.
Use environment secrets because a branch can change its own workflow YAML and
request repository secrets. Set `SPECBOARD_PROJECT` as a repository variable.
Publish only from pushes to the default branch so reviewed merges update the live board.
This GitHub Actions workflow assumes your repository uses `package-lock.json`.
Match the publisher's exact kit version to the version in your lockfile.
The build runs catalog code and installs your project's dependencies on a runner
without publishing secrets. A fresh runner gets those secrets only for the
upload, using the HTML, manifest and notes from the build artifact.

```yaml
name: Publish Screens

on: push

permissions:
  contents: read

concurrency:
  group: screens-publish-${{ github.ref }}
  cancel-in-progress: false

jobs:
  build:
    if: github.ref_type == 'branch' && github.ref_name == github.event.repository.default_branch
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@11d5960a326750d5838078e36cf38b85af677262 # v4
        with:
          persist-credentials: false
      - uses: actions/setup-node@49933ea5288caeca8642d1e84afbd3f7d6820020 # v4
        with:
          node-version: '24'
      - run: npm ci
      - run: node ./node_modules/@ontesseract/specboard-kit/cli.mjs build
      - uses: actions/upload-artifact@ea165f8d65b6e75b540449e92b4886f43607fa02 # v4.6.2
        with:
          name: screens-board
          path: dist/
          if-no-files-found: error

  publish:
    needs: build
    environment: specboard-publish
    runs-on: ubuntu-latest
    permissions: {}
    steps:
      - uses: actions/setup-node@49933ea5288caeca8642d1e84afbd3f7d6820020 # v4
        with:
          node-version: '24'
      - name: Install the pinned publisher
        run: |
          mkdir "$RUNNER_TEMP/screens-publisher"
          cd "$RUNNER_TEMP/screens-publisher"
          npm install --no-save --ignore-scripts @ontesseract/specboard-kit@0.1.0
      - uses: actions/download-artifact@d3f86a106a0bac45b974a628896c90dbdf5c8093 # v4.3.0
        with:
          name: screens-board
          path: ${{ runner.temp }}/screens-publisher/dist
      - run: node ./node_modules/@ontesseract/specboard-kit/cli.mjs publish --from dist/board.html --note "Built from $GITHUB_SHA"
        working-directory: ${{ runner.temp }}/screens-publisher
        env:
          SPECBOARD_PROJECT: ${{ vars.SPECBOARD_PROJECT }}
          SPECBOARD_TOKEN: ${{ secrets.SPECBOARD_TOKEN }}
          CF_ACCESS_CLIENT_ID: ${{ secrets.CF_ACCESS_CLIENT_ID }}
          CF_ACCESS_CLIENT_SECRET: ${{ secrets.CF_ACCESS_CLIENT_SECRET }}
```

The CLI defaults to the [public Spec Board](https://specboard.ontesseract.com).
Use `--staging` for [staging](https://specboard.staging.ontesseract.com) or set
`SPECBOARD_URL` or `--url` to the board's HTTPS origin.

For a local build and upload, run `node ./node_modules/@ontesseract/specboard-kit/cli.mjs publish`.
The CLI reads the current board revision before building locally or uploading
an artifact. A trusted publisher gets it from the token exchange. A competing publish returns HTTP 409 with the live revision.
Build and publish again from the intended source commit. With `--from`, the
CLI reads the HTML and looks beside it for the manifest, notes and screen sources. Reserve
`--force` for intentional overwrites that skip the revision check. Builds
include their kit version in the HTML, and the CLI sends it when it uploads.

## Drawing sandbox

Spec Board serves the board in an iframe with an opaque origin. Drawings
can run inline scripts and use bundled assets. They cannot read the parent
page or its storage, make network requests, open popups, or navigate the top
window. The browser may load Google Fonts stylesheets and font files.
The shell posts the project's specs to the iframe at runtime, so callouts
can quote requirements without putting spec text into the bundle.

During a build, the publisher runs catalog modules in Node to collect screen
records. Only build catalog code and dependencies you trust.

## Releasing

- In both GitHub repositories, use active tag rulesets for `refs/tags/kit-v*`.
  Restrict creation to release maintainers in the source repository and the
  mirror deploy key in `ontesseract/specboard-kit`. Make the mirror key the
  public repository's sole write-enabled deploy key because the bypass applies
  to all its deploy keys. Use a separate ruleset with no bypass actors to block
  updates and deletions. [GitHub tag rulesets](https://docs.github.com/en/rest/repos/rules#create-a-repository-ruleset)
- Protect `kit-release` in both repositories by allowing only matching `kit-v*`
  tags and requiring a release reviewer where supported. Store
  `KIT_MIRROR_DEPLOY_KEY` only in the source `kit-release` environment and any
  fallback `NPM_TOKEN` only in the public `kit-release` environment.
  [GitHub environment protection](https://docs.github.com/en/actions/reference/workflows-and-actions/deployments-and-environments)
- For `@ontesseract/specboard-kit` on npm, authorize `ontesseract/specboard-kit` and
  `kit-release.yml` as the trusted publisher, require the `kit-release`
  environment, and allow direct `npm publish`. [npm trusted publishing](https://docs.npmjs.com/trusted-publishers/)
- npm only offers trusted publishing for a package that already exists, so the
  first release (`kit-v0.1.0`) publishes with `NPM_TOKEN`: a granular npm token
  with read and write on the `@ontesseract` scope and a short expiry, stored in
  the public repository's `kit-release` environment. After it publishes, add
  the trusted publisher above, set the package to require it and disallow
  tokens, and delete both the secret and the token.

Review `release-files.txt` when adding or removing files from the kit. The
mirror contains exactly those paths.
