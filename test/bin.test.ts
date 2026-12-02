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
  assert.deepEqual(resolveLaunch(["--http"], {}), { mode: "http", port: 3000, root: ROOT });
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
  assert.deepEqual(l, { mode: "http", port: 9000, root: resolve("srv/proj") });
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

test("resolveLaunch: an unknown option or command is an error, not a silent server", () => {
  for (const [argv, msg] of [
    [["--no-such-flag"], "unknown option --no-such-flag"],
    [["--http", "--prot", "8080"], "unknown option --prot"],
    [["cards"], "unknown command cards"],
    [["card", "--landscape"], "card: unknown option --landscape"],
    [["card", "extra"], "card: unknown command extra"],
    // A value flag's value can't be a flag: that's a typo, and it would swallow the flag.
    [["card", "--theme", "--portriat"], "card: --theme needs a value (light or dark)"],
    [["card", "--accent", "--portrait"], "card: --accent needs a value (a #hex colour)"],
    [["card", "--theme"], "card: --theme needs a value (light or dark)"],
    [["card", "--theme", "purple"], "card: --theme is light or dark, not purple"],
    // Known flags in the wrong shape or place say how to write them.
    [["card", "--theme=dark"], "card: write --theme dark (a space, not =)"],
    [["--http", "card"], "card comes first: mcp-context-card card [options]"],
  ] as const) {
    const l = resolveLaunch(argv, {});
    assert.equal(l.mode, "error", argv.join(" "));
    assert.equal(l.error, msg);
  }
  // Every documented flag still works, and a value flag's value is not read as an option.
  assert.equal(resolveLaunch(["--http"], {}).mode, "http");
  assert.equal(resolveLaunch(["--stdio"], { PORT: "8080" }).mode, "stdio");
  assert.equal(resolveLaunch(["card", "--theme", "dark", "--accent", "#0066cc", "--expanded", "--portrait", "--stdout"], {}).mode, "card");
  assert.equal(resolveLaunch(["card", "--theme", "auto"], {}).mode, "card");
  assert.equal(resolveLaunch(["card", "--accent", "red"], {}).mode, "card"); // an invalid colour is ignored, as documented
  // help and version still win, whatever else is there.
  assert.equal(resolveLaunch(["--nope", "--help"], {}).mode, "help");
});
