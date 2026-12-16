// The hosted server's own rules (SPEC.md, milestone 3 and principle 2). Every
// other test also runs through it: see CONNECTOR_TRANSPORT in tests/helpers.ts.
import { readFileSync } from "node:fs";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { describe, expect, it } from "vitest";
import { MAX_BODY_BYTES, createHttpHandler, type LogLine, type RateLimiter } from "../src/hosted.js";
import { TEST_HOST } from "./helpers.js";

const URL_ = `https://${TEST_HOST}/mcp`;
const listTools = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} });

function setUp(extra: { limiter?: RateLimiter; allowedOrigins?: string[] } = {}) {
  const lines: LogLine[] = [];
  const handle = createHttpHandler({ allowedHosts: [TEST_HOST], log: (l) => lines.push(l), now: () => new Date("2026-12-11T12:00:00Z"), ...extra });
  return { handle, lines };
}

const post = (body: string, headers: Record<string, string> = {}, url = URL_) =>
  new Request(url, { method: "POST", body, headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...headers } });

async function clientFor(handle: (r: Request) => Promise<Response>) {
  const client = new Client({ name: "http-tests", version: "1.0.0" });
  await client.connect(new StreamableHTTPClientTransport(new URL(URL_), { fetch: (url, init) => handle(new Request(url, init)) }));
  return client;
}

describe("the hosted server", () => {
  it("answers a real client at /mcp, and logs only the method, tool, time, duration and whether it worked", async () => {
    const { handle, lines } = setUp();
    const client = await clientFor(handle);
    // A distinctive value, to check nothing a person typed reaches the log.
    await client.callTool({ name: "search_model", arguments: { query: "complaints zebra7731" } });
    await client.callTool({ name: "get_model_item", arguments: { code: "99.99.99" } });
    const calls = lines.filter((l) => l.method === "tools/call");
    expect(calls.map((l) => l.tool)).toEqual(["search_model", "get_model_item"]);
    expect(calls[0]!.ok).toBe(true);
    expect(calls[1]!.ok).toBe(false); // the code doesn't exist, so the tool says so
    for (const l of lines) {
      expect(Object.keys(l).sort()).toEqual(expect.arrayContaining(["at", "method", "ms", "ok"]));
      expect(Object.keys(l).every((k) => ["at", "method", "tool", "ms", "ok"].includes(k))).toBe(true);
    }
    expect(JSON.stringify(lines)).not.toMatch(/zebra|99\.99/);
    await client.close();
  });

  it("logs a tool name it doesn't know as unknown, not as sent", async () => {
    const { handle, lines } = setUp();
    await handle(post(JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "Mrs Smith's mould", arguments: {} } })));
    expect(lines.at(-1)?.tool).toBe("unknown");
    expect(JSON.stringify(lines)).not.toMatch(/Smith/);
  });

  it("refuses other addresses, and web pages on other sites", async () => {
    const { handle } = setUp();
    expect((await handle(post(listTools, {}, "https://evil.example/mcp"))).status).toBe(403);
    expect((await handle(post(listTools, { origin: "https://evil.example" }))).status).toBe(403);
    const allowed = setUp({ allowedOrigins: ["https://inspector.example"] });
    expect((await allowed.handle(post(listTools, { origin: "https://inspector.example" }))).status).not.toBe(403);
  });

  it("answers only POST at /mcp", async () => {
    const { handle } = setUp();
    expect((await handle(new Request(URL_))).status).toBe(405);
    expect((await handle(post(listTools, {}, `https://${TEST_HOST}/other`))).status).toBe(404);
  });

  it(`refuses a request over ${MAX_BODY_BYTES / 1024} KiB, and one that isn't JSON`, async () => {
    const { handle, lines } = setUp();
    const big = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: { padding: "x".repeat(MAX_BODY_BYTES) } });
    expect((await handle(post(big))).status).toBe(413);
    // Also when the request doesn't say how long it is.
    const stream = new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode(big)); c.close(); } });
    const unsized = new Request(URL_, { method: "POST", body: stream, headers: { "content-type": "application/json" }, duplex: "half" } as RequestInit);
    expect((await handle(unsized)).status).toBe(413);
    expect((await handle(post("not json"))).status).toBe(400);
    expect(lines).toHaveLength(0);
  });

  it("refuses an address that's over the rate limit, without logging the address", async () => {
    const keys: string[] = [];
    let allow = true;
    const limiter: RateLimiter = { limit: async ({ key }) => { keys.push(key); return { success: allow }; } };
    const { handle, lines } = setUp({ limiter });
    expect((await handle(post(listTools, { "cf-connecting-ip": "203.0.113.9" }))).status).toBe(200);
    allow = false;
    const refused = await handle(post(listTools, { "cf-connecting-ip": "203.0.113.9" }));
    expect(refused.status).toBe(429);
    expect(refused.headers.get("retry-after")).toBe("60");
    expect(keys).toEqual(["203.0.113.9", "203.0.113.9"]);
    expect(JSON.stringify(lines)).not.toContain("203.0.113.9");
  });
});

describe("the MCP Registry entry (server.json)", () => {
  const read = (file: string) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
  const entry = JSON.parse(read("server.json")) as {
    name: string; description: string; version: string;
    remotes: { type: string; url: string }[]; packages: { identifier: string; version: string }[];
  };
  const pkg = JSON.parse(read("package.json")) as { name: string; mcpName: string };
  // wrangler.jsonc allows // comments on their own lines.
  const wrangler = JSON.parse(read("wrangler.jsonc").replace(/^\s*\/\/.*$/gm, "")) as { vars: { ALLOWED_HOSTS: string } };

  it("names the npm package and the hosted address this repository serves", () => {
    expect(entry.name).toBe(pkg.mcpName);
    expect(entry.packages[0]!.identifier).toBe(pkg.name);
    expect(entry.packages[0]!.version).toBe(entry.version);
    expect(entry.remotes).toEqual([{ type: "streamable-http", url: "https://mcp.openhousing.org.uk/mcp" }]);
    expect(wrangler.vars.ALLOWED_HOSTS.split(",")).toContain(new URL(entry.remotes[0]!.url).host);
  });

  it("keeps the description within the registry's 100 characters", () => {
    expect(entry.description.length).toBeLessThanOrEqual(100);
  });
});
