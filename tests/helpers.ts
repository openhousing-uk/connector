// Connects a real MCP client to the server, in memory, as an assistant would.
import { Client, InMemoryTransport } from "@modelcontextprotocol/client";
import { createServer } from "../src/server.js";

export type ToolResult = { isError?: boolean; content: { type: string; text?: string }[]; structuredContent?: Record<string, unknown> };

export async function connect(now = new Date("2026-12-11T12:00:00Z")) {
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const server = createServer({ now: () => now });
  const client = new Client({ name: "connector-tests", version: "1.0.0" });
  await server.connect(serverTransport);
  await client.connect(clientTransport);
  const call = async (name: string, args: Record<string, unknown>) => (await client.callTool({ name, arguments: args })) as ToolResult;
  return { client, call, close: () => client.close() };
}

export const text = (r: ToolResult) => r.content.map((c) => c.text ?? "").join("\n");
