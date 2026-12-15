# Transport

`mcp-context-card` runs the same server over two transports. The tool surface,
the Server Card `_meta` block, and the memory file are identical either way
— only the wire changes.

```
mcp-context-card              → stdio                 (default; an MCP host spawns this)
mcp-context-card --http       → Streamable HTTP 127.0.0.1:3000 (this machine only)
PORT=8080 mcp-context-card    → Streamable HTTP 127.0.0.1:8080
HOST=0.0.0.0 PORT=8080 …      → exposed beyond this machine (a hosted deploy or container)
mcp-context-card --stdio      → force stdio even when PORT is set
```

## Protocol eras

The server speaks both MCP protocol eras, on both transports:

- **2026-07-28** — the client opens with `server/discover` and sends its
  capabilities in a `_meta` envelope on every request. No `initialize`.
- **2025** (2024-10-07 to 2025-11-25) — the client opens with `initialize`.

A client that negotiates (Claude Code does) gets 2026-07-28; an older client
gets 2025, unchanged from 1.x. The Server Card lists both.

**goose over stdio gets 2025.** goose Desktop and the goose CLI (client names
`goose-app`, `goose-cli`, `goose-desktop`) also open with `server/discover`, but
goose releases on rmcp before 3.12 drop a server whose discover reply they read
after their ~10 s window ([#119](https://github.com/Wolfe-Jam/mcp-context-card/issues/119)).
So the stdio server never answers goose's `server/discover`; goose falls back to
`initialize`. goose run as an agent inside another editor sends that editor's
name and is answered as usual.

**A root's `uri` should be `file://`.** The spec says it MUST be; the Cursor
editor (3.29.9) sends a bare absolute path (`/Users/me/project`). The server
reads either as the same folder (on Windows, a drive path such as `C:\proj`
too). It skips, on both protocol eras and without failing the call: a
non-string or malformed entry, another scheme, a relative path, a `..`
segment (raw or `%2e%2e`, in either form), a `file://` URI with a host other than `localhost`, and
UNC or device paths (`\\host\share`, `//host/share`), which on Windows would
reach the network. It looks at the first 64 roots and uses the first that is
an existing folder. A root is the client's choice of project, like
`MCP_CONTEXT_CARD_ROOT`: `remember`, `forget` and `save_context_card` write
there.

**Roots differ by era.** On 2025 the server asks the client with a
`roots/list` request; if the client fails to answer, the server falls back to
the start directory. On 2026-07-28 there are no server-to-client requests: the
server returns `input_required` with a roots request, and the client retries
the call with its roots. It asks once per connection: 2026-07-28 has no
`roots/list_changed`, so a host whose roots change sends them with a later
call (`inputResponses`) or reconnects. The client answers the roots request
itself, so a client that declares `roots` but can't answer (no handler, or an
error) fails the tool call on 2026-07-28 instead of falling back. Host
authors: either answer roots or don't declare the capability.

## The card in an MCP Apps host

Hosts that support MCP Apps read `ui://mcp-context-card/card.html`
(`text/html;profile=mcp-app`). That resource is the card plus one script.
Inside a host, the script uses `@modelcontextprotocol/ext-apps`
`App.connect()` (the default transport is `PostMessageTransport` to
`window.parent`). `autoResize: true` (the helper's default, set explicitly
here) sends `ui/notifications/size-changed` with `{ width, height }` when
the document's size changes. The helper is bundled into that resource at
build time; it makes no network request. A page with no host
(`window.parent === window`) does not start the exchange.

`save_context_card`, `GET /card`, and `mcp-context-card card` return the
plain card. That page does not include the helper or the inline view.
`card:check` fails if it exceeds 64 KB.

`render_context_card` returns no HTML. For a client that declared MCP Apps it
returns one line (the counts, and `save_context_card` in case the host
doesn't draw it); for any other client, the card as Markdown (the same text
`save_context_card` returns, with no file written). `format: "markdown"`
returns that Markdown card for any client, MCP Apps or not; an MCP Apps host
still draws the card for that call, because the card belongs to the tool,
not to one call. Over the stateless HTTP
transport a 2025 client's `initialize` capabilities don't reach the later
`tools/call` (each POST is a fresh server), so a 2025 MCP Apps host there
gets the Markdown card; it still draws the card from the tool's `_meta.ui`.
The mini card and that line share one count (`cardCounts`); level-1
headings, such as the `# AGENTS.md` title, are not sections. The server
instructions changed in 1.9.5, after a goose desktop 1.57 load check: goose
desktop 1.52 had stopped loading a build whose instructions changed (cause
not found; 1.57 loads one). A test pins them, so any change shows as a diff.

After `ui/initialize`, `App.getHostContext()` is the host context
(`McpUiHostContext` in `@modelcontextprotocol/ext-apps`). The fields this
card reads are `displayMode` (`inline` | `fullscreen` | `pip`),
`availableDisplayModes`, and `theme` (`light` | `dark`). A later
`ui/notifications/host-context-changed` is merged into that same object;
the card listens with `addEventListener("hostcontextchanged")` and reads
`getHostContext()` again, because the notification params are only the
fields that changed.

`inline` and `pip` show the inline view (a mini card). `fullscreen` shows
the full card. No `displayMode`, and no host at all, show the full card.
"Open full card" calls `requestDisplayMode({ mode: "fullscreen" })` — method
`ui/request-display-mode` — only when `availableDisplayModes` includes
`fullscreen`, matching the helper's own example. The result's `mode` is
what the host actually set. Anything other than `fullscreen` leaves the
inline view up and points to `save_context_card`, which writes the full
card to `context-card.html`. On `ui/initialize` the card declares the modes
it supports (`appCapabilities.availableDisplayModes`: `inline`, `pip`,
`fullscreen`), as the spec requires of a View.

## stdio

`serveStdio` from the MCP SDK — one process, one client, JSON-RPC over
stdin/stdout. The first message picks the era for the connection. This is
what Claude Desktop, Cursor, and `npx`-style hosts use. `stdout` is the wire,
so all logging goes to `stderr`.

```jsonc
// claude_desktop_config.json
{
  "mcpServers": {
    "contextcard": { "command": "npx", "args": ["-y", "mcp-context-card"] }
  }
}
```

## Streamable HTTP — stateless

`POST /mcp` is the MCP endpoint, for both eras. It runs **stateless**:

- **2026-07-28 requests** (the `_meta` envelope) go to the SDK's
  `createMcpHandler`, which builds a fresh server per request. Answers are
  one JSON body: the handler streams only when a tool sends a notification
  before its result, and these tools never do.
- **2025 requests** keep the 1.x wiring: `sessionIdGenerator: undefined` (no
  session IDs, no `Mcp-Session-Id` header) and `enableJsonResponse: true`
  (every response is a complete JSON body, no SSE stream).
- The SDK's own `isLegacyRequest` decides which; the `Host` and `Origin`
  guards run before either.
- A **fresh `Server` per request** on both. Two concurrent requests never
  share state or collide on JSON-RPC ids.

```
GET  /                          → index (endpoints)
POST /mcp                       → MCP (initialize, tools/list, tools/call, …)
GET  /mcp/server-card               → the Server Card + _meta block (1.x alias: /.well-known/mcp/server-card)
GET  /.well-known/ai-catalog.json   → the card + one entry per file present (memory opt-in)
GET  /.well-known/fafa              → the agent identity card
```

```jsonc
{
  "mcpServers": {
    "contextcard": { "url": "https://your-host.example/mcp" }
  }
}
```

### Why stateless

The default should be the one that scales and can't rot. Stateless
Streamable HTTP:

- **scales horizontally** — any replica can serve any request; no sticky
  sessions, no shared session store.
- **has no per-connection state** to grow unbounded or leak on a dropped
  client.
- **is trivial to reason about** — request in, response out.

### When you'd want stateful instead

Set a `sessionIdGenerator` and keep transports in a `Map<sessionId, …>`
when the server needs to:

- **push** server-initiated notifications to a specific client mid-session
  (`notifications/*` over a held-open SSE stream), or
- support **resumability** — a client reconnecting with `Last-Event-ID` to
  replay missed events (needs an `EventStore`).

`mcp-context-card` needs neither: its tools are request/response, and its
"memory" is a file on disk, not a live subscription. A fork that adds
streaming tools would flip this. See `src/transport/http.ts`.

### Security: local by default

The MCP transports spec (Streamable HTTP, Security Warning) asks three things
of a server, and this one does them as follows:

| Spec | Here |
|---|---|
| MUST validate `Origin`; refuse an invalid one with 403 | `originGuard` on every route except the public discovery documents: a request with no `Origin` (a non-browser client), from a page on this machine, from an allowlisted origin, or from the server's own origin passes; any other gets 403 with a JSON-RPC error (`id: null`) |
| SHOULD bind only to localhost when running locally | binds `127.0.0.1` unless `HOST` says otherwise; the startup line says which |
| SHOULD authenticate every connection | not built in: keep it local, or put it behind your own auth |
| SHOULD rate-limit the Server Card endpoint (Server Card spec) | not built in: your proxy or host's limiter |

A local server also checks the `Host` header (`hostGuard`, the SDK's Express
`hostHeaderValidation` semantics for Hono): only loopback names are served, so a
DNS name rebound to 127.0.0.1 is refused, including on plain GETs, which often
carry no `Origin`.

The discovery documents (`/mcp/server-card`, `/.well-known/ai-catalog.json`,
`/.well-known/fafa`) stay readable from any origin with
`Access-Control-Allow-Origin: *`, because the Server Card spec requires it and
they carry no private data.

| Setting | Effect |
|---|---|
| `HOST=0.0.0.0` | expose the server (containers, hosted deploys); the Host check is then off unless names are listed below |
| `MCP_CONTEXT_CARD_ALLOWED_HOSTS=ctx.example.com` | extra Host names to accept (names only, no port), e.g. a reverse proxy's public name in front of a local bind |
| `MCP_CONTEXT_CARD_ALLOWED_ORIGINS=https://app.example.com` | browser origins allowed to call the server |
| `MCP_CONTEXT_CARD_PUBLISH_MEMORY=1` | serve `project.fafm`, list it in the AI Catalog, and show memory facts on an exposed `/card` |
| `MCP_CONTEXT_CARD_APP=plain` | the `ui://mcp-context-card/card.html` card an MCP Apps host reads is the plain card (~30 KB, no MCP Apps messages, the host's default frame) instead of the card with the MCP Apps helper (`helper`, the default, ~700 KB). `save_context_card`, `GET /card` and the CLI are the plain card either way; `render_context_card`'s reply (a line or Markdown) doesn't change. Any case is read (`PLAIN` is `plain`); any other value prints one line to stderr and uses `helper`. `list_context_sources` reports the active value (`surfaces.mcp.cardApp`). |

### Where memory shows

| Surface | Reader | Memory facts |
|---|---|---|
| `mcp-context-card card`, the MCP App panel, `render_context_card`, `save_context_card` | you and your agent | shown |
| `GET /card`, local server | a browser on this machine | shown |
| `GET /card`, exposed server | anyone who can reach it | the count only, unless `MCP_CONTEXT_CARD_PUBLISH_MEMORY=1` |
| `GET /project.fafm`, the AI Catalog | anyone, and crawlers | not served or listed, unless `MCP_CONTEXT_CARD_PUBLISH_MEMORY=1` |
