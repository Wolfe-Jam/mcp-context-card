import { test } from "node:test";
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { HELP, flagValue, resolveLaunch } from "../src/bin.js";
import { ROOT } from "../src/server.js";
import { VERSION } from "../src/constants.js";

test("resolveLaunch: no args, no env → stdio at the package root", () => {
  const l = resolveLaunch([], {});
  assert.equal(l.mode, "stdio");
  assert.equal(l.root, ROOT);
});

test("resolveLaunch: --help / -h / help → help mode", () => {
  for (const argv of [["--help"], ["-h"], ["help"], ["card", "--help"]]) {
    assert.equal(resolveLaunch(argv, {}).mode, "help", JSON.stringify(argv));
  }
});

test("resolveLaunch: --version / -V / version → version mode", () => {
  for (const argv of [["--version"], ["-V"], ["version"]]) {
    assert.equal(resolveLaunch(argv, {}).mode, "version", JSON.stringify(argv));
  }
});

test("resolveLaunch: help wins over PORT / --http", () => {
  assert.equal(resolveLaunch(["--help"], { PORT: "8080" }).mode, "help");
  assert.equal(resolveLaunch(["--http", "--version"], {}).mode, "version");
});

test("HELP text: names the tool, the version, and the stdin gotcha", () => {
  assert.match(HELP, /^mcp-context-card /);
  assert.ok(HELP.includes(VERSION));
  assert.match(HELP, /waits for a host to speak JSON-RPC on stdin/);
});

test("resolveLaunch: --http → http on the default port", () => {
  assert.deepEqual(resolveLaunch(["--http"], {}), { mode: "http", port: 3000, root: ROOT , warnings: [] });
});

test("resolveLaunch: PORT set → http on that port (the hosted-deploy path)", () => {
  const l = resolveLaunch([], { PORT: "8080" });
  assert.equal(l.mode, "http");
  assert.equal(l.port, 8080);
});

test("resolveLaunch: --stdio wins over PORT", () => {
  assert.equal(resolveLaunch(["--stdio"], { PORT: "8080" }).mode, "stdio");
});

test("resolveLaunch: empty / non-numeric / non-positive PORT → stdio", () => {
  for (const PORT of ["", "not-a-port", "0", "-1"]) {
    assert.equal(resolveLaunch([], { PORT }).mode, "stdio", `PORT=${JSON.stringify(PORT)}`);
  }
});

test("resolveLaunch: MCP_CONTEXT_CARD_ROOT is resolved to an absolute path", () => {
  const l = resolveLaunch([], { MCP_CONTEXT_CARD_ROOT: "./some/where" });
  assert.equal(l.root, resolve("./some/where"));
  assert.equal(l.mode, "stdio");
});

test("resolveLaunch: --http + MCP_CONTEXT_CARD_ROOT compose", () => {
  const l = resolveLaunch(["--http"], { MCP_CONTEXT_CARD_ROOT: "srv/proj", PORT: "9000" });
  assert.deepEqual(l, { mode: "http", port: 9000, root: resolve("srv/proj") , warnings: [] });
});

test("resolveLaunch: `card` → card mode, root is the cwd", () => {
  const l = resolveLaunch(["card"], {});
  assert.equal(l.mode, "card");
  assert.equal(l.root, process.cwd());
});

test("resolveLaunch: `card` honours MCP_CONTEXT_CARD_ROOT over cwd", () => {
  const l = resolveLaunch(["card", "--theme", "dark"], { MCP_CONTEXT_CARD_ROOT: "x/y" });
  assert.equal(l.mode, "card");
  assert.equal(l.root, resolve("x/y"));
});

test("flagValue: reads `--flag value`, else undefined", () => {
  assert.equal(flagValue(["card", "--theme", "light"], "--theme"), "light");
  assert.equal(flagValue(["card", "--theme"], "--theme"), undefined);
  assert.equal(flagValue(["card"], "--accent"), undefined);
});

