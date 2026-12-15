/**
 * goose and a late `server/discover` reply (#119).
 *
 * goose opens with `server/discover` and gives it about 10 s. goose releases
 * up to v1.63.0 (rmcp before 3.12) close the connection if the reply is read
 * after that window, whatever the reply says ("process quit before
 * initialization"; aaif-goose/goose#13432, fixed in rust-sdk#1436). The reply
 * is read late when the server starts slowly or goose is busy with its own
 * startup.
 *
 * With no reply at all, goose's timer runs out and it falls back to
 * `initialize`, which has no deadline. So a `server/discover` that names goose
 * is dropped here, before serveStdio picks the era, and is never answered.
 * The connection is then served on the 2025 era. Every other client is
 * untouched.
 *
 * Remove once a goose release pins rmcp >= 3.12 (the goose version number
 * doesn't say which rmcp it has).
 */
import type { JSONRPCMessage, Transport } from "@modelcontextprotocol/server";

/** The client names goose sends: Desktop, CLI, and Desktop's platform fallback. */
export const GOOSE_CLIENTS: ReadonlySet<string> = new Set(["goose-app", "goose-cli", "goose-desktop"]);

const CLIENT_INFO = "io.modelcontextprotocol/clientInfo";

/** A `server/discover` request whose client info names goose. */
export function isGooseDiscover(message: JSONRPCMessage): boolean {
  const m = message as { method?: unknown; params?: { _meta?: Record<string, unknown> } };
  if (m.method !== "server/discover") return false;
  const info = m.params?._meta?.[CLIENT_INFO] as { name?: unknown } | undefined;
  return typeof info?.name === "string" && GOOSE_CLIENTS.has(info.name);
}

/** Wraps a transport so goose's `server/discover` never reaches the server.
 *  Everything else passes through unchanged, in both directions. */
export function withoutGooseDiscover(inner: Transport): Transport {
  const outer: Transport = {
    start: () => inner.start(),
    send: (message, options) => inner.send(message, options),
    close: () => inner.close(),
    setProtocolVersion: (version) => inner.setProtocolVersion?.(version),
  };
  inner.onmessage = (message, extra) => {
    if (isGooseDiscover(message)) return;
    outer.onmessage?.(message, extra);
  };
  inner.onerror = (error) => outer.onerror?.(error);
  inner.onclose = () => outer.onclose?.();
  return outer;
}
