/**
 * mcp-context-card server — makes a project's context, memory, and identity
 * discoverable to any MCP client.
 *
 *   context   — read_agents_md · list_agents_md_sections · author_agents_md   (this project's AGENTS.md)
 *   memory    — remember · recall · forget                                    (a .fafm file)
 *   identity  — whoami                                                        (this server's .fafa)
 *   discovery — list_context_sources · render_context_card · save_context_card (what's published, and how)
 *
 * ...exposed through the two mechanisms already in the ecosystem:
 *
 *   1. Server Card `_meta` — the `mcp-context-card://server-card` resource (in band)
 *      and `GET /mcp/server-card` (out of band, http transport).
 *   2. ai-catalog — `GET /.well-known/ai-catalog.json`: the card, plus one entry
 *      per file present, keyed by media type (see catalog-gen.ts).
 *
 * Both protocol eras are served: 2026-07-28 (`server/discover`, a `_meta`
 * envelope on every request) and 2025 (`initialize`). See docs/TRANSPORT.md.
 */
import { serveStdio, StdioServerTransport, type StdioServerHandle } from "@modelcontextprotocol/server/stdio";
import { CLIENT_CAPABILITIES_META_KEY, inputRequired, inputResponse, isInputRequiredResult, Server, type StandardSchemaV1 } from "@modelcontextprotocol/server";
import type {
  ClientCapabilities,
  InputRequiredResult,
  ListToolsResult,
  ProtocolEra,
  ServerContext,
  Transport,
} from "@modelcontextprotocol/server";
import { existsSync, statSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { findSection, parseAgentsMd } from "./agents-md.js";
import { authorAgentsMd } from "./author.js";
import { forget, parseFafm, recall, remember } from "./memory.js";
import { identity, whoami } from "./identity.js";
import { cardCounts, renderAppsCard, renderCard, renderCardText, safeAccent, type Theme } from "./render-card.js";

export { NAME, VERSION, SERVER_CARD_URI } from "./constants.js";
import { NAME, VERSION, SERVER_CARD_URI, CARD_UI_URI, MCP_APP_MIME, UI_EXTENSION, REGISTRY_NAME, TITLE, SERVER_CARD_MEDIA_TYPE, cardAppFromEnv, toCardApp, type CardApp } from "./constants.js";
import { serverCard } from "./server-card.js";
import { withoutGooseDiscover } from "./transport/goose.js";

const here = dirname(fileURLToPath(import.meta.url));
/** Default package root — `dist/` at runtime, `src/` under tsx. Both are one up. */
export const ROOT = join(here, "..");

/**
 * The Server Card (SEP-2127, schema v1): this server's identity plus the `_meta`
 * context block, one namespaced key per concern. Served in-band as the
 * `mcp-context-card://server-card` resource and out-of-band at `/mcp/server-card`
 * (the spec's reserved `<streamable-http-url>/server-card`; the 1.x path
 * `/.well-known/mcp/server-card` is kept as an alias). Built in server-card.ts.
 */
export { serverCard } from "./server-card.js";

const text = (s: string) => ({ content: [{ type: "text" as const, text: s }] });

/** How many roots are looked at; the rest of a longer list is ignored. */
export const MAX_ROOTS = 64;

/** A roots/list result read leniently: entries kept as sent, each checked by
 *  rootPath(). A Standard Schema, so no schema library is needed. */
const LENIENT_ROOTS: StandardSchemaV1<unknown, { roots: unknown[] }> = {
  "~standard": {
    version: 1,
    vendor: "mcp-context-card",
    validate(value: unknown) {
      const roots = (value as { roots?: unknown } | null)?.roots;
      if (!Array.isArray(roots)) return { issues: [{ message: "roots/list result has no roots array" }] };
      return { value: { roots: roots.slice(0, MAX_ROOTS) } };
    },
  },
};

/** The folder a root names, or undefined. Never throws, never touches the
 *  filesystem. The spec says a root uri MUST be file://; the Cursor editor
 *  sends a bare absolute path, so that is read as the same folder. Skipped:
 *  a non-string, another scheme, a relative path, a `..` segment (raw or
 *  %2e%2e, in either form), a file:// URI with a host, and UNC or device
 *  paths (\\host\share, //host/share), which on Windows would reach the
 *  network. */
export function rootPath(uri: unknown): string | undefined {
  if (typeof uri !== "string" || uri === "" || uri.includes("\0")) return undefined;
  if (/(^|[\\/])(\.\.|%2e%2e)([\\/]|$)/i.test(uri)) return undefined;
  let dir: string;
  if (/^file:/i.test(uri)) {
    try {
      dir = fileURLToPath(uri);
    } catch {
      return undefined; // a host on POSIX, or not a file URL
    }
  } else if (isAbsolute(uri) || /^[a-z]:[\\/]/i.test(uri)) {
    dir = uri;
  } else {
    return undefined;
  }
  if (/^[\\/]{2}/.test(dir)) return undefined; // UNC, \\?\, \\.\ (a file:// host on Windows)
  if (!isAbsolute(dir)) return undefined; // a drive path on POSIX
  return resolve(dir);
}

/** Sent to every client at initialize. Seeing the card is render_context_card
 *  (the host draws it, or the reply is the Markdown card). The user names a
 *  surface to change that: Markdown, or the browser (save_context_card, the
 *  only path that writes a file), so asking to see the card writes nothing.
 *  Pinned as text in test/server.test.ts: a change needs a goose desktop load check. */
export const INSTRUCTIONS =
  "This server publishes a project's context (AGENTS.md), memory (project.fafm) and identity (.well-known/fafa). " +
  "Read them with read_agents_md, recall and whoami; list_context_sources says what is published and where. " +
  "To show the user the context card, call render_context_card. In a client that displays MCP Apps the card appears " +
  "in the chat, so add nothing or one line. Anywhere else it returns the card as Markdown: show it as returned. " +
  "When the user names where they want it, follow that: as Markdown or as text, pass format: \"markdown\"; " +
  "in the browser or as a file, call save_context_card, which writes context-card.html into the project, opens it " +
  "when this server runs locally, and returns a link. Never paste the card's HTML into the chat.";

/** The one prompt: `show`. Clients that list prompts offer it as a command
 *  (Claude Code: /<server>:show); it asks the model to show the card. */
export const SHOW_PROMPT = "Show the context card.";

/** Theme / accent / expanded from tool arguments, shared by render and save. */
function cardOptions(args: Record<string, unknown>) {
  const theme = args.theme as string;
  return {
    theme: (["light", "dark", "auto"].includes(theme) ? theme : "auto") as Theme,
    accent: safeAccent(args.accent as string | undefined),
    expanded: args.expanded === true || args.expanded === "true",
    layout: (args.layout === "portrait" ? "portrait" : "landscape") as "portrait" | "landscape",
  };
}

const CARD_ARGS = {
  theme: { type: "string", enum: ["light", "dark", "auto"], description: "default: auto" },
  accent: { type: "string", description: "CSS hex colour, e.g. #0066cc (default: the .fafa metadata.cards.accent, else black/white ink)" },
  expanded: { type: "boolean", description: "render every AGENTS.md section open (default: collapsed)" },
  layout: { type: "string", enum: ["landscape", "portrait"], description: "business-card view (default: landscape)" },
};

/**
 * @param root  directory holding `AGENTS.md`, `project.fafm`, `.well-known/`.
 *              Defaults to the package root; a deploy points `MCP_CONTEXT_CARD_ROOT`
 *              at a real project, a test points it at a fixture.
 */
/** The client's declared capabilities. 2026-07-28 requests carry them in their
 *  own `_meta` envelope (there is no `initialize`); 2025-era connections
 *  declared them once, at `initialize`, and envelope keys a 2025 request
 *  happens to carry are ignored. */
function clientCaps(server: Server, ctx: ServerContext | undefined, era: ProtocolEra | undefined): ClientCapabilities | undefined {
  if (era !== "modern") return server.getClientCapabilities();
  // The SDK publishes the envelope as `{}`; it is keyed by the meta-key constants.
  const envelope = ctx?.mcpReq?.envelope as Record<string, unknown> | undefined;
  return (envelope?.[CLIENT_CAPABILITIES_META_KEY] as ClientCapabilities | undefined) ?? server.getClientCapabilities();
}

/** True when the client declared MCP Apps support
 *  (capabilities.extensions["io.modelcontextprotocol/ui"].mimeTypes). */
function hostRendersApps(server: Server, ctx: ServerContext | undefined, era: ProtocolEra | undefined): boolean {
  const ext = clientCaps(server, ctx, era)?.extensions?.[UI_EXTENSION] as { mimeTypes?: unknown } | undefined;
  return Array.isArray(ext?.mimeTypes) && ext.mimeTypes.includes(MCP_APP_MIME);
}

export interface ServerOptions {
  /** Open a saved file for the person. Set only for a local (stdio) server;
   *  over HTTP the browser would open on the server, so it stays unset. */
  openFile?: (path: string) => void;
  /** No root was configured: find the user's project instead — the client's
   *  MCP roots, then `cwd` if it holds an AGENTS.md, then `root`. Local only. */
  detectRoot?: boolean;
  /** The directory the server was started in (default: process.cwd()). */
  cwd?: string;
  /** What the ui:// card carries: `helper` (MCP Apps helper, the default) or
   *  `plain`. Default: MCP_CONTEXT_CARD_APP, else `helper`. */
  cardApp?: CardApp;
  /** The protocol era this instance serves, set by the stdio/HTTP factory:
   *  "modern" = 2026-07-28, "legacy" = 2024-10-07 … 2025-11-25 (the default). */
  era?: ProtocolEra;
}

/** Where "this project" came from, reported by list_context_sources. */
type ProjectFrom = "configured" | "client roots" | "start directory" | "package";

export function createServer(root: string = ROOT, opts: ServerOptions = {}): Server {
  // A JS caller can pass any string: normalise it; an unknown value falls back to the environment.
  const cardApp: CardApp = toCardApp(opts.cardApp) ?? cardAppFromEnv();
  const server = new Server(
    { name: REGISTRY_NAME, title: TITLE, version: VERSION },
    { capabilities: { tools: {}, resources: {}, prompts: {} }, instructions: INSTRUCTIONS },
  );

  // ── Which project? ────────────────────────────────────────────────────
  // Resolved per call, not at startup: a client's roots are only known once
  // it has connected, and they can change (goose sends its session's working
  // directory, and notifies when it moves).
  let found: { root: string; from: ProjectFrom } | undefined;
  server.setNotificationHandler('notifications/roots/list_changed', async () => {
    found = undefined;
  });
  const isDir = (p: string) => {
    try {
      return statSync(p).isDirectory();
    } catch {
      return false;
    }
  };
  /** The first root that is an existing folder. Entries come from the
   *  client unvalidated (2026-07-28 inputResponses are not checked by the
   *  SDK), so anything may be here; nothing in it can fail the call. */
  const firstDir = (roots: unknown): string | undefined => {
    if (!Array.isArray(roots)) return undefined;
    for (const r of roots.slice(0, MAX_ROOTS)) {
      const dir = rootPath((r as { uri?: unknown } | null)?.uri);
      if (dir && isDir(dir)) return dir;
    }
    return undefined;
  };
  async function fromClientRoots(ctx?: ServerContext): Promise<string | undefined | InputRequiredResult> {
    if (!clientCaps(server, ctx, opts.era)?.roots) return undefined;
    if (opts.era === "modern") {
      // 2026-07-28 has no server→client requests: ask for the roots in-band.
      // The client answers by retrying this same call with the roots attached.
      const answer = inputResponse(ctx?.mcpReq?.inputResponses, "roots");
      if (answer.kind === "roots") return firstDir(answer.roots);
      if (answer.kind === "missing") return inputRequired({ inputRequests: { roots: inputRequired.listRoots() } });
      return undefined;
    }
    try {
      // Not server.listRoots(): its schema rejects a uri without file://, and
      // the Cursor editor sends bare paths. rootDir() does the checking.
      const { roots } = await server.request({ method: "roots/list" }, LENIENT_ROOTS, { timeout: 5000 });
      return firstDir(roots);
    } catch {
      // a client that declares roots but doesn't answer: fall through
    }
    return undefined;
  }
  async function project(ctx?: ServerContext): Promise<{ root: string; from: ProjectFrom } | InputRequiredResult> {
    if (!opts.detectRoot) return { root, from: root === ROOT ? "package" : "configured" };
    // 2026-07-28 has no roots/list_changed (the SDK drops it on that era), so a
    // roots answer carried by this call (roots, or a decline) replaces the cached
    // root. No answer keeps the cache: the server asks once per connection.
    if (opts.era === "modern" && inputResponse(ctx?.mcpReq?.inputResponses, "roots").kind !== "missing") found = undefined;
    if (found) return found;
    const fromRoots = await fromClientRoots(ctx);
    if (fromRoots !== undefined && typeof fromRoots !== "string") return fromRoots;
    const cwd = opts.cwd ?? process.cwd();
    found = fromRoots
      ? { root: fromRoots, from: "client roots" }
      : existsSync(join(cwd, "AGENTS.md"))
        ? { root: cwd, from: "start directory" }
        : { root, from: "package" };
    return found;
  }
  const files = (dir: string) => ({
    AGENTS: join(dir, "AGENTS.md"),
    FAFM: join(dir, "project.fafm"),
  });

  // ── Mechanism 1: the Server Card resource + its _meta context block ───
  server.setRequestHandler('resources/list', async () => ({
    resources: [
      {
        uri: SERVER_CARD_URI,
        name: "Server Card",
        description: "This server's identity + the _meta context block.",
        mimeType: SERVER_CARD_MEDIA_TYPE,
      },
      {
        uri: CARD_UI_URI,
        name: "Context Card",
        description: "The context card as an MCP App: identity, AGENTS.md, memory and discovery, rendered inline by hosts that support MCP Apps.",
        mimeType: MCP_APP_MIME,
      },
    ],
  }));
  server.setRequestHandler('resources/read', async (req, ctx) => {
    if (req.params.uri === CARD_UI_URI) {
      const p = await project(ctx);
      if (isInputRequiredResult(p)) return p;
      // Rendered at read time from the project's own files. This is the only
      // card that includes the MCP Apps helper and the inline view. Tool text,
      // save_context_card, GET /card and the CLI stay on renderCard. Inline
      // CSS, no external requests. The helper reports the card's size and,
      // in a host panel, shows the inline view.
      // MCP_CONTEXT_CARD_APP=plain: the plain card here too (no helper, so
      // no inline view: the full card in the host's default frame).
      const render = cardApp === "plain" ? renderCard : renderAppsCard;
      return {
        contents: [{ uri: CARD_UI_URI, mimeType: MCP_APP_MIME, text: render(p.root, { theme: "auto" }) }],
      };
    }
    if (req.params.uri !== SERVER_CARD_URI) {
      throw new Error(`unknown resource: ${req.params.uri}`);
    }
    return {
      contents: [
        { uri: SERVER_CARD_URI, mimeType: SERVER_CARD_MEDIA_TYPE, text: JSON.stringify(serverCard(), null, 2) },
      ],
    };
  });
  // The `resources` capability implies resources/templates/list. There are no
  // templated resources here (the Server Card URI is fixed), but answer with an
  // empty list rather than -32601 — a client shouldn't get method-not-found for
  // something the declared capability covers.
  server.setRequestHandler('resources/templates/list', async () => ({
    resourceTemplates: [],
  }));

  // ── Prompts ─────────────────────────────────────────────────────────
  // One word to teach: `show`. The server name supplies "context card".
  server.setRequestHandler('prompts/list', async () => ({
    prompts: [{ name: "show", title: "Show the context card", description: "Show this project's context card in the chat." }],
  }));
  server.setRequestHandler('prompts/get', async (req) => {
    if (req.params.name !== "show") throw new Error(`unknown prompt: ${req.params.name}`);
    return {
      description: "Show this project's context card in the chat.",
      messages: [{ role: "user", content: { type: "text", text: SHOW_PROMPT } }],
    };
  });

  // ── Tools ───────────────────────────────────────────────────────────
  server.setRequestHandler('tools/list', async (): Promise<ListToolsResult> => ({
    tools: [
      {
        name: "read_agents_md",
        title: "Read AGENTS.md",
        annotations: { title: "Read AGENTS.md", readOnlyHint: true, idempotentHint: true, openWorldHint: false },
        description:
          "Return this project's AGENTS.md — the whole file, or one section by heading. The instructions a client would otherwise have to know to look for and read wholesale.",
        inputSchema: {
          type: "object",
          properties: {
            section: {
              type: "string",
              description: "A heading to return just that section (case-insensitive, prefix match). Omit for the whole file.",
            },
          },
        },
      },
      {
        name: "author_agents_md",
        title: "Draft an AGENTS.md",
        annotations: { title: "Draft an AGENTS.md", readOnlyHint: true, idempotentHint: true, openWorldHint: false },
        description:
          "Author an AGENTS.md for this project and return the draft — BETTER from repo facts alone (via agents-md-facts: real build/test commands, entry points, toolchain conventions, nothing invented), or BEST when a project.faf exists (facts plus its structured goal/who/why as a second managed block ahead of them). Does not write a file.",
        inputSchema: { type: "object", properties: {} },
      },
      {
        name: "list_agents_md_sections",
        title: "List AGENTS.md Sections",
        annotations: { title: "List AGENTS.md Sections", readOnlyHint: true, idempotentHint: true, openWorldHint: false },
        description:
          "List the headings in this project's AGENTS.md, with their levels, so a client can pull one section instead of spending context on the whole file. Level 1 is the file's title; the context card counts level 2 and below as its sections, so this list can be one longer than the card's count.",
        inputSchema: { type: "object", properties: {} },
      },
      {
        name: "remember",
        title: "Remember a Fact",
        annotations: { title: "Remember a Fact", readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
        description:
          "Persist a fact past the session boundary — written to a .fafm file, not held in memory. Reusing an existing id replaces that fact's text in place (no duplicate); a new id appends. Facts are written verification_status: unverified.",
        inputSchema: {
          type: "object",
          properties: {
            id: {
              type: "string",
              description:
                "A stable key you choose for this fact — pass the same id later to recall or forget it. Exact match, case-sensitive, any string; keep it short and meaningful (e.g. \"deploy-target\", \"db-url\"). Reusing an id updates that fact rather than adding a second one.",
            },
            text: {
              type: "string",
              description: "The fact itself, as plain prose. Stored verbatim and returned as-is by recall.",
            },
          },
          required: ["id", "text"],
        },
      },
      {
        name: "recall",
        title: "Recall a Fact",
        annotations: { title: "Recall a Fact", readOnlyHint: true, idempotentHint: true, openWorldHint: false },
        description: "Retrieve a fact stored in a previous session by id. Exact lookup — not fuzzy or substring.",
        inputSchema: {
          type: "object",
          properties: {
            id: {
              type: "string",
              description: "The exact id a previous remember call used. Returns the stored text, or a \"no memory for <id>\" message if nothing matches.",
            },
          },
          required: ["id"],
        },
      },
      {
        name: "forget",
        title: "Forget a Fact",
        annotations: { title: "Forget a Fact", readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
        description: "Remove a fact by id — to correct or drop something stale. A missing id is reported, not an error.",
        inputSchema: {
          type: "object",
          properties: {
            id: {
              type: "string",
              description: "The exact id of the fact to remove. Reports whether a fact was actually removed.",
            },
          },
          required: ["id"],
        },
      },
      {
        name: "whoami",
        title: "Who Am I",
        annotations: { title: "Who Am I", readOnlyHint: true, idempotentHint: true, openWorldHint: false },
        description: "This server's own identity — name, vendor, version, status, license — from its .fafa card.",
        inputSchema: { type: "object", properties: {} },
      },
      {
        name: "list_context_sources",
        title: "List Context Sources",
        annotations: { title: "List Context Sources", readOnlyHint: true, idempotentHint: true, openWorldHint: false },
        description:
          "What context does this project publish (AGENTS.md, memory, identity), in what media types, and through which discovery surface. For a client connecting cold.",
        inputSchema: { type: "object", properties: {} },
      },
      {
        name: "render_context_card",
        title: "Render Context Card",
        // MCP Apps: hosts that support it render the card inline from this
        // resource. Both key forms, as the official ext-apps helper writes them.
        _meta: { ui: { resourceUri: CARD_UI_URI }, "ui/resourceUri": CARD_UI_URI },
        annotations: { title: "Render Context Card", readOnlyHint: true, idempotentHint: true, openWorldHint: false },
        description:
          "Show the project's context card. In a client that displays MCP Apps, the host draws it in the chat (a mini card in a chat panel). Anywhere else the reply is the card as Markdown: identity, AGENTS.md sections, memory, discovery. format: \"markdown\" returns the Markdown card in any client, for a user who asks for the card as text. For the original card in a browser, use save_context_card (also GET /card over HTTP).",
        inputSchema: {
          type: "object",
          properties: {
            format: {
              type: "string",
              enum: ["auto", "markdown"],
              description: "auto (default): the host draws the card if it displays MCP Apps, else the Markdown card; markdown: the Markdown card in any client",
            },
            detail: {
              type: "string",
              enum: ["tldr", "full"],
              description: "the Markdown card: tldr (default) shows five facts, each cut short; full shows every fact whole",
            },
          },
        },
      },
      {
        name: "save_context_card",
        title: "Save Context Card",
        annotations: { title: "Save Context Card", readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
        description:
          "Write the context card to context-card.html in the project and, when this server runs locally, open it in the person's browser. Returns the card as Markdown (identity, AGENTS.md sections, memory, discovery) plus a clickable link to the saved file. Use this when the user wants the full card in a browser. Replaces any earlier context-card.html.",
        inputSchema: {
          type: "object",
          properties: {
            ...CARD_ARGS,
            open: {
              type: "boolean",
              description: "open the saved card in the person's browser when the server runs locally (default: true)",
            },
            detail: {
              type: "string",
              enum: ["tldr", "full"],
              description: "the Markdown reply: tldr (default) shows five facts, each cut short; full shows every fact whole. The saved file always has everything.",
            },
          },
        },
      },
    ],
  }));

  server.setRequestHandler('tools/call', async (req, ctx) => {
    const args = (req.params.arguments ?? {}) as Record<string, string>;
    const p = await project(ctx);
    if (isInputRequiredResult(p)) return p;
    const { root, from } = p;
    const { AGENTS, FAFM } = files(root);
    switch (req.params.name) {
      case "read_agents_md": {
        const doc = parseAgentsMd(AGENTS);
        if (!doc) return text("(no AGENTS.md in this project)");
        if (!args.section) return text(doc.raw);
        const s = findSection(doc, args.section);
        return s
          ? text(`${"#".repeat(s.level)} ${s.heading}\n\n${s.body}`)
          : text(
              `(no section matching "${args.section}" — headings: ${doc.sections
                .map((x) => x.heading)
                .join(", ")})`,
            );
      }
      case "list_agents_md_sections": {
        const doc = parseAgentsMd(AGENTS);
        if (!doc) return text("(no AGENTS.md in this project)");
        return text(
          JSON.stringify(
            doc.sections.map((s) => ({ heading: s.heading, level: s.level })),
            null,
            2,
          ),
        );
      }
      case "author_agents_md": {
        const a = authorAgentsMd(root);
        const tier = a.tier === "best" ? "BEST (project.faf + facts)" : "BETTER (facts only)";
        const note = a.exists
          ? `${tier} — AGENTS.md already exists, diff this in, don't overwrite`
          : `${tier} — no AGENTS.md yet, write this, then \`npx agents-md-facts --check\` keeps the facts block true`;
        return text(`<!-- ${note} -->\n\n${a.markdown}`);
      }
      case "remember": {
        remember(FAFM, args.id, args.text);
        return text(`remembered: ${args.id}`);
      }
      case "recall": {
        const fact = recall(FAFM, args.id);
        return text(fact ? fact.text : `(no memory for "${args.id}")`);
      }
      case "forget": {
        return text(forget(FAFM, args.id) ? `forgot: ${args.id}` : `(no memory for "${args.id}")`);
      }
      case "whoami":
        return text(whoami(root));
      case "render_context_card": {
        // One command, three surfaces: an MCP Apps host draws the card from
        // CARD_UI_URI (the mini card in a panel); anywhere else the reply is
        // the text card (Markdown). HTML only goes to a browser: save_context_card,
        // GET /card, the CLI. format: "markdown" asks for the text card anywhere.
        const asMarkdown = String(args.format ?? "").trim().toLowerCase() === "markdown";
        if (!asMarkdown && hostRendersApps(server, ctx, opts.era)) {
          const c = cardCounts(root);
          const n = (k: number, w: string) => `${k} ${w}${k === 1 ? "" : "s"}`;
          const context = c.agents ? `AGENTS.md with ${n(c.sections, "section")}` : "no AGENTS.md yet";
          return text(
            `Showing the context card for ${c.name} in the chat: ` +
              `${context}, ${n(c.facts, "remembered fact")}, and this server's identity. ` +
              "The card is drawn in the chat. Add nothing, or one line. " +
              "Only if the user says they can't see it: save_context_card, or format: \"markdown\".",
          );
        }
        return text(
          `${renderCardText(root, { detail: String(args.detail ?? "").trim().toLowerCase() === "full" ? "full" : "tldr" })}\n\n` +
            "_The original card: save_context_card writes context-card.html and, when this server runs locally, opens it in the browser._",
        );
      }
      case "save_context_card": {
        const out = join(root, "context-card.html");
        const existed = existsSync(out);
        writeFileSync(out, renderCard(root, cardOptions(args)));
        // First line, plain fact: models tend to rewrite the end of a reply, not the start.
        const saved = existed
          ? `**Updated:** \`context-card.html\` in your project, at ${out}.`
          : `**New file:** \`context-card.html\` in your project, at ${out}. A snapshot of the context your agent reads.`;
        // Many hosts won't follow a file:// link, so a local server opens it.
        const raw = (args as Record<string, unknown>).open;
        const opened = !!opts.openFile && raw !== false && raw !== "false";
        if (opened) opts.openFile!(out);
        return text(
          `${saved}\n\n` +
            `${renderCardText(root, { detail: String(args.detail ?? "").trim().toLowerCase() === "full" ? "full" : "tldr" })}\n\n` +
            "_In a host that supports MCP Apps, this card shows inline._\n\n---\n\n" +
            (opened ? "Opened the full card in your browser.\n\n" : "") +
            `**[Open the full card in your browser](${pathToFileURL(out).href})**\n\n` +
            // Some hosts won't follow a file:// link; a code block gets a copy button.
            `Or copy this into your browser's address bar:\n\n\`\`\`\n${pathToFileURL(out).href}\n\`\`\``,
        );
      }
      case "list_context_sources": {
        const doc = parseAgentsMd(AGENTS);
        const mem = parseFafm(FAFM);
        return text(
          JSON.stringify(
            {
              project: { path: root, from },
              context: {
                source: "AGENTS.md",
                mediaType: "text/markdown",
                present: !!doc,
                sections: doc?.sections.length ?? 0,
              },
              memory: {
                source: "project.fafm",
                mediaType: "application/vnd.fafm+yaml",
                present: mem.facts.length > 0 || mem.profile !== undefined,
                facts: mem.facts.length,
              },
              identity: {
                source: ".well-known/fafa",
                mediaType: "application/vnd.fafa+yaml",
                present: identity(root) !== null,
              },
              surfaces: {
                mcp: {
                  serverCard: `resource ${SERVER_CARD_URI}`,
                  card: `resource ${CARD_UI_URI} (MCP App, ${MCP_APP_MIME})`,
                  cardApp,
                },
                http: {
                  serverCard: "GET /mcp/server-card",
                  aiCatalog: "GET /.well-known/ai-catalog.json",
                  card: "GET /card",
                },
              },
            },
            null,
            2,
          ),
        );
      }
      default:
        throw new Error(`unknown tool: ${req.params.name}`);
    }
  });

  return server;
}

/** Serve over stdio, both protocol eras: a 2026-07-28 client connects with
 *  `server/discover`, a 2025 client with `initialize`. The factory builds one
 *  instance per connection, for that connection's era. */
export function serveStdioServer(root: string = ROOT, opts: ServerOptions = {}): StdioServerHandle {
  // goose's server/discover is dropped before the era choice: see transport/goose.ts (#119)
  return serveStdio(({ era }) => createServer(root, { ...opts, era }), {
    transport: withoutGooseDiscover(new StdioServerTransport()),
  });
}

/** Connect a server instance to a transport you supply. 2025 era only (the
 *  transport decides the wire); for both eras use `serveStdioServer` or `httpApp`. */
export async function serve(transport: Transport, root: string = ROOT, opts: ServerOptions = {}): Promise<Server> {
  const server = createServer(root, opts);
  await server.connect(transport);
  return server;
}

// Direct run (incl. the demo's spawned child) → stdio. pathToFileURL keeps
// this correct on Windows, where argv[1] is a `C:\...` path.
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { openInBrowser } = await import("./open.js");
  const pinned = process.env.MCP_CONTEXT_CARD_ROOT;
  serveStdioServer(pinned ?? ROOT, { openFile: openInBrowser, detectRoot: !pinned });
}
