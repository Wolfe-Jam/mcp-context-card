# Changelog

All notable changes to this project. Adheres to [Semantic Versioning](https://semver.org).

## 1.10.4 — 2026-12-15

- **goose loads the card after a slow start** ([#119](https://github.com/Wolfe-Jam/mcp-context-card/issues/119)). goose releases on rmcp before 3.12 close the connection when they read the `server/discover` reply after their ~10 s window ([aaif-goose/goose#13432](https://github.com/aaif-goose/goose/issues/13432)): "process quit before initialization". Over stdio the server now never answers a `server/discover` from goose Desktop or the goose CLI (`goose-app`, `goose-cli`, `goose-desktop`), so goose falls back to `initialize`, which has no deadline. In goose the card appears about 10 s after a chat starts, every time. goose run inside another editor, and every other client, is answered as before.
- **Dependencies:** `hono` 4.13.23.

## 1.10.3 — 2026-12-02

- **An argument the server or `card` doesn't read is no longer silent.** 1.10.2 ignored it without a word: a typo such as `--no-such-flag` or `cards` started the stdio server as if nothing were wrong. It now prints a warning on stderr that names it and, where the shape is known, the fix (a project path: set `MCP_CONTEXT_CARD_ROOT`; `--port 8080`: set `PORT=8080`; a variable typed after the command: put it before; `card` after a flag: put it first), then the run carries on as 1.10.2 did. This holds next to `--help` and `--version` too, and for a repeated `--theme` or `--accent` (one counts, as in 1.10.2: the first space form, else the first `=` form). Warnings go to stderr only, so the stdio wire stays clean. **From 2.0 these become errors**; each warning says so, and so does `--help`.
- **`card`'s value flags:** `--theme=dark` and `--accent=#hex` now work as well as the space form (if both are given, the space form wins, as in 1.10.2). `--theme` takes `light`, `dark` or `auto` in any case: `--theme Dark` was an auto card on 1.10.2 and is a dark card now. Another value, or none, warns and uses `auto`. An `--accent` that isn't a `#hex` colour warns and keeps the card's own; a missing one says to quote it (`--accent '#0066cc'`: an unquoted `#` starts a comment in bash), and the help shows it quoted.

## 1.10.2 — 2026-11-27

**Behaviour change:** a deploy reached by a public name lists it in `MCP_CONTEXT_CARD_ALLOWED_HOSTS`. Without that (and whenever a proxy sends an unlisted `X-Forwarded-Host`, even to a local bind), the served card has no `remotes` and the served catalog names no host from the request: relative URLs, as in the static file. Any client can send `Host` and `X-Forwarded-*`. The server says so at startup. A listed name also turns the Host check on: requests by another name or a bare IP (a health check, say) get 403, so list every name the server is reached by.

- **Only a vouched host is used.** Loopback or listed hosts give the origin and, with no `.fafa` domain, the publisher. `X-Forwarded-Host` counts only for a listed name (its port dropped); `X-Forwarded-Proto` (`http`/`https`, last value) only for a vouched host. The origin is rebuilt from the parsed host.
- **`host.identifier` is the operator:** the publisher's domain, or left out (it named this repository).
- **Only files that exist are listed:** no AGENTS.md, `.fafa` or `project.fafm`, no entry. IP-literal hosts give plain ids; `buildCatalog()` drops a trailing dot from an origin it is given.
- **Forwarded headers take their last value** (the nearest proxy's); on an exposed bind only listed names are vouched (a client can send `Host: localhost`); discovery responses carry `Vary: Host, X-Forwarded-Host, X-Forwarded-Proto`. A proxy must pass `Host` through or set `X-Forwarded-Host`; the startup line says so, and warns about an allowlist entry with a port.
- **A public name is published without a port**; only a loopback name keeps one. The Docker example now sets `MCP_CONTEXT_CARD_ALLOWED_HOSTS=localhost`.
- **Relative URLs resolve.** Relative to the catalog itself (`../AGENTS.md`, `./fafa`, or `../agent.fafa` when that is the identity file), so they work served at `/.well-known/ai-catalog.json` and in a repo browser; `./AGENTS.md` pointed inside `.well-known/`.
- **Names in ids:** colons and whitespace in `agent.name` become `-`; former ids keep the raw name.
- Docs: "three sibling entries", the 1.x route and the stated pre-v0.9 id format corrected; the README says HTTP serves `MCP_CONTEXT_CARD_ROOT` (unset: this package's own files), not the start directory.

## 1.10.1 — 2026-11-25

Wording only; the generated catalog is the same as 1.10.0's (apart from the version).

- **Claims about AI Catalog v0.9 match its text.** A one-segment id "can't be read the wrong way round" (v0.9 reads it as a name with no kind); it doesn't "read the same" in v0.9 and the drafts before it, whose stated format was `urn:air:{publisher}:{namespace}:{name}`. MECHANISMS.md: Trust Manifests are optional; under the `did:web` Publisher Profile the signer is exactly `did:web:` plus the id's publisher domain. README, CHANGELOG 1.10.0 and `catalog-gen.ts` follow.

## 1.10.0 — 2026-11-25

Follows AI Catalog v0.9.0 (2026-11-22, the v1.0 release candidate). **Generated catalog ids change.**

- **Catalog ids are now `urn:air:{domain}:{name}-{kind}`** (`urn:air:example.com:weather-context`), not `urn:air:{domain}:{kind}:{name}`. v0.9 reads `urn:air:{publisher}:{name}[:{kind}]`, so the old ids read the other way round there (name `context`, kind `weather`); one segment after the domain can't be read the wrong way round: v0.9 reads it as a name with no kind. The static file without a domain keeps its plain `{name}:{kind}` ids.
- **New `MCP_CONTEXT_CARD_FORMER_IDS=1`:** each entry records its earlier id under `<reverse-DNS domain>.former-identifiers`, for servers that published a catalog before this release. Off by default, so new catalogs carry no former ids. Only a domain name gets the record, never `localhost` or an IP host.
- **The Server Card lists released MCP versions only:** `2024-10-07`, a pre-release draft the SDK still accepts, is no longer in `supportedProtocolVersions`. The server still negotiates it.
- **`specVersion` is `"0.9"`**, and the conformance check's identifier rule follows v0.9's `urn:air:{publisher-domain}:{name}[:{kind}]`.
- This repo's own `.fafa` id is `urn:air:faf.one:mcp-context-card-agent`. The catalog reads only the domain from `agent.id`, so either form works in yours.

## 1.9.6

- **`author_agents_md` uses `agents-md-facts` 0.2.0.** The facts block now
  also says what `npm publish` runs first (or that nothing does), shows the CI
  steps that run the repo's own scripts and toolchain commands, lists Python
  entry points from `pyproject.toml` and the `ruff`, `mypy` and `black`
  checks it configures, and says when a repo has no GitHub Actions
  workflows. Everything the block said before is still there.

## 1.9.5

From a new-user run: goose with the README's own config, on two real repos.

- **The config key is `contextcard`.** goose's own keys have no hyphens, and it
  makes `contextcard` from the name "context card". The README, docs and
  examples use it; the Claude Code command is `/contextcard:show`. Your
  existing key keeps working: the name is yours to choose.
- **goose's first start.** goose can stop waiting while `npx` downloads the
  package ("process quit before initialization"). The README says what to do:
  restart once it has downloaded, or install it once and run
  `mcp-context-card`.
- **The mini card's monogram shows on a card with no colour.** With no accent
  the circle is drawn in ink, near-white in a dark host, and the white letter
  disappeared. The letter now takes the card's ground colour.
- **After a drawn card, the model is asked to add nothing or one line.** The
  reply used to list the fallbacks, and models repeated them to the user.
- **The Markdown card shows the version once,** in the title.

## 1.9.4

- **Say "show context card".** One prompt, `show`, asks the model to show the
  card; clients that list MCP prompts offer it as a command (Claude Code:
  `/context-card:show`). The model picks the surface: drawn in the chat by
  MCP Apps hosts, Markdown elsewhere. Naming one changes it: *as markdown*,
  *in the browser*.
- **Seeing the card no longer writes a file.** The instructions sent a client
  without MCP Apps to `save_context_card`, which writes `context-card.html`.
  They now send it to `render_context_card`, which has returned the Markdown
  card there since 1.9.0; `save_context_card` is for when the user asks for
  the browser or a file. The instructions also ask for nothing or one line
  after a drawn card, so the model doesn't repeat it.
- **The instructions changed for the first time since 1.8.0**, after a goose
  desktop 1.57 load check: 1.52 had stopped loading a build whose
  instructions changed; 1.57 loads one. A test pins the new text.

## 1.9.3

From outside reviews of #91 and #94 (goose and claude):

- **A malformed root never fails a call.** On 2026-07-28 the client's roots
  arrive unvalidated; a non-string or missing `uri`, or a `null` entry, made
  `list_context_sources` (and every tool that resolves the project) fail.
  Every entry is now checked by one function, `rootPath`, on both eras.
- **`..` is refused in both forms.** It was only refused in a bare path;
  `file:///a/../b` and `%2e%2e` slipped through as the URL parser had already
  resolved them.
- **UNC and device paths are refused** (`\\host\share`, `//host/share`,
  `\\?\…`, a `file://` URI with a host on Windows) before anything touches
  the filesystem, so a root can't make Windows contact another machine.
- **Smaller:** at most 64 roots are looked at; `FILE://` is read like
  `file://`; a trailing slash is dropped; `format` and `detail` are read
  case- and space-insensitively (`" Markdown "`, `"FULL"`).
- **Tests that fail without each guard**, a pure `rootPath` table that runs on
  the Windows CI leg too, the 2026-07-28 path with malformed entries, and
  `format` over HTTP. The roots schema is typed, so the cast is gone.

## 1.9.2

- **The Cursor editor's project is found.** Cursor answers `roots/list` with
  a bare path (`/Users/me/project`) where the spec says `file://`. The MCP
  SDK's schema rejected that reply, so the server fell back to its own
  package folder. It now reads `roots/list` with its own check: a `file://`
  URI or an absolute path to an existing folder is the project; another
  scheme, a relative path, a `..` segment or a `file://` URI with a host is
  skipped, never fatal.
- **README:** the line-by-line check against 1.9.1 (#93): the instructions
  sentence, the tools table (`format: "markdown"`, section levels, the browser
  opens only locally), and `src/browser/card-app.ts` in the layout.

## 1.9.1

- **The card as Markdown in any chat.** `render_context_card` takes
  `format: "markdown"` (default `auto`) and returns the text card even where
  the host draws the card, and the line the model gets in an MCP Apps host
  names it. Before, a user who asked goose for the card as text got it
  stitched together from three other tools, without the remembered facts.
- **`list_agents_md_sections` says level 1 is the file's title**, which the
  card doesn't count, so its list can be one longer than the card's.

## 1.9.0

One command, three surfaces: `render_context_card` gives the mini card in an MCP Apps host and the card as Markdown everywhere else. HTML goes only to a browser.

- **`render_context_card` never returns HTML.** A client without MCP Apps
  (a terminal) gets the card as Markdown: identity, `AGENTS.md` sections,
  memory, discovery (`detail: "full"` for every fact whole). That's the text
  `save_context_card` already returned, now without writing a file or opening
  a browser. Before, it got the whole HTML page (about 30 KB, 7,400 tokens)
  that no terminal can show. An MCP Apps client is unchanged apart from the
  line the model gets. The style arguments (`theme`, `accent`, `layout`,
  `expanded`) stay on `save_context_card`; `render_context_card` ignores them.
- **One section count.** The line the model gets, the mini card, the text
  card and the HTML card share one filter (`bodySections`): level-1 headings,
  such as the `# AGENTS.md` title, are not sections (the line said 10 where
  the card said 9). `list_agents_md_sections` still lists every heading,
  title included.
- **The line says the card is drawn in the chat**, and to call
  `save_context_card` if the user can't see it. With no AGENTS.md it says
  "no AGENTS.md yet", not "0 sections". It names the project the way the
  card does (the business card's display name first).
- **A 2025 MCP Apps client over HTTP gets the Markdown card**, not the line:
  the stateless transport doesn't carry its `initialize` capabilities to the
  tool call. The host still draws the card. Over stdio it gets the line.
- **The server instructions are 1.8.0's, unchanged.** They still steer a
  client without MCP Apps to `save_context_card` rather than the new Markdown
  reply; they change once a changed version passes a goose desktop load
  check (a build that changed them didn't load in goose desktop 1.52; the
  cause isn't found yet). A test pins the text.

Breaking for tool callers that read HTML from `render_context_card`: it
returns a line or Markdown now, and its `inputSchema` has only `detail`
(`theme`, `accent`, `layout`, `expanded` are ignored, no error). For the HTML
use `save_context_card` (a file), `GET /card` (HTTP) or
`mcp-context-card card` (CLI); all three are unchanged.

## 1.8.0

Speaks MCP 2026-07-28 as well as 2025, on the MCP SDK v2, and the card fits a chat panel. Library users: see the breaking note at the end.

- **The card tells the host how big it is.** Hosts that support MCP Apps
  read `ui://mcp-context-card/card.html`. That resource is the card plus
  the start-up exchange (`ui/initialize`, then
  `ui/notifications/initialized`) and `ui/notifications/size-changed`
  when the document's size changes. The helper is
  `@modelcontextprotocol/ext-apps` `App` with `autoResize: true`, bundled
  at build time (`scripts/bundle-card-app.mjs`) into that resource only, so
  the sandbox still has no CDN and no external request. The tool text for a
  client without MCP Apps, `save_context_card`, `GET /card`, and the CLI
  are the plain card, without that script. `card:check` fails if a plain
  card exceeds 64 KB. The card still works with the script off.
  `card --stdout` exits 0 when the reader closes the pipe early, and exits
  1 with a message on any other failed write.
- **You choose whether the host's card carries the helper.**
  `MCP_CONTEXT_CARD_APP=helper` (the default) or `plain`. `plain` makes the
  `ui://` card the plain card (~30 KB, no MCP Apps messages) for hosts where
  the ~700 KB helper isn't worth it. Only that resource changes.
  `list_context_sources` reports the active value. Any case is read; an
  unknown value warns once on stderr and uses `helper`.
- **An inline view for chat panels.** Inside an MCP Apps host, display mode
  `inline` or `pip` (`McpUiHostContext.displayMode`) shows a mini card:
  monogram, name, kind · version, one line, and a counts strip (sections ·
  facts · identity). One action, "Open full card", calls
  `requestDisplayMode({ mode: "fullscreen" })` when `availableDisplayModes`
  includes `fullscreen`. The full card shows when the host is fullscreen, or
  when there is no host. A host that stays smaller points to
  `save_context_card`, which writes the full card to `context-card.html`.
  The card declares the display modes it supports (inline, pip,
  fullscreen) when it starts, as the MCP Apps spec requires. The mini card
  is part of the `ui://` resource only, hidden until the host says the
  panel is inline. The plain card does not include it, and the script off
  still shows the full card.
- **Both protocol eras, both transports.** A client that opens with
  `server/discover` (Claude Code, goose) connects on 2026-07-28; a client
  that opens with `initialize` gets 2025, unchanged. The Server Card lists
  2026-07-28 first. See [docs/TRANSPORT.md](docs/TRANSPORT.md#protocol-eras).
- **Roots on 2026-07-28** are asked in-band (`input_required`), once per
  connection, since that revision has no server-to-client requests and no
  `roots/list_changed`. Roots sent with a later call replace the first. A
  client that declares `roots` but can't answer now fails the tool call on
  2026-07-28; on 2025 it still falls back to the start directory.
- **Breaking for library users** (the `mcp-context-card/server` export): it
  is built on `@modelcontextprotocol/server` 2.x instead of
  `@modelcontextprotocol/sdk` 1.x. `createServer()` returns a v2 `Server`, so
  `setRequestHandler(SomeRequestSchema, …)` now throws; register by method
  string (`setRequestHandler("prompts/list", …)`). The types come from
  `@modelcontextprotocol/server`, and `zod` 4 comes with it. See the SDK's
  [upgrade guide](https://github.com/modelcontextprotocol/typescript-sdk/blob/main/docs/migration/upgrade-to-v2.md).
  New: `serveStdioServer()` serves stdio on both eras; `serve(transport)` is
  kept and serves 2025. The CLI and the MCP surface are unchanged.

## 1.7.1

The business card printer is now its own package.

- [agent-business-card](https://www.npmjs.com/package/agent-business-card)
  renders the business card and prints it to screen. It is a new
  dependency. Printing a business card no longer needs an MCP server: the
  renderer has no dependencies and runs in the browser, so any page or tool
  can print the same business card from its own facts (an A2A Agent Card,
  an MCP Server Card, a `.fafa`). mcp-context-card is one reader that
  supplies them.
- Same code, moved unchanged. The business cards are byte-identical to
  1.7.0.
- `renderBusinessCard`, `cardInitials`, `safeAccent` and the `BusinessCard`
  types are still exported from `render-card`, so nothing changes for
  callers.

## 1.7.0

A card's colour is the owner's.

- **No colour declared = ink.** A card is drawn in its own ink, black on a
  light card and white on a dark one, unless a colour is declared. Nothing
  is guessed. The monogram's letter takes the card colour, so it stays
  readable. Before, every card defaulted to the AAIF orange.
- **The owner declares it in the `.fafa`:** `metadata.cards.accent: "#0066cc"`.
  A colour passed in (`--accent`, `?accent`, the tools' `accent`) still
  wins.
- A bad value, passed or declared, is dropped and the card falls back to
  ink. `safeAccent` now returns `undefined` for anything that isn't a hex
  (it used to return the AAIF orange).
- This project's own `.fafa` declares the AAIF orange, so its card looks
  the same.
- Docs: Node 22 or newer (README and AGENTS.md said 20; `engines` has
  required `>=22`).

## 1.6.1

The logo is the first letter.

- The card's monogram is now the first letter of the name, with a second
  letter only when it's obvious ("GH" for GitHub, "TS" for TypeScript, or
  the two capitals of a CamelCase name). Generic words such as "mcp",
  "server" or "agent" are skipped, so mcp-context-card's logo is **C**,
  not MC.

## 1.6.0

The card is a business card.

`npx mcp-context-card card` used to open a technical page. It now opens a
**business card**: what you'd hand someone on the front, and the full detail
one flip away.

- **Front:** a monogram logo (the first letters of the name: **MC**), the
  name, a title, and a one-liner.
  - The **title** says what it is and its version ("MCP server · v1.6.0",
    "A2A agent · v0.3.0"), from where the project's `.fafa` says it runs
    (`endpoints`, or `metadata.cards.packages`). With nothing declared, it
    claims nothing.
  - The **one-liner** is the start of the description, stopping at its first
    natural pause rather than mid-phrase.
  - Domain, publisher, status and licence sit along the bottom.
- **Back:** tabs for About (the identity in full), Skills (when the `.fafa`
  lists capabilities), Context (AGENTS.md), Memory and Discovery. Long content
  scrolls inside the card, including by mouse wheel or trackpad on macOS.
- **Controls:** the same two on both faces. **(i)** top-right explains
  Business Cards for Agents; the outline flip button bottom-right (↻ on the
  front, ↺ on the back) has an instant tooltip.
- **Views:** ▭ ▯ switches landscape or portrait (`--portrait`,
  `?layout=portrait`, `layout` on the tools). ◐ switches the **card** between
  light and dark. `--theme` / `?theme=` set the card's starting colour, and
  the page around it follows your OS on its own.
- **Works with scripts off:** flip, tabs and both toggles are CSS. The one
  small script adds Expand all, `#section` links on the back, and printing.
  `--expanded` and print lay both faces out flat.
- **The `.fafa` reader** now reads `endpoints`, `capabilities` and
  `metadata.cards.packages`, as `faf card init` writes them. This repo's own
  `.fafa` declares its npm package.
- **Read and render are separate:** `readCard` turns a project's files into a
  neutral business card; `renderBusinessCard` draws any card, so a person's
  card or an A2A Agent Card needs no renderer change.
- The saved file is still `context-card.html`: underneath, it's the project's
  context.

No tool or protocol change. 209 tests, all green.

## 1.5.0

MCP Server Cards (SEP-2127, Final) and the AI Catalog (specVersion 1.0), and HTTP that is local by default.

**Breaking for exposed deploys:** HTTP mode now binds `127.0.0.1`. A container or
hosted deploy must set `HOST=0.0.0.0` (`examples/Dockerfile` does). Local use is
unchanged.

- **Server Card (SEP-2127, Final).** Served at `GET /mcp/server-card`
  (`<streamable-http-url>/server-card`). The 1.x `/.well-known/mcp/server-card`
  still answers with the same card. The card validates against the official v1
  schema: `$schema`, a reverse-DNS `name` (`io.github.Wolfe-Jam/mcp-context-card`,
  as in `server.json`), `title`, `description`, `websiteUrl`, `repository`, and a
  `streamable-http` remote when served over HTTP. `serverInfo` reports the same
  name, title and version.
- **Discovery hosting.** The card, catalog and `.well-known/fafa` carry the
  spec's CORS (`Access-Control-Allow-Origin: *`, GET, `Content-Type` and
  `If-None-Match` allowed, `ETag` exposed), `Cache-Control: public,
  max-age=3600`, and an `ETag` answered with `304 Not Modified`.
- **AI Catalog (specVersion 1.0).** The Server Card is the first entry. Entries use `type`,
  custom data sits in `extensions`, and identifiers are
  `urn:air:{domain}:{namespace}:{name}` with the domain taken from the project's
  own `.fafa` (none is ever invented). `/AGENTS.md` is served, so every catalog
  link resolves with its declared type.
- **Memory stays private over HTTP.** `project.fafm` is session data, so it is
  not served or listed in the AI Catalog, and an exposed `/card` shows only how
  many facts there are, unless `MCP_CONTEXT_CARD_PUBLISH_MEMORY=1`. Local
  surfaces (the CLI card, the MCP App, the tools, a local `/card`) are unchanged.
- **Local by default (MCP transports spec).** A foreign browser `Origin` gets
  403 with a JSON-RPC error. A local server serves loopback `Host` names only,
  so a DNS name rebound to this machine is refused. The server binds
  `127.0.0.1` unless `HOST` is set. `MCP_CONTEXT_CARD_ALLOWED_HOSTS` and
  `MCP_CONTEXT_CARD_ALLOWED_ORIGINS` admit a reverse proxy or a web app. The
  startup line says whether the server is local or exposed, and now prints
  once the socket is listening.
- **WJTTC suite (`npm run wjttc`).** Seven tiers: Protocol, Server Card,
  Hosting, AI Catalog, Security, stdio/HTTP Parity, Ship. Tiers 2 to 4 and the
  transport checks run `src/conformance/discovery.ts`, a self-contained checker
  for any server URL that reports each requirement as MUST or SHOULD, worded
  as the specs word it.
- Dependencies: `@modelcontextprotocol/sdk` 1.32.1 (GHSA-6qxp-vccf-f47h) and
  `hono` 4.13.13. `npm audit` reports 0 vulnerabilities.

No tool change. 200 tests, all green.

## 1.4.0

The card reads the `.fafa` that `faf card init` writes, and shows the agent's ID.

- **Identity reads `agent.fafa`.** `faf card init` writes the agent's `.fafa`
  to `./agent.fafa`; the card, `whoami`, the AI Catalog and the served
  `/.well-known/fafa` now read it, and fall back to `.well-known/fafa` as
  before. With both, `agent.fafa` wins.
- The README's identity line names the `.fafa`, not "its own Server Card"
  (the MCP Server Card is the `_meta` block).
- **The agent ID shows.** `agent.id` (the `urn:air:…` that `faf card init`
  writes) is read and shown in the card's Discovery section, the Markdown
  card and `whoami`. No `id`, no line.

No API change. 140 tests, all green.

## 1.3.1

The registry listing catches up with 1.3.0.

- **`MCP_CONTEXT_CARD_ROOT` is described as it works now.** The listing
  still said that, unset, the server reads its own bundled copies. Since
  1.3.0 it follows the host's MCP roots, then the start directory if it has
  an `AGENTS.md`. Hosts that install from `server.json` show this text when
  you add the server.
- **A display name and a website.** `title` is "MCP Context Card" (it was
  the package name), and `websiteUrl` points at the README.
- **`project.faf` scores 100% on the always-33 scorer** (it was 56% on
  faf-cli 8): the enterprise slots a single npm package doesn't use are
  marked `slotignored`, `package_manager` is `npm`, and the build, test, dev
  and start commands are listed. CI checks it with faf-cli 8.1.0 (it was
  pinned to 7.10.1, which counted only 21 slots).

No code change.

## 1.3.0

Your project, with nothing to configure.

- **Finds your project from the host.** With no `MCP_CONTEXT_CARD_ROOT`, a
  local (stdio) server asks the host which project you're in, through MCP
  roots (goose sends its session's working directory), and follows it when
  it changes. It falls back to the directory it was started in if that has
  an `AGENTS.md`, then to its own folder, as before. An explicit
  `MCP_CONTEXT_CARD_ROOT` always wins; HTTP is unchanged.
- **`list_context_sources`** reports `project: { path, from }`: which
  project the server is reading, and how it found it.
- **`save_context_card`** opens its reply with what it did, as a plain fact:
  `New file:` (with one line on what the file is) or `Updated:`, and the
  path.
- **An empty project gets next steps, not dead ends,** on both the HTML and
  the text card: no `AGENTS.md` yet → ask your agent to draft one
  (`author_agents_md`, from the repo's real build and test commands); no
  facts yet → ask it to remember something. The placeholder "MCP context
  card" pill is gone.
- **A project with no identity file** (no `.well-known/fafa`, no
  `package.json`) is named after its folder on the card, not after this
  server.

- **HTML comments in `AGENTS.md` are hidden** on the card, as GitHub hides
  them. `agents-md-facts` marks its managed block with comments, and the
  card showed them as text. Comments inside code stay, as content.

No API change. 134 tests, all green.

## 1.2.0

The card reaches people in any host: inline where the host supports MCP
Apps, and as text in the chat plus the full card in the browser everywhere
else.

- **MCP App.** `render_context_card` links a `ui://mcp-context-card/card.html`
  resource (`text/html;profile=mcp-app`). Hosts that support MCP Apps render
  the card inline, and the model gets a one-line summary instead of the
  whole HTML page. Hosts without MCP Apps get the full HTML, as before.
- **New tool: `save_context_card`.** Writes the card to `context-card.html`
  in the project and replies with:
  - the card as Markdown: identity, `AGENTS.md` section headings, memory,
    discovery. About 1.2k characters for this repo, instead of about 17k of
    HTML;
  - a link to the full card, plus its `file://` address in a code block,
    which hosts give a copy button (many won't follow a `file://` link).

  When the server runs locally (stdio), it also opens the saved card in the
  browser; `open: false` skips that, and over HTTP it never opens anything.
  Same `theme`, `accent` and `expanded` inputs as `render_context_card`.
  Marked `destructiveHint: true`, because it replaces an earlier
  `context-card.html`.
- **A tl;dr by default.** The Markdown shows five facts, each cut to its
  first sentence exactly as stored (or a word-boundary cut marked … when
  that sentence is long), and counts the rest. It stays under about 3k
  characters however much a project remembers. `detail: "full"` lists
  every fact whole. The saved file always has everything.
- **Server instructions.** Sent at initialize: when the host can't display
  the card, save it and show the user the Markdown card and its link,
  not paste HTML into the chat.
- **`list_context_sources`** now lists the card resource under
  `surfaces.mcp`.

Ten tools now. The nine existing tools keep their names, inputs and
behaviour. 117 tests, all green.

## 1.1.1

Every tool now says what it is and what it does to your project.

Each of the nine tools carries a human-readable `title` and MCP tool
annotations, so a host can label it properly and decide whether to ask
before running it:

- **Read-only (7):** `read_agents_md`, `list_agents_md_sections`,
  `author_agents_md` (returns a draft, writes nothing), `recall`, `whoami`,
  `list_context_sources`, `render_context_card`.
- **Writes the memory file (2):** `remember` and `forget` are marked
  `destructiveHint: true`. `remember` replaces a fact when an id is reused;
  `forget` removes one.
- All nine are `idempotentHint: true` (repeating a call changes nothing more)
  and `openWorldHint: false` (they only touch the local project).

A new test checks every tool's title and hints against what it actually does,
so a tool added later can't ship without them. 106 tests, all green on
Linux, macOS, and Windows.

No API change to the nine tools: same names, same inputs, same behaviour.

## 1.1.0

The card scans in one screen — AGENTS.md sections collapse by default.

Every AGENTS.md section is now its own `<details>`, closed on load: the card
opens as identity → the section list → memory count → discovery, one screen,
scannable. Click a section to read it; the section index stays sticky at the
top so it's always one click away, not a scroll back up.

- **Expand all / Collapse all** — a control in the sticky nav, from one
  ~16-line inline script (no external resources; the card is still one
  self-contained file). It's a progressive enhancement: the button ships
  `hidden` and the script reveals it, so with JavaScript off every section
  still opens and closes on its own.
- **`--expanded` / `?expand=all` / `expanded: true`** — the full-page render,
  for a screenshot or a PR. Available on the CLI (`npx mcp-context-card card
  --expanded`), the HTTP transport (`GET /card?expand=all`), and the
  `render_context_card` tool. This path renders `<details open>` server-side —
  no script involved.
- **A section index link opens its section** — `#section` in the URL, or a
  click in the nav.
- **Print / save-as-PDF** opens every section first, then restores.

No API change to the nine tools. `render_context_card` gains an optional
`expanded` boolean; everything else is unchanged.

## 1.0.1

`npx mcp-context-card` now runs — it silently no-op'd when launched through
`npx` or a global install. Plus: `card` opens your context in a browser at a
terminal, and Node 20 is supported.

Once `npx` works, `npx mcp-context-card card` from a project directory is the
fastest way to see what an agent actually gets: at a terminal it writes
`context-card.html` and opens it in your browser — no MCP host, no redirect.
Piped or redirected output is unchanged (`> card.html`, scripts, CI);
`--stdout` forces raw HTML from a terminal too.

- **Node 20 supported.** `engines` was `>=22` with nothing in the code that
  needed it — it runs identically on Node 20 (verified against the published
  package). No more `npm warn EBADENGINE` on the current LTS. CI now runs the
  full suite on Node 20, 22, and 24 across all three OSes.
- **`card` at a terminal.** A bare `npx mcp-context-card card` used to dump
  raw HTML at the prompt — noise for anyone who just wanted to look. Now it
  writes a file and opens it; the pipe/redirect path is untouched.
- **`npx` / global-install entry fixed.** The bin's "am I the entry point?"
  guard compared `import.meta.url` (always resolved) against an unresolved
  `process.argv[1]` — so when `npx`, a global install, or `./node_modules/.bin`
  routed through the bin **symlink**, the check failed and the CLI **silently
  did nothing** (exit 0, no output). `process.argv[1]` is now realpath'd first.
  Direct `node dist/bin.js` was never affected, which is why CI and the client
  conformance passes (which spawn `node <path>`) stayed green. CI now also
  exercises the packaged `npx` entry.

No API change. Nine tools, three concerns, two transports, two discovery
mechanisms — all as 1.0.0.

## 1.0.0

Stable surface. No functional change from 0.6.2 — this release declares
the API settled and is the reference point everything downstream pins to.

The shape that's now stable: **nine tools** (`read_agents_md`,
`list_agents_md_sections`, `author_agents_md`, `remember`, `recall`,
`forget`, `whoami`, `list_context_sources`, `render_context_card`),
**three concerns** (context / memory / identity), **two discovery
mechanisms** (the Server Card `_meta` block, a self-published
`ai-catalog.json`), **two transports** (stdio, stateless Streamable HTTP).

Verified against three independent clients before the cut:

- **Cursor** (3.18.25 / Grok 4.6) — the full behavioural matrix, **10/10**.
- **Claude Code protocol pass** — the 10-item matrix run through the
  MCP SDK `Client` + `StdioClientTransport` (the client stack Claude
  Code uses), over stdio. **`CLAUDE CODE PROTOCOL PASS: 10/10`** —
  every check, and `resources/templates/list` issued directly on the
  wire (`[]`, not `-32601`).
- **`@modelcontextprotocol/inspector`** (2.5.0, the canonical
  conformance tool) — every method answers correctly; `tools/list
  --strict` reports zero schema-portability problems across all nine.

- `docs/WIRING.md` gains one host-gotcha note: `@modelcontextprotocol/inspector`
  2.x reports `prompts/list` as `{ "prompts": [] }` — the server declares
  only `tools` + `resources` and returns `-32601` for `prompts/list` on
  the wire; the current Inspector CLI masks that as an empty list.

## 0.6.2

Tool-description quality and anti-drift. Nothing here changes what the
server does — it makes the tool surface read better to a fresh client
(and to Glama's automated scorer), silences a spurious `-32601`, and
adds CI gates so the release-hygiene mistakes of 0.5.x/0.6.x can't recur.

- **Every tool parameter now carries a real description.** Glama's
  automated tool scoring flagged `remember` at 2/5 on parameters —
  `id` and `text` were bare `{ type: "string" }`, and the non-obvious
  bit (reusing an `id` replaces that fact in place, it doesn't add a
  second) was left entirely to inference. `remember` / `recall` /
  `forget` params now spell out the id semantics, the exact-match
  lookup, and the update-vs-append behavior. A new test asserts every
  tool and every tool parameter carries a description over a minimum
  length — a bare param can't regress back in.
- **`resources/templates/list` now answers with an empty list instead of
  `-32601`.** The server declares the `resources` capability, which
  covers that method; a client calling it (Glama's MCP Inspector does,
  on connect) was getting method-not-found. There are no templated
  resources — the Server Card URI is fixed — so it answers `[]`.
  Regression-tested.
- **Quality gates added to CI** — all on content already in the repo, no
  dependency added:
  - `version:check` (`scripts/check-versions.mjs`) fails on drift between
    the ~10 version-bearing spots; rides in `prepublishOnly` too.
  - `faf-cli check project.faf --strict` (pinned) keeps the dogfooded
    `project.faf` at Trophy — the repo shipped one and never verified it.
  - `faf:check` (`scripts/check-faf-consistency.mjs`) verifies the
    mechanically checkable parts of "do the FAF files still describe
    reality": every `project.faf` `key_files` path exists, every
    `project.fafm` fact `source:` exists, every `package.json` dependency
    is named in `tech_stack`, and `.well-known/fafa`'s name/vendor/license
    agree with `package.json` + `server.json`. Already caught one drift —
    `@hono/node-server` was a dependency missing from `tech_stack`.
  - `faf:nudge` (`scripts/faf-drift-nudge.mjs`, PR-only, **non-blocking**)
    warns when a change moves the code's shape (a `src/` file added,
    removed, or renamed; a dependency changed) without touching
    `project.faf` — a prompt to the author, in the PR, while the context
    is fresh.
- `project.fafm`'s header no longer claims to be continuously dogfooded —
  it's a curated snapshot, reviewed at releases. The file is still one of
  the three real sources the server reads and writes; the comment just
  stopped overstating how often it's re-etched.

## 0.6.1

Two real bugs, both caught by the actual `/pubaaif` publish run against
0.6.0 — not a dry-run this time, the live registry rejected the first
attempt and the live npm publish shipped the second one wrong.

- **Fix: the publisher namespace was wrong-cased everywhere.** Every
  `_meta` key, `server.json.name`, `package.json.mcpName`, and
  `.well-known/fafa`'s `vendor` field used `io.github.wolfe-jam` —
  lowercase. The MCP Registry checks this against the authenticated
  GitHub identity byte-for-byte and rejected the publish: `403`, *"You
  have permission to publish: `io.github.Wolfe-Jam/*`. Attempting to
  publish: `io.github.wolfe-jam/mcp-context-card`."* The real GitHub
  login is `Wolfe-Jam` (capital W, capital J) — an assumption baked in
  since the original `mcp-trinity` rename that the registry lowercases
  GitHub logins for namespace purposes was simply wrong. Fixed at the
  source (`src/identity.ts`'s `META_NS` constant) and everywhere it was
  hand-duplicated (`server.json`, `package.json`, `.well-known/fafa`,
  tests, docs) — the 0.6.0 tarball actually shipped this wrong; anyone
  who installed it got the incorrect namespace in the live `_meta` block.
- **Fix: `server.json`'s description exceeded the MCP Registry's
  100-character cap.** `mcp-publisher publish` rejected it: `422`,
  `"expected length <= 100"` — ours was 263 characters. Trimmed to 97,
  same claim. `package.json`'s longer description is unaffected — the
  two are allowed to differ.
- The 3 version-pill card images (`card-dark.png`, `card-light.png`,
  `card-identity.png`) re-shot again — they render the vendor pill text,
  which changed with the casing fix.

No functional/behavioral change beyond the corrected namespace. 102/102
tests, `card:check` + `catalog:check` green.

## 0.6.0

The README as a hero, not just a description. Everything visual this repo
claims is now backed by a real screenshot from the actual rendered card —
nothing hand-drawn, nothing mocked up.

- **The card leads the README** — a side-by-side "Light | Dark" table right
  at the top, instead of one fixed screenshot. Shows the real range to
  every viewer regardless of their own GitHub theme.
- **Each of the three concerns gets its own proof** — context, memory, and
  identity are each followed by a real crop from the card: the `AGENTS.md`
  section + the `read_agents_md` line, an actual tagged and verified
  memory fact, and the title + pills.
- **"Pick one"** — a table right after the hero: add an `AGENTS.md`,
  improve one to BEST, get a new MCP server base, or extend an MCP you
  already run. Replaces the old "Who it's for" table.
- The dark card no longer blends into GitHub's own dark mode — added a
  visible ring plus a soft accent-tinted glow so it reads as a distinct
  card regardless of backdrop.
- **GitHub Pages, live** — `wolfe-jam.github.io/mcp-context-card/` serves
  the card in auto/light/dark. The GitHub repo's own "Website" field links
  there. `package.json`'s `homepage` is a different field and stays on the
  repo itself — that's where install steps and the tools table live, not a
  bare rendered card.
- "Vendor-free," not "Not tied to FAF" — dropped a defensive clause nobody
  needed, and reworded the vendor-boundary line to state the property
  without naming a vendor to disclaim against.
- An external README review caught four real gaps, fixed before publish:
  the identity line said "agent card" — reworded to **Server Card**, the
  term this repo already documents and owns (SEP‑2127), so it can't be read
  as A2A's own, distinctly-specified AgentCard; the "Wire it into a host"
  example now states the Node ≥22 requirement and cross-references the
  documented `npx` `ENOENT` fix (Cursor) instead of leaving it undiscoverable
  until WIRING; `docs/WIRING.md`'s `list_agents_md_sections` example showed
  `sections: 9` — the real, parser-verified count is 10 (it includes the
  `AGENTS.md` H1, not just its nine `##` headings).
- `docs/MECHANISMS.md` states the A2A position: Server Card is what this
  server has. A2A's AgentCard is a different thing — a live agent, an
  endpoint, skills, auth. We're ready for A2A: the same `.fafa` source
  publishes a real AgentCard alongside it the day a project here is
  reachable over one, not a reshape of `.fafa` itself.
- Bumped straight to 0.6.0 — 0.5.3 was committed but never published;
  no reason to leave a changelog entry for a version nobody received.

No functional change — README, docs, and card assets only. 102 tests,
typecheck/build/demo clean, `card:check` + `catalog:check` green.

## 0.5.2

The soak, closed out. Two Cursor host checks — a real bug found and fixed, a
real gap found and fixed, both confirmed against a real independent MCP host
on the current build.

- **`author_agents_md` now authors BEST, not just BETTER, when it can.**
  BETTER is the facts-only draft from `agents-md-facts` (build/test
  commands, entry points, conventions — nothing invented). **BEST** is that
  plus a `## Project` section ahead of it — goal, who it's for, why, and a
  "start here" file list — read straight from `project.faf` when one
  exists. This is the point of the app: give the best AGENTS.md the
  project has the material for, not a fixed floor. The tool's response
  names the tier it produced.
- **Fix:** `remember` on a project that had never had a `project.fafm`
  threw `ENOENT` instead of starting one — the single most common
  first-use case. `remember` now creates a fresh `.fafm` on first write;
  `forget` / `parseFafm` were already safe and are unchanged. A real
  child-process e2e test (a cold root, two separate OS processes) makes
  this a permanent regression guard, not just a fix.
- `docs/WIRING.md`: a note on hosts whose spawn `PATH` lacks `npx`
  (`spawn npx ENOENT`, observed in Cursor) — point `command` at `node` +
  the installed `dist/bin.js` instead.
- **The README / AGENTS.md / `project.faf` / manifest reframe** — dropped
  "Small, MIT…" / "a piece, not the toolbox" for the real positioning:
  essential context, memory, and identity components, usable as a base MCP
  on their own, or a drop-in extension for any existing MCP server.
- An accuracy pass across every shipped surface, caught by re-reading
  rather than by any check: stale test/tool counts (README, CHANGELOG,
  and `project.faf`'s own `human_context.what` — it undercounted its own
  tools), 3-release-old version strings sitting in two hand-shown examples
  (`examples/README.md`, `docs/MECHANISMS.md`), a pre-rename
  docker-compose service name (`trinity` → `context-card`), an internal
  function that still carried the pre-rename product name (`trinityMeta` →
  `serverCardMeta` — not a public export). `project.faf` itself rechecked
  against the current architecture (`tech_stack`, `key_files`, `cicd`).
- 102 tests, coverage gate held, `card:check` / `catalog:check` green,
  `faf-cli check`: ✪ Trophy 100%, 15/15 slots.

## 0.5.1

First-hour ergonomics and wording, from the 0.5.0 soak.

- `--help` / `-h` and `--version` / `-V` (and the `help` / `version` subcommands)
  — a bare `mcp-context-card` is a stdio server that waits on stdin, so at a
  terminal it looked idle with no way to ask what it was.
- stdio mode now prints one line to **stderr** on start
  (`… · stdio · waiting for an MCP host on stdin`) — mirrors what `--http`
  already did. stdout stays clean for the JSON-RPC wire.
- The npm and `server.json` descriptions no longer open with "Reference MCP
  server" — they now match the README ("An MCP server that makes a project's
  context, memory, and identity discoverable…"). Same in `.well-known/fafa`;
  the three `project.fafm` facts are `type: fact`. `package.json` `author` set
  to the LICENSE holder.
- `.well-known/fafa` — `vendor: io.github.Wolfe-Jam`, `status: published`
  (were both `reference`). Shows in `whoami` and as the card's pills.

## 0.5.0

The first public release — installable, and settling in the open before a
`1.0.0` cut. `faf-trinity` v0.1.0 was a private demo; this is the versioned,
tested server.

### The tools

- **context** — `read_agents_md` (whole file or one section by heading),
  `list_agents_md_sections`, and `author_agents_md` (draft one when there
  isn't one, via `agents-md-facts`). The register the other two serve is
  `AGENTS.md`.
- **memory** — `remember`, `recall`, `forget`. File-backed against a `.fafm`;
  a fact survives a full server-process restart.
- **identity** — `whoami`. From the server's `.well-known/fafa`, or
  `package.json` when there isn't one.
- **discovery** — `list_context_sources`. What the project publishes, in what
  media types, through which surface.
- **the card** — `render_context_card`, `GET /card`, and `npx mcp-context-card
  card` (renders the current directory's card to stdout — no host, no config).
  Identity + `AGENTS.md` + memory + discovery as one self-contained HTML page
  (inline CSS, no JS, no external anything). Light / dark / auto; the accent
  defaults to the AAIF palette and takes any hex. `npm run card` writes
  `docs/card.html`; `card:check` fails on drift, in CI. Rendered by `src/md.ts`
  — a ~200-line dependency-free Markdown renderer.

### Exposure

- Server Card `_meta` block — publisher-namespaced keys
  (`io.github.Wolfe-Jam.mcp-context-card/{context,memory,identity}`), one per
  concern. `context` points at `AGENTS.md` / `text/markdown`.
- `mcp-context-card://server-card` MCP resource (in-band) +
  `GET /.well-known/mcp/server-card` (out-of-band, HTTP transport).
- `GET /.well-known/ai-catalog.json` — three sibling entries, keyed by media
  type, derived from the same three sources. `npm run catalog:check` fails on
  drift, in CI.

### Transport

- stdio (default) and stateless Streamable HTTP (`--http` / `PORT`);
  `src/bin.ts` `resolveLaunch()` selects the mode. `MCP_CONTEXT_CARD_ROOT` points
  the server at any project.

### Engineering

- 90 tests across Linux / macOS / Windows, coverage-gated
  (lines 90 / funcs 85 / branches 80, `src/` only). A real `child_process`
  spawn proves memory across a genuine process boundary; stdio/HTTP
  tool-surface parity is asserted.
- Build emits `dist/` (`tsconfig.build.json`); `exports` map, shipped type
  declarations. `docs/MECHANISMS.md`, `docs/WIRING.md`, `docs/TRANSPORT.md`;
  `examples/` (Dockerfile, compose, client configs). `server.json` registry
  manifest.
- `author_agents_md` wraps [`agents-md-facts`](https://github.com/Wolfe-Jam/agents-md-facts)
  — a published, standalone AGENTS.md authoring engine (real commands / entry
  points / conventions, nothing invented; `--check` keeps it true).
- `whoami` falls back to `package.json` when a project has no `.well-known/fafa`.

### Since v0.1.0

- Renamed `faf-trinity` → `mcp-context-card`.
- Context concern now leads with `AGENTS.md`, not a FAF format; the FAF formats
  are the worked examples for memory and identity, where no standard exists.
- The `_meta` block and `catalog-gen` carry real data, not a `console.log` and
  a hardcoded object.

## v0.1.0 (2026-08-12)

- Initial private implementation (as `faf-trinity`): project context,
  persistent memory, and agent identity in one MCP server, through two
  mechanisms already live in production. `demo.ts` proved all three.
