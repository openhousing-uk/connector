// Connects a real MCP client to the server, as an assistant would: in memory,
// or, when CONNECTOR_TRANSPORT=http, through the hosted server's HTTP handler
// (src/http.ts), so every test also checks the hosted server.
import { Client, InMemoryTransport, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { createHttpHandler } from "../src/hosted.js";
import { createServer } from "../src/server.js";

export type ToolResult = { isError?: boolean; content: { type: string; text?: string }[]; structuredContent?: Record<string, unknown> };

export const OVER_HTTP = process.env.CONNECTOR_TRANSPORT === "http";
export const TEST_HOST = "mcp.openhousing.org.uk";

export async function connect(now = new Date("2026-12-11T12:00:00Z")) {
  const client = new Client({ name: "connector-tests", version: "1.0.0" });
  if (OVER_HTTP) {
    const handle = createHttpHandler({ allowedHosts: [TEST_HOST], now: () => now, log: () => {} });
    const transport = new StreamableHTTPClientTransport(new URL(`https://${TEST_HOST}/mcp`), {
      fetch: (url, init) => handle(new Request(url, init)),
    });
    await client.connect(transport);
  } else {
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    const server = createServer({ now: () => now });
    await server.connect(serverTransport);
    await client.connect(clientTransport);
  }
  const call = async (name: string, args: Record<string, unknown>) => (await client.callTool({ name, arguments: args })) as ToolResult;
  return { client, call, close: () => client.close() };
}

export const text = (r: ToolResult) => r.content.map((c) => c.text ?? "").join("\n");
