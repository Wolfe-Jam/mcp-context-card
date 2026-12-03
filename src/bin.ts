#!/usr/bin/env node
/**
 * bin — the entry point.
 *
 *   mcp-context-card              → stdio  (the default; what an MCP host spawns)
 *   mcp-context-card --http       → stateless Streamable HTTP on PORT (default 3000)
 *   PORT=8080 mcp-context-card    → HTTP too (a hosted deploy sets PORT)
 *   mcp-context-card --stdio      → force stdio even when PORT is set
 *   mcp-context-card card         → this directory's context card. At a terminal:
 *                                   writes context-card.html and opens it. Piped
 *                                   or redirected: HTML to stdout ( > card.html ).
 *                                   --theme light|dark|auto · --accent '#hex'
 *                                   --expanded (all sections open) · --portrait · --stdout
 *   mcp-context-card --help       → usage
 *   mcp-context-card --version    → version
 *
 * MCP_CONTEXT_CARD_ROOT=/path/to/project → read AGENTS.md / project.fafm /
 *   .well-known/ from there instead of the package's own bundled copies.
 */
import { realpathSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { safeAccent } from "agent-business-card";
import { NAME, VERSION } from "./constants.js";
import { ROOT, serveStdioServer } from "./server.js";

export type Mode = "stdio" | "http" | "card" | "help" | "version";

export interface Launch {
  mode: Mode;
  /** port for http mode (ignored otherwise). */
  port: number;
  /** directory to read from — cwd for `card`, else MCP_CONTEXT_CARD_ROOT ?? package root. */
  root: string;
  /** what the mode didn't read: printed on stderr, then the run carries on (an error from 2.0). */
  warnings: string[];
}

/** Flags each mode reads; `card`'s value flags take the next argument. */
const SERVER_FLAGS = ["--http", "--stdio"];
const CARD_FLAGS = ["--expanded", "--portrait", "--stdout"];
const CARD_VALUE_FLAGS = ["--theme", "--accent"];

/** `--theme`'s values: the two documented ones, and `auto`, what no `--theme` gives. Any case. */
const THEMES = ["light", "dark", "auto"];

/** Looks like a filesystem path (the filesystem-server habit: a project path as an argument). */
const looksLikePath = (a: string) =>
  !a.startsWith("-") && !a.includes("://") && (a === "." || a === ".." || a.startsWith("~") || /[\\/]/.test(a));
/** A value as the user would type it in a shell: quoted when it has a space. */
const shellWord = (a: string) => (/[\s']/.test(a) ? `'${a.replace(/'/g, "'\\''")}'` : a);
/** `NAME=value` typed after the command, where the shell can't read it as a variable. */
const looksLikeEnv = (a: string) => /^[A-Z_][A-Z0-9_]*=/.test(a);

/** `--flag=value` → [flag, value]; anything else → [arg, undefined]. */
function splitEq(a: string): [string, string | undefined] {
  const k = a.indexOf("=");
  return a.startsWith("--") && k > 2 ? [a.slice(0, k), a.slice(k + 1)] : [a, undefined];
}

/**
 * What the mode doesn't read, as warnings. 1.10.2 ignored all of it silently; now it
 * says so on stderr, names the fix where the shape is known, and carries on as before.
 * From 2.0 these become errors. A value flag's value is never itself a flag.
 */
function argWarnings(argv: readonly string[], card: boolean): string[] {
  const out: string[] = [];
  // Which occurrence of a value flag counts: the first space form, else the first `=` form (flagValue's rule).
  const counts = new Map<string, number>();
  if (card) {
    for (const f of CARD_VALUE_FLAGS) {
      const space = argv.indexOf(f);
      const eq = argv.findIndex((x) => x.startsWith(`${f}=`));
      if (space >= 0 || eq >= 0) counts.set(f, space >= 0 ? space : eq);
    }
  }
  for (let i = card ? 1 : 0; i < argv.length; i++) {
    const [a, eqValue] = splitEq(argv[i]);
    if (card && CARD_VALUE_FLAGS.includes(a)) {
      const i0 = i;
      let v = eqValue;
      if (v === undefined) {
        const next = argv[i + 1];
        if (next !== undefined && !next.startsWith("--")) {
          v = next;
          i++;
        }
      }
      if (counts.get(a) !== i0) {
        out.push(`ignoring another ${a}${v ? ` ${v}` : ""}: only one counts (the first ${a} <value>, else the first ${a}=)`);
        continue;
      }
      if (a === "--theme") {
        if (!v) out.push("--theme needs a value (light, dark or auto); using auto");
        else if (!THEMES.includes(v.toLowerCase())) out.push(`--theme is light, dark or auto, not ${v}; using auto`);
      } else if (!v) {
        out.push("--accent needs a #hex colour; quote it in a shell: --accent '#0066cc'");
      } else if (!safeAccent(v)) {
        out.push(`--accent is a #hex colour, not ${v}; using the card's own`);
      }
      continue;
    }
    if (!card && /^(--?port|-p)$/.test(argv[i]) && /^\d+$/.test(argv[i + 1] ?? "")) {
      out.push(`ignoring ${argv[i]} ${argv[i + 1]}: set PORT=${argv[i + 1]} to choose the port`);
      i++;
      continue;
    }
    const portEq = !card ? /^--?port=(\d+)$/.exec(argv[i]) : null;
    if (portEq) {
      out.push(`ignoring ${argv[i]}: set PORT=${portEq[1]} to choose the port`);
      continue;
    }
    const known = card ? CARD_FLAGS : SERVER_FLAGS;
    if (known.includes(argv[i])) continue;
    if (argv[i] === "") out.push("ignoring an empty argument");
    else if (looksLikeEnv(argv[i])) out.push(`ignoring ${argv[i]}: an environment variable goes before the command (${shellWord(argv[i])} mcp-context-card …)`);
    else if (!card && argv[i] === "card") out.push("ignoring card: it must come first (mcp-context-card card [options])");
    else if (looksLikePath(argv[i])) {
      out.push(card
        ? `ignoring ${argv[i]}: card reads the current directory; cd there, or set MCP_CONTEXT_CARD_ROOT=${shellWord(argv[i])}`
        : `ignoring ${argv[i]}: to read a project, set MCP_CONTEXT_CARD_ROOT=${shellWord(argv[i])}`);
    } else out.push(`ignoring unknown ${argv[i].startsWith("-") ? "option" : "command"} ${argv[i]}`);
  }
  return out;
}

/** what a bare `--help` / `help` prints. */
export const HELP = `${NAME} ${VERSION}
Serve a project's context (AGENTS.md), memory, and identity over MCP.

USAGE
  mcp-context-card                  stdio MCP server — what an MCP host spawns (default)
  mcp-context-card --http           stateless Streamable HTTP on PORT (default 3000)
  mcp-context-card --stdio          force stdio even when PORT is set
  mcp-context-card card             this dir's context card — opens it in your browser
                                    at a terminal; HTML to stdout when piped ( > f.html )
                                      --theme light|dark|auto   --accent '#hex'   (or --theme=dark)
                                      --expanded (all sections open)   --portrait   --stdout
  mcp-context-card --help           this text
  mcp-context-card --version        print version

ENV
  MCP_CONTEXT_CARD_ROOT   read AGENTS.md / project.fafm / .well-known/ from here
  PORT                    if set, run HTTP instead of stdio
  HOST                    HTTP bind address (default 127.0.0.1, this machine
                          only); 0.0.0.0 exposes it, e.g. in a container
  MCP_CONTEXT_CARD_ALLOWED_HOSTS / _ALLOWED_ORIGINS
                          comma-separated Host names / browser origins to
                          accept besides this machine's own (reverse proxy, web app)
  MCP_CONTEXT_CARD_PUBLISH_MEMORY=1
                          HTTP: serve project.fafm, list it in the AI Catalog,
                          and show its facts on an exposed /card (off: memory
                          is session data). HTTP has no auth
  MCP_CONTEXT_CARD_FORMER_IDS=1
                          HTTP: record each AI Catalog entry's earlier id
                          (catalogs this server wrote before 1.10.0; ids are
                          now urn:air:{domain}:{name}-{kind})

An argument a mode doesn't read is named in a warning on stderr, and the run
carries on; from 2.0 it is an error.

A bare run is an stdio server: it waits for a host to speak JSON-RPC on stdin,
so it looks idle at a terminal. Try \`card\` (opens your context in a browser) or \`--http\`.
https://github.com/Wolfe-Jam/mcp-context-card
`;

/**
 * The address the HTTP server binds: `HOST`, else 127.0.0.1. Local by default,
 * as the MCP transports spec recommends; a hosted deploy sets HOST=0.0.0.0.
 */
export function bindHost(env: NodeJS.ProcessEnv = process.env): string {
  return env.HOST?.trim() || "127.0.0.1";
}

/**
 * Decide how to launch, from argv + env. Pure — so the mode matrix is unit
 * tested without spawning a process.
 *
 *   --help  | -h  | help     → print usage
 *   --version | -V | version → print version
 *   card                     → render the cwd's card to stdout
 *   (nothing)                → stdio
 *   --http | PORT=<n>        → http
 *   --stdio                  → stdio, even when PORT is set
 *   anything else            → a warning on stderr, then the run carries on as in 1.10.2 (an error from 2.0)
 */
export function resolveLaunch(
  argv: readonly string[],
  env: NodeJS.ProcessEnv = process.env,
): Launch {
  const has = (...flags: string[]) => flags.some((f) => argv.includes(f));

  // help and version win, whatever else is there; the rest still gets its warnings.
  const MODE_FLAGS = ["--help", "-h", "--version", "-V"];
  const modeWord = argv[0] === "help" || argv[0] === "version";
  const rest = () => argv.filter((a) => !MODE_FLAGS.includes(a) && !(modeWord && (a === "help" || a === "version")));
  const warnOn = (args: string[]) => argWarnings(args, args[0] === "card").map((w) => (args[0] === "card" ? `card: ${w}` : w));
  if (argv[0] === "help" || has("--help", "-h")) return { mode: "help", port: 0, root: ROOT, warnings: warnOn(rest()) };
  if (argv[0] === "version" || has("--version", "-V")) return { mode: "version", port: 0, root: ROOT, warnings: warnOn(rest()) };

  const card = argv[0] === "card";
  const warnings = warnOn([...argv]);

  if (card) {
    return {
      mode: "card",
      port: 0,
      root: env.MCP_CONTEXT_CARD_ROOT ? resolve(env.MCP_CONTEXT_CARD_ROOT) : process.cwd(),
      warnings,
    };
  }
  const n = Number(env.PORT);
  const portEnv = env.PORT && Number.isFinite(n) && n > 0 ? n : undefined;
  const forceStdio = argv.includes("--stdio");
  const http = !forceStdio && (argv.includes("--http") || portEnv !== undefined);
  const root = env.MCP_CONTEXT_CARD_ROOT ? resolve(env.MCP_CONTEXT_CARD_ROOT) : ROOT;
  return { mode: http ? "http" : "stdio", port: portEnv ?? 3000, root, warnings };
}

/**
 * value of `--flag <value>`, else of `--flag=value`, else undefined. The first space
 * form wins, as in 1.10.2 (which knew only that form); a flag is never a value.
 */
export function flagValue(argv: readonly string[], flag: string): string | undefined {
  const i = argv.indexOf(flag);
  if (i >= 0) {
    const v = argv[i + 1];
    return v === undefined || v.startsWith("--") ? undefined : v;
  }
  const eq = argv.find((a) => a.startsWith(`${flag}=`));
  return eq === undefined ? undefined : eq.slice(flag.length + 1) || undefined;
}

/**
 * Direct run only — importing this module (e.g. from a test) must not launch.
 * `process.argv[1]` can be a bin symlink (`npx`, a global install, `.bin/…`)
 * while `import.meta.url` is always the resolved file, so realpath argv[1]
 * before comparing — otherwise the CLI silently no-ops when run via npx.
 */
const entryPath = (() => {
  try {
    return process.argv[1] ? realpathSync(process.argv[1]) : undefined;
  } catch {
    return process.argv[1];
  }
})();
if (entryPath && import.meta.url === pathToFileURL(entryPath).href) {
  const argv = process.argv.slice(2);
  const { mode, port, root, warnings } = resolveLaunch(argv);
  // stderr only: in stdio mode stdout is the MCP wire. The run carries on, as 1.10.2 did.
  for (const w of warnings) process.stderr.write(`${NAME}: warning: ${w} (an error from 2.0)\n`);

  if (mode === "help") {
    process.stdout.write(HELP);
  } else if (mode === "version") {
    process.stdout.write(`${VERSION}\n`);
  } else if (mode === "card") {
    const { renderCard, safeAccent } = await import("./render-card.js");
    const theme = flagValue(argv, "--theme")?.toLowerCase();
    const html = renderCard(root, {
      theme: theme === "light" || theme === "dark" ? theme : "auto",
      accent: safeAccent(flagValue(argv, "--accent")),
      expanded: argv.includes("--expanded"),
      layout: argv.includes("--portrait") ? "portrait" : "landscape",
    });
    // Piped / redirected (or --stdout) → raw HTML on stdout, unchanged.
    // A bare run at a terminal → the HTML is noise; write a file and open it.
    if (!process.stdout.isTTY || argv.includes("--stdout")) {
      // A large project's card can be bigger than a pipe buffer. `head` closes
      // after the first bytes; the rest of the write is EPIPE, which is the
      // reader finishing. Any other error (disk full, bad descriptor) is a
      // failed write: say so and exit 1.
      process.stdout.on("error", (err: NodeJS.ErrnoException) => {
        if (err.code === "EPIPE") process.exit(0);
        process.stderr.write(`${NAME} · card --stdout: ${err.message}\n`);
        process.exit(1);
      });
      process.stdout.write(html);
    } else {
      const { writeFileSync } = await import("node:fs");
      const { join } = await import("node:path");
      const { openInBrowser } = await import("./open.js");
      const out = join(process.cwd(), "context-card.html");
      writeFileSync(out, html);
      openInBrowser(out);
      process.stderr.write(`${NAME} · wrote ${out} — opening in your browser  (--stdout for raw HTML)\n`);
    }
  } else if (mode === "http") {
    const { httpApp } = await import("./transport/http.js");
    const { serve: serveHttp } = await import("@hono/node-server");
    const { isLoopbackBind } = await import("./transport/guard.js");
    const host = bindHost();
    const local = isLoopbackBind(host);
    // The startup line prints once the socket is listening, so anything waiting
    // for it (a test, a supervisor) can connect straight away.
    serveHttp({ fetch: httpApp(root, { exposure: local ? "local" : "exposed" }).fetch, port, hostname: host }, () =>
      // stderr, not stdout — stdout is the MCP wire in stdio mode.
      console.error(
        `${NAME} · http · ${host.includes(":") ? `[${host}]` : host}:${port}  (POST /mcp · GET /card · GET /.well-known/*)` +
          (local
            ? "  · local only (HOST=0.0.0.0 to expose)"
            : "  · EXPOSED beyond this machine, no authentication: put it behind your own") +
          (process.env.MCP_CONTEXT_CARD_ALLOWED_HOSTS?.trim()
            ? ""
            : local
              ? "\n  behind a proxy? list the name it sends (Host or X-Forwarded-Host) in MCP_CONTEXT_CARD_ALLOWED_HOSTS; until then the card and catalog name no public host"
              : "\n  no MCP_CONTEXT_CARD_ALLOWED_HOSTS: the card and catalog name no host from the request (relative URLs)") +
          ((process.env.MCP_CONTEXT_CARD_ALLOWED_HOSTS ?? "").split(",").some((h) => !h.trim().startsWith("[") && h.includes(":"))
            ? "\n  MCP_CONTEXT_CARD_ALLOWED_HOSTS takes names only, no port: an entry with a port never matches"
            : ""),
      ),
    );
  } else {
    // stderr so it never touches the JSON-RPC wire on stdout; a bare run at a
    // terminal otherwise looks hung.
    console.error(`${NAME} · stdio · waiting for an MCP host on stdin  (--help for usage · Ctrl-C to exit)`);
    // stdio = a host on this machine, so save_context_card can open the card.
    // With no MCP_CONTEXT_CARD_ROOT, find the user's project: the host's MCP
    // roots, then the start directory. So a host needs no config to show yours.
    const { openInBrowser } = await import("./open.js");
    serveStdioServer(root, {
      openFile: openInBrowser,
      detectRoot: !process.env.MCP_CONTEXT_CARD_ROOT,
    });
  }
}
