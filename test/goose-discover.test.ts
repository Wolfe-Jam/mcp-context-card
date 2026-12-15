/**
 * goose's `server/discover` gets no reply (#119): goose releases on rmcp
 * before 3.12 close the connection when that reply is read late, and fall back
 * to `initialize` when there is none. Every other client is answered as before.
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { join } from "node:path";
import type { JSONRPCMessage, Transport } from "@modelcontextprotocol/server";
import { GOOSE_CLIENTS, isGooseDiscover, withoutGooseDiscover } from "../src/transport/goose.js";
import { REPO_ROOT, fixture } from "./helpers.js";

const runner = { command: process.execPath, args: ["--import", "tsx", join(REPO_ROOT, "src/bin.ts")] };

const discover = (name: string, id = 0) =>
  ({
    jsonrpc: "2.0",
    id,
    method: "server/discover",
    params: {
      _meta: {
        "io.modelcontextprotocol/protocolVersion": "2026-07-28",
        "io.modelcontextprotocol/clientInfo": { name, version: "1.57.0" },
        "io.modelcontextprotocol/clientCapabilities": {},
      },
    },
  }) as JSONRPCMessage;

describe("isGooseDiscover", () => {
  test("names goose Desktop, CLI and Desktop's platform fallback", () => {
    assert.deepEqual([...GOOSE_CLIENTS].sort(), ["goose-app", "goose-cli", "goose-desktop"]);
    for (const name of GOOSE_CLIENTS) assert.equal(isGooseDiscover(discover(name)), true, name);
  });

  test("leaves every other message alone", () => {
    assert.equal(isGooseDiscover(discover("claude-code")), false);
    assert.equal(isGooseDiscover(discover("goose")), false, "exact names only");
    assert.equal(isGooseDiscover({ jsonrpc: "2.0", id: 1, method: "server/discover", params: {} } as JSONRPCMessage), false);
    assert.equal(isGooseDiscover({ jsonrpc: "2.0", id: 1, method: "server/discover" } as JSONRPCMessage), false);
    const init = { ...(discover("goose-app") as object), method: "initialize" } as JSONRPCMessage;
    assert.equal(isGooseDiscover(init), false);
    assert.equal(isGooseDiscover({ jsonrpc: "2.0", id: 1, result: {} } as JSONRPCMessage), false);
  });
});

describe("withoutGooseDiscover", () => {
  test("drops goose's discover, passes everything else both ways", async () => {
    const sent: JSONRPCMessage[] = [];
    let started = 0, closed = 0, version = "";
    const inner: Transport = {
      start: async () => void started++,
      send: async (m) => void sent.push(m),
      close: async () => void closed++,
      setProtocolVersion: (v) => void (version = v),
    };
    const outer = withoutGooseDiscover(inner);
    const seen: JSONRPCMessage[] = [];
    let errors = 0, closes = 0;
    outer.onmessage = (m) => void seen.push(m);
    outer.onerror = () => void errors++;
    outer.onclose = () => void closes++;

    await outer.start();
    inner.onmessage!(discover("goose-app"));
    inner.onmessage!(discover("claude-code", 1));
    const init = { jsonrpc: "2.0", id: 2, method: "initialize", params: {} } as JSONRPCMessage;
    inner.onmessage!(init);
    inner.onerror!(new Error("x"));
    inner.onclose!();
    await outer.send({ jsonrpc: "2.0", id: 2, result: {} } as JSONRPCMessage);
    outer.setProtocolVersion!("2025-11-25");
    await outer.close();

    assert.deepEqual(seen.map((m) => (m as { id?: number }).id), [1, 2]);
    assert.equal(sent.length, 1);
    assert.deepEqual([started, closed, errors, closes, version], [1, 1, 1, 1, "2025-11-25"]);
  });
});

describe("stdio: goose's discover gets no reply, initialize does", () => {
  /** Raw JSON-RPC over a child's stdio, recording every message it writes. */
  const open = (root: string) => {
    const env = { ...process.env, MCP_CONTEXT_CARD_ROOT: root, PORT: "" } as Record<string, string>;
    const child = spawn(runner.command, runner.args, { env, cwd: REPO_ROOT, stdio: ["pipe", "pipe", "ignore"] });
    const got: any[] = [];
    const waiters: Array<() => void> = [];
    let buf = "";
    child.stdout.on("data", (d) => {
      buf += d;
      for (let n = buf.indexOf("\n"); n >= 0; n = buf.indexOf("\n")) {
        got.push(JSON.parse(buf.slice(0, n)));
        buf = buf.slice(n + 1);
        waiters.splice(0).forEach((w) => w());
      }
    });
    const write = (m: object) => child.stdin.write(JSON.stringify(m) + "\n");
    let exited: number | null | undefined;
    child.once("exit", (code) => {
      exited = code;
      waiters.splice(0).forEach((w) => w());
    });
    /** The reply to `id`; fails (never hangs) if the child exits or 20 s pass. */
    const reply = async (id: number) => {
      const deadline = Date.now() + 20_000;
      for (;;) {
        const m = got.find((x) => x.id === id && !("method" in x));
        if (m) return m;
        if (exited !== undefined) throw new Error(`server exited (code ${exited}) before replying to id ${id}`);
        const left = deadline - Date.now();
        if (left <= 0) throw new Error(`no reply to id ${id} within 20 s`);
        await new Promise<void>((r) => {
          const t = setTimeout(r, left);
          waiters.push(() => (clearTimeout(t), r()));
        });
      }
    };
    const end = async () => {
      child.stdin.end();
      if (exited === undefined) await new Promise((r) => child.once("exit", r));
    };
    return { got, write, reply, end };
  };

  test("goose-app: discover is never answered; the 2025 fallback works", async () => {
    const fx = fixture();
    const s = open(fx.root);
    try {
      s.write(discover("goose-app", 0));
      s.write({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "goose-app", version: "1.57.0" } },
      });
      const init = await s.reply(1);
      assert.equal(init.result.protocolVersion, "2025-11-25");
      s.write({ jsonrpc: "2.0", method: "notifications/initialized" });
      s.write({ jsonrpc: "2.0", id: 2, method: "tools/list" });
      assert.ok((await s.reply(2)).result.tools.length > 0);
      assert.equal(s.got.some((m) => m.id === 0), false, "no reply to goose's server/discover, ever");
    } finally {
      await s.end();
      fx.cleanup();
    }
  });

  test("any other client's discover is answered as before", async () => {
    const fx = fixture();
    const s = open(fx.root);
    try {
      s.write(discover("claude-code", 0));
      const r = await s.reply(0);
      assert.ok(r.result.supportedVersions.includes("2026-07-28"));
    } finally {
      await s.end();
      fx.cleanup();
    }
  });
});