test("resolveLaunch: what a mode doesn't read warns, names the fix, and the run carries on as in 1.10.2", () => {
  for (const [argv, mode, warning] of [
    [["--no-such-flag"], "stdio", "ignoring unknown option --no-such-flag"],
    [["--http", "--prot"], "http", "ignoring unknown option --prot"],
    [["cards"], "stdio", "ignoring unknown command cards"],
    [[""], "stdio", "ignoring an empty argument"],
    [["/Users/ana/myproject"], "stdio", "ignoring /Users/ana/myproject: to read a project, set MCP_CONTEXT_CARD_ROOT=/Users/ana/myproject"],
    [["--http", "card"], "http", "ignoring card: it must come first (mcp-context-card card [options])"],
    [["card", "--landscape"], "card", "card: ignoring unknown option --landscape"],
    [["card", "."], "card", "card: ignoring .: card reads the current directory; cd there, or set MCP_CONTEXT_CARD_ROOT=."],
    [["card", "--theme"], "card", "card: --theme needs a value (light, dark or auto); using auto"],
    [["card", "--theme", "--portrait"], "card", "card: --theme needs a value (light, dark or auto); using auto"],
    [["card", "--theme", "purple"], "card", "card: --theme is light, dark or auto, not purple; using auto"],
    [["card", "--accent"], "card", "card: --accent needs a #hex colour; quote it in a shell: --accent '#0066cc'"],
    [["card", "--accent", "red"], "card", "card: --accent is a #hex colour, not red; using the card's own"],
    [["card", "--theme", "light", "--theme=dark"], "card", "card: ignoring another --theme dark: only one counts (the first --theme <value>, else the first --theme=)"],
    [["card", "--theme=dark", "--theme", "light"], "card", "card: ignoring another --theme dark: only one counts (the first --theme <value>, else the first --theme=)"],
    [["MCP_CONTEXT_CARD_ROOT=/proj"], "stdio", "ignoring MCP_CONTEXT_CARD_ROOT=/proj: an environment variable goes before the command (MCP_CONTEXT_CARD_ROOT=/proj mcp-context-card …)"],
    [["It's/x"], "stdio", "ignoring It's/x: to read a project, set MCP_CONTEXT_CARD_ROOT='It'\\''s/x'"],
    [["--port=8080"], "stdio", "ignoring --port=8080: set PORT=8080 to choose the port"],
    [["-p", "8080"], "stdio", "ignoring -p 8080: set PORT=8080 to choose the port"],
    [["--root=/Users/ana/proj"], "stdio", "ignoring unknown option --root=/Users/ana/proj"],
    [["http://localhost:3000"], "stdio", "ignoring unknown command http://localhost:3000"],
    [["My Project/x"], "stdio", "ignoring My Project/x: to read a project, set MCP_CONTEXT_CARD_ROOT='My Project/x'"],
    [["--http", "--port", "8080"], "http", "ignoring --port 8080: set PORT=8080 to choose the port"],
    [["--nope", "--help"], "help", "ignoring unknown option --nope"],
    [["card", "--nope", "--version"], "version", "card: ignoring unknown option --nope"],
  ] as const) {
    const l = resolveLaunch(argv, {});
    assert.equal(l.mode, mode, argv.join(" "));
    assert.deepEqual(l.warnings, [warning], argv.join(" "));
  }
  // Every documented form: no warning. `=` works, `auto` and any case are themes, a bad colour is ignored as documented.
  for (const argv of [
    [], ["--http"], ["--stdio"], ["card"],
    ["card", "--theme", "dark", "--accent", "#0066cc", "--expanded", "--portrait", "--stdout"],
    ["card", "--theme=dark", "--accent=#0066cc"], ["card", "--theme", "Auto"], ["card", "--accent", "#0066cc"], ["--help"], ["version"], ["--help", "--version"], ["help", "version"],
  ]) assert.deepEqual(resolveLaunch(argv, {}).warnings, [], argv.join(" "));
  assert.equal(resolveLaunch(["--stdio"], { PORT: "8080" }).mode, "stdio");
});

test("flagValue: `--flag=value` works, and a flag is never read as a value", () => {
  assert.equal(flagValue(["card", "--theme=dark"], "--theme"), "dark");
  assert.equal(flagValue(["card", "--theme", "--portrait"], "--theme"), undefined);
  assert.equal(flagValue(["card", "--theme="], "--theme"), undefined);
  // The first space form wins, as in 1.10.2.
  assert.equal(flagValue(["card", "--theme", "light", "--theme=dark"], "--theme"), "light");
  assert.equal(flagValue(["card", "--theme=dark", "--theme", "light"], "--theme"), "light");
});
