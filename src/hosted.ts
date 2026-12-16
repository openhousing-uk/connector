// The hosted server's request handler: the same server as src/stdio.ts, over
// Streamable HTTP. src/http.ts runs it on Cloudflare Workers.
//
// Stateless: each request gets a fresh server, and nothing is kept between
// requests. No accounts. It refuses requests for other hosts or from web pages
// on other sites, requests over 64 KiB, and more than a modest number of
// requests a minute from one address. It logs only the tool name, the time,
// how long it took and whether it worked: never the arguments or results
// (SPEC.md, principle 2).
import { createMcpHandler } from "@modelcontextprotocol/server";
import { TOOLS, createServer } from "./server.js";

/** The largest request body accepted, in bytes. The biggest real request is well under 4 KiB. */
export const MAX_BODY_BYTES = 64 * 1024;

/** Cloudflare's rate limiting binding (wrangler.jsonc, "ratelimits"). */
export type RateLimiter = { limit(options: { key: string }): Promise<{ success: boolean }> };

export type Env = {
  /** Comma-separated hosts the server answers for, such as "mcp.openhousing.org.uk". */
  ALLOWED_HOSTS?: string;
  /** Comma-separated web page origins allowed to call it. Assistants send no Origin; browsers do. */
  ALLOWED_ORIGINS?: string;
  LIMITER?: RateLimiter;
};

/** One line in the log. Nothing else about a request is ever logged. */
export type LogLine = { at: string; method: string; tool?: string; ms: number; ok: boolean };

export type HttpOptions = {
  allowedHosts: string[];
  allowedOrigins?: string[];
  limiter?: RateLimiter;
  /** The time now, for answers. Tests pass a fixed time. */
  now?: () => Date;
  log?: (line: LogLine) => void;
};

const TOOL_NAMES = new Set(TOOLS.map((t) => t.name));

const plain = (status: number, message: string, headers: Record<string, string> = {}) =>
  new Response(message, { status, headers: { "content-type": "text/plain; charset=utf-8", ...headers } });

/** Reads at most MAX_BODY_BYTES of the body, or null if it's longer. */
async function readBody(request: Request): Promise<string | null> {
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > MAX_BODY_BYTES) return null;
  if (!request.body) return "";
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BODY_BYTES) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const all = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    all.set(c, at);
    at += c.byteLength;
  }
  return new TextDecoder().decode(all);
}

/** What a request asks for, for the log: the JSON-RPC method, and the tool's name if it's one of ours. */
function describe(message: unknown): { method: string; tool?: string } {
  if (!message || typeof message !== "object" || Array.isArray(message)) return { method: "other" };
  const { method, params } = message as { method?: unknown; params?: { name?: unknown } };
  if (typeof method !== "string" || !/^[a-z/_]+$/i.test(method) || method.length > 60) return { method: "other" };
  if (method !== "tools/call") return { method };
  const name = params?.name;
  return { method, tool: typeof name === "string" && TOOL_NAMES.has(name) ? name : "unknown" };
}

/** Whether the server's answer worked: not an HTTP error, a JSON-RPC error or a tool error. */
async function worked(response: Response): Promise<boolean> {
  if (response.status >= 400) return false;
  const type = response.headers.get("content-type") ?? "";
  if (!response.body || !/application\/json|text\/event-stream/.test(type)) return true;
  try {
    // Older (2025) clients get the answer as an event stream: its last data line.
    const text = await response.clone().text();
    const json = type.includes("text/event-stream")
      ? text.split("\n").filter((l) => l.startsWith("data:")).at(-1)?.slice(5) ?? "{}"
      : text;
    const body = JSON.parse(json) as { error?: unknown; result?: { isError?: boolean } };
    return !body.error && body.result?.isError !== true;
  } catch {
    return false;
  }
}

export function createHttpHandler(options: HttpOptions) {
  const hosts = options.allowedHosts.map((h) => h.toLowerCase());
  const origins = (options.allowedOrigins ?? []).map((o) => o.toLowerCase());
  const log = options.log ?? ((line: LogLine) => console.log(JSON.stringify(line)));
  const mcp = createMcpHandler(() => createServer({ now: options.now }), {
    // One JSON answer per request: the tools never send progress messages.
    responseMode: "json",
    maxRequestBodySize: MAX_BODY_BYTES,
    // The SDK's own diagnostics could include a request, so they're dropped.
    logger: { debug() {}, info() {}, warn() {}, error() {} } as never,
  });

  return async function fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname !== "/mcp") return plain(404, "Not found. The connector is at /mcp.");
    // Only answer for our own address, and not for other sites' web pages:
    // the SDK leaves both checks to the server.
    if (!hosts.includes(url.host.toLowerCase())) return plain(403, "Not this address.");
    const origin = request.headers.get("origin");
    if (origin && !origins.includes(origin.toLowerCase())) return plain(403, "Web pages on other sites can't call the connector.");
    if (request.method !== "POST") return plain(405, "Use POST: the connector is stateless.", { allow: "POST" });

    // A modest limit per address. The address is only used as the limiter's key: it isn't logged.
    if (options.limiter) {
      const address = request.headers.get("cf-connecting-ip") ?? "unknown";
      const { success } = await options.limiter.limit({ key: address });
      if (!success) return plain(429, "Too many requests from this address. Try again in a minute.", { "retry-after": "60" });
    }

    const body = await readBody(request);
    if (body === null) return plain(413, `Requests can't be larger than ${MAX_BODY_BYTES / 1024} KiB.`);
    let message: unknown;
    try {
      message = JSON.parse(body);
    } catch {
      return plain(400, "The request isn't JSON.");
    }

    const started = performance.now();
    const response = await mcp.fetch(request, { parsedBody: message });
    log({ ...describe(message), at: new Date().toISOString(), ms: Math.round(performance.now() - started), ok: await worked(response) });
    return response;
  };
}
